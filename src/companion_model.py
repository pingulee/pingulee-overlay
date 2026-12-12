"""픽창과 진행 중인 게임의 공개 플레이어 목록 및 전적 모델."""
import re


def champion_key(raw):
    value=str(raw.get('rawChampionName') or '')
    if value.startswith('game_character_displayname_'):
        return value.removeprefix('game_character_displayname_')
    return raw.get('champion_id') or ''


def display_name(player):
    name=player.get('riotIdGameName') or player.get('gameName')
    tag=player.get('riotIdTagLine') or player.get('tagLine')
    if name and tag:return str(name)+'#'+str(tag)
    return player.get('riotId') or player.get('summonerName') or player.get('displayName') or ''


def name_key(name):
    """태그, 공백, 대소문자 차이를 무시한 비교용 이름."""
    base=str(name or '').rsplit('#',1)[0]
    return re.sub(r'\s+','',base).casefold()


def roster(raw,flow=None,selection=None,lobby=None):
    if raw and raw.get('allPlayers'):
        participants=((flow or {}).get('gameData') or {})
        lookup={}
        for key in ('teamOne','teamTwo'):
            for player in participants.get(key,[]):
                name=display_name(player)
                if name:lookup[name]=player
        rows=[]
        for index,player in enumerate(raw['allPlayers']):
            name=display_name(player)
            extra=lookup.get(name,{})
            if not extra and name:
                # 라이브 API와 클라이언트 API 중 한쪽만 태그를 줄 수 있으므로 태그를 뗀 이름으로 같은 팀에서 유일할 때만 연결한다.
                team_key={'ORDER':'teamOne','CHAOS':'teamTwo'}.get(player.get('team'))
                candidates=[entry for entry in participants.get(team_key,[]) if name_key(display_name(entry))==name_key(name)]
                if len(candidates)==1:extra=candidates[0]
            if not extra:
                from ability_rules import champion_data
                numeric=champion_data().get(champion_key(player),{}).get('key')
                team_key={'ORDER':'teamOne','CHAOS':'teamTwo'}.get(player.get('team'))
                candidates=[entry for entry in participants.get(team_key,[]) if numeric and str(entry.get('championId'))==str(numeric)]
                if len(candidates)==1:extra=candidates[0]
            rows.append(dict(key=player.get('team','')+':'+str(index),team=player.get('team',''),
                name=name or 'Unknown player',copy_name=name,champion_id=champion_key(player),
                champion_name=player.get('championName',''),level=player.get('level'),
                bot=bool(player.get('isBot')),puuid=extra.get('puuid') or player.get('puuid'),
                position=player.get('position'),scores=player.get('scores') or {}))
        return rows
    if not selection and (flow or {}).get('phase') in ('InProgress','Reconnect','GameStart'):
        from ability_rules import champion_data
        catalog=champion_data();by_number={str(value.get('key')):(cid,value.get('name',cid)) for cid,value in catalog.items()}
        rows=[]
        participants=(flow or {}).get('gameData') or {}
        for key,team in (('teamOne','ORDER'),('teamTwo','CHAOS')):
            for index,player in enumerate(participants.get(key,[])):
                champion,label=by_number.get(str(player.get('championId')),('','Champion'))
                name=display_name(player);bot=bool(player.get('isBot') or not player.get('puuid'))
                rows.append(dict(key='client:'+team+':'+str(index),team=team,name=name or label+(' Bot' if bot else ''),copy_name=name,
                    champion_id=champion,champion_name=label,champion_numeric_id=player.get('championId'),level=None,
                    bot=bot,puuid=player.get('puuid'),summoner_id=player.get('summonerId'),scores={},client_only=True))
        if rows:return rows
    if lobby is not None:
        rows=[]
        for index,player in enumerate(lobby.get('members',[])):
            if player.get('isSpectator'):continue
            name=display_name(player)
            rows.append(dict(key='lobby:'+str(player.get('summonerId') or index),team='LOBBY',
                name=name or 'Player '+str(index+1),copy_name=name,champion_id='',champion_name='Lobby',
                champion_numeric_id=player.get('botChampionId'),level=player.get('summonerLevel'),
                profile_icon=player.get('profileIconId',player.get('summonerIconId')),lobby=True,
                bot=bool(player.get('isBot')),puuid=player.get('puuid'),position=player.get('firstPositionPreference'),scores={}))
        return rows
    if not selection:return []
    rows=[]
    for index,player in enumerate(selection.get('myTeam',[])):
        # 숨겨진 픽창 신원은 별도 조회나 추측으로 복원하지 않는다.
        name=display_name(player)
        hidden=bool(player.get('isAnonymous') or player.get('anonymous'))
        rows.append(dict(key='selection:'+str(player.get('cellId',index)),team='CHAOS' if player.get('team')==2 else 'ORDER',
            name=name or 'Ally '+str(index+1),copy_name=name,champion_numeric_id=player.get('championId') or player.get('championPickIntent') or None,
            champion_id='',champion_name='',locked=bool(player.get('championId')),level=None,bot=bool(player.get('isBot')),
            puuid=player.get('puuid') if name and not hidden else None,position=player.get('assignedPosition'),scores={},
            hidden=bool(hidden or not name)))
    return rows


def recent_matches(data,puuid,limit=30):
    rows=[]
    games=(data or {}).get('games') or {}
    games=games.get('games',[]) if isinstance(games,dict) else games
    for game in games[:limit]:
        participants=game.get('participants') or []
        identities=game.get('participantIdentities') or []
        participant_id=next((p.get('participantId') for p in identities if (p.get('player') or {}).get('puuid')==puuid),None)
        participant=next((p for p in participants if p.get('participantId')==participant_id),participants[0] if len(participants)==1 else None)
        if participant is None:continue
        stats=participant.get('stats') or {}
        rows.append(dict(champion_id=participant.get('championId'),win=stats.get('win'),
            kills=stats.get('kills'),deaths=stats.get('deaths'),assists=stats.get('assists'),
            queue_id=game.get('queueId'),mode=game.get('gameMode'),created=game.get('gameCreation')))
    return rows


def rank_label(data):
    queues=(data or {}).get('queues') or []
    if isinstance(queues,dict):queues=list(queues.values())
    queue=next((q for q in queues if q.get('queueType')=='RANKED_SOLO_5x5'),None)
    if not queue:return 'Unranked'
    tiers={'IRON':'Iron','BRONZE':'Bronze','SILVER':'Silver','GOLD':'Gold','PLATINUM':'Platinum',
           'EMERALD':'Emerald','DIAMOND':'Diamond','MASTER':'Master','GRANDMASTER':'Grandmaster','CHALLENGER':'Challenger'}
    tier=queue.get('tier')
    if tier not in tiers:return 'Unranked'
    division=queue.get('division','')
    return (tiers[tier]+' '+str(division)+' · '+str(queue.get('leaguePoints',0))+' LP').strip()


SHORT_TIERS={'IRON':'IRON','BRONZE':'BRNZ','SILVER':'SLVR','GOLD':'GOLD','PLATINUM':'PLAT','EMERALD':'EMRD',
             'DIAMOND':'DIAM','MASTER':'MSTR','GRANDMASTER':'GM','CHALLENGER':'CHLG'}


def rank_info(data):
    """League Akari처럼 솔로·자유 랭크를 (티어, 'PLAT II 35') 형태로 정리한다."""
    queues=(data or {}).get('queues') or []
    if isinstance(queues,dict):queues=list(queues.values())
    result={}
    for key,queue_type in (('solo','RANKED_SOLO_5x5'),('flex','RANKED_FLEX_SR')):
        queue=next((q for q in queues if q.get('queueType')==queue_type),None)
        tier=(queue or {}).get('tier')
        if tier in SHORT_TIERS:
            division='' if tier in ('MASTER','GRANDMASTER','CHALLENGER') or queue.get('division') in (None,'NA') else ' '+str(queue.get('division'))
            result[key]=dict(tier=tier,text=SHORT_TIERS[tier]+division+' '+str(queue.get('leaguePoints',0)))
        else:result[key]=None
    return result


QUEUE_NAMES={0:'Custom',400:'Normal Draft',420:'Ranked Solo/Duo',430:'Normal Blind',440:'Ranked Flex',450:'ARAM',
             490:'Quickplay',700:'Clash',720:'ARAM Clash',830:'Co-op vs AI',840:'Co-op vs AI',850:'Co-op vs AI',
             870:'Co-op vs AI',880:'Co-op vs AI',890:'Co-op vs AI',900:'ARURF',1700:'Arena',1710:'Arena',
             1900:'URF',2400:'ARAM Mayhem',3100:'Custom'}


# 클라이언트가 알려 준 큐 이름(클라이언트 언어, 예: 무작위 총력전: 아수라장). Akari의 gameData.queues[id].name과 같다.
CLIENT_QUEUE_NAMES={}


def set_client_queues(queues):
    for queue in queues or []:
        if isinstance(queue,dict) and type(queue.get('id')) is int and queue.get('name'):
            CLIENT_QUEUE_NAMES[queue['id']]=str(queue['name'])


def queue_name(match):
    name=CLIENT_QUEUE_NAMES.get(match.get('queue_id'))
    if name:return name
    if match.get('mode')=='PRACTICETOOL':return 'Practice Tool'
    return QUEUE_NAMES.get(match.get('queue_id'),str(match.get('mode') or 'Match').title())


def same_queue(match,current):
    """현재 게임과 같은 큐의 전적인지. 연습 모드는 연습 모드끼리, 나머지는 큐 번호로 비교한다."""
    if not current:return True
    if current.get('mode')=='PRACTICETOOL':return match.get('mode')=='PRACTICETOOL'
    if current.get('id') not in (None,-1,0):return match.get('queue_id')==current.get('id')
    return True


# League Akari(MIT) 내장 SGP 전적 서버 목록 (Tencent 제외)
SGP_MATCH_SERVERS={
    'KR':'https://apne1-red.pp.sgp.pvp.net','JP':'https://apne1-red.pp.sgp.pvp.net','JP1':'https://apne1-red.pp.sgp.pvp.net',
    'NA':'https://usw2-red.pp.sgp.pvp.net','NA1':'https://usw2-red.pp.sgp.pvp.net','BR':'https://usw2-red.pp.sgp.pvp.net','BR1':'https://usw2-red.pp.sgp.pvp.net',
    'LAN':'https://usw2-red.pp.sgp.pvp.net','LA1':'https://usw2-red.pp.sgp.pvp.net','LAS':'https://usw2-red.pp.sgp.pvp.net','LA2':'https://usw2-red.pp.sgp.pvp.net',
    'PBE':'https://usw2-red.pp.sgp.pvp.net','EUW':'https://euc1-red.pp.sgp.pvp.net','EUW1':'https://euc1-red.pp.sgp.pvp.net',
    'EUNE':'https://euc1-red.pp.sgp.pvp.net','EUN1':'https://euc1-red.pp.sgp.pvp.net','RU':'https://euc1-red.pp.sgp.pvp.net','TR':'https://euc1-red.pp.sgp.pvp.net','TR1':'https://euc1-red.pp.sgp.pvp.net',
    'OCE':'https://apse1-red.pp.sgp.pvp.net','OC1':'https://apse1-red.pp.sgp.pvp.net','SG2':'https://apse1-red.pp.sgp.pvp.net','TW2':'https://apse1-red.pp.sgp.pvp.net',
    'PH2':'https://apse1-red.pp.sgp.pvp.net','VN2':'https://apse1-red.pp.sgp.pvp.net','TH2':'https://apse1-red.pp.sgp.pvp.net'}


def sgp_rows(data,puuid):
    """SGP SUMMARY 응답을 화면용 전적 줄로 바꾼다."""
    rows=[]
    for game in (data or {}).get('games') or []:
        info=game.get('json') or {}
        participant=next((p for p in info.get('participants') or [] if p.get('puuid')==puuid),None)
        if not info or participant is None:continue
        # 같은 팀이던 사람들 (듀오·프리메이드 추정용)
        mates=[p.get('puuid') for p in info.get('participants') or [] if p.get('teamId')==participant.get('teamId') and p.get('puuid') and p.get('puuid')!=puuid]
        rows.append(dict(game_id=info.get('gameId'),mates=mates,champion_id=participant.get('championId'),win=participant.get('win'),
            kills=participant.get('kills'),deaths=participant.get('deaths'),assists=participant.get('assists'),
            queue_id=info.get('queueId'),mode=info.get('gameMode'),created=info.get('gameCreation')))
    return rows


PREMADE_THRESHOLD=3


def premade_groups(teams,players,threshold=PREMADE_THRESHOLD):
    """League Akari 방식: 최근 전적에서 같은 팀으로 threshold판 이상 함께 한 사람끼리 묶는다 (겹치는 묶음은 합친다).
    teams: {팀: [키...]}, players: {키: 플레이어}. 돌려주는 값: [(팀, [키...]), ...]"""
    groups=[]
    for team,keys in teams.items():
        members=[(k,players.get(k) or {}) for k in keys]
        members=[(k,p) for k,p in members if p.get('puuid')]
        together={}
        for i,(ka,pa) in enumerate(members):
            for kb,pb in members[i+1:]:
                games=set()
                for owner,other in ((pa,pb),(pb,pa)):
                    for match in owner.get('matches') or []:
                        if other['puuid'] in (match.get('mates') or []):games.add(match['game_id'] if match.get('game_id') is not None else id(match))
                if len(games)>=threshold:together[(ka,kb)]=len(games)
        merged=[]
        for a,b in together:
            hit=[g for g in merged if a in g or b in g]
            group={a,b}.union(*hit) if hit else {a,b}
            merged=[g for g in merged if g not in hit]+[group]
        order={k:i for i,k in enumerate(keys)}
        groups+=[(team,sorted(g,key=order.get)) for g in merged]
    return groups


import threading as _threading
SGP_SLOTS=_threading.BoundedSemaphore(3)  # 동시에 3명까지만


def fetch_queue_matches(client,puuid,queue_id,count=20,http=None):
    """Akari처럼 SGP 전적 API에 q_큐번호 태그를 붙여 현재 모드 판만 받는다. 실패하면 None."""
    if type(queue_id) is not int or queue_id<=0 or not puuid:return None
    import re
    if not re.fullmatch(r'[0-9a-fA-F-]{20,80}',str(puuid)):return None
    token=(client.get('/entitlements/v1/token') or {}).get('accessToken')
    region=str((client.get('/riotclient/region-locale') or {}).get('region') or '').upper()
    server=SGP_MATCH_SERVERS.get(region)
    if not token or not server:return None
    if http is None:
        import requests
        http=requests
    from network_policy import sgp_connection
    import time
    response=None
    for attempt in range(3):
        with SGP_SLOTS,sgp_connection():
            response=http.get(server+'/match-history-query/v1/products/lol/player/'+puuid+'/SUMMARY',
                              params=dict(startIndex=0,count=count,tag='q_'+str(queue_id)),
                              headers={'Authorization':'Bearer '+token},timeout=8)
        # 10명을 한꺼번에 물으면 잠깐 거절(429)될 수 있다. 조금 쉬었다가 다시.
        if getattr(response,'status_code',0) in (429,500,502,503):
            time.sleep(1.0+attempt);continue
        break
    if getattr(response,'status_code',0)!=200:return None
    return sgp_rows(response.json(),puuid)


def fetch_recent_matches(client,puuid,limit=30):
    """클라이언트가 한 번에 20판만 반환하는 경우 다음 페이지까지 읽는다."""
    games=[];start=0;seen=set()
    for _ in range(3):
        data=client.get('/lol-match-history/v1/products/lol/'+puuid+'/matches?begIndex='+str(start)+'&endIndex='+str(limit-1)) or {}
        container=data.get('games') or {}
        page=container.get('games',[]) if isinstance(container,dict) else container
        if not page:break
        if isinstance(container,dict) and container.get('gameIndexBegin',start)!=start:break
        for game in page:
            identifier=game.get('gameId')
            if identifier is not None and identifier in seen:continue
            if identifier is not None:seen.add(identifier)
            games.append(game)
        start+=len(page)
        if len(games)>=limit or start>=limit:break
    return recent_matches({'games':{'games':games}},puuid,limit)
