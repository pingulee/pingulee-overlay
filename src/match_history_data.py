"""전적 페이지 데이터: 클라이언트에서 내 소환사·랭크·전적과 아이템/스펠/룬/증강 그림을 읽는다.

화면과 떨어뜨려 두어 시험에서 가짜 데이터로 화면을 그릴 수 있게 한다.
"""
import hashlib
import json
import os
import pathlib
import time

TIERS = ('IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER')
DIVISIONS = {'IV': 0, 'III': 1, 'II': 2, 'I': 3}
# Blitz 전적 화면처럼 티어마다 다른 색 (에메랄드 초록, 다이아몬드 보라 등)
TIER_COLORS = {
    'IRON': '#8c7b75', 'BRONZE': '#c07d4a', 'SILVER': '#9aa4af', 'GOLD': '#e6b54a', 'PLATINUM': '#4fc1b6',
    'EMERALD': '#3bd16f', 'DIAMOND': '#8b6cf6', 'MASTER': '#b44be1', 'GRANDMASTER': '#ef4444', 'CHALLENGER': '#f4c874',
}


def data_dir():
    return pathlib.Path(os.environ.get('LOCALAPPDATA', pathlib.Path.home())) / 'pinglee'


def lp_score(tier, division, lp):
    """티어·단계·LP를 한 줄 점수로 (그래프 높이). 마스터 이상은 단계 없이 LP만 더한다."""
    tier = str(tier or '').upper()
    if tier not in TIERS:
        return None
    index = TIERS.index(tier)
    if index >= TIERS.index('MASTER'):
        return TIERS.index('MASTER') * 400 + int(lp or 0)
    return index * 400 + DIVISIONS.get(str(division or '').upper(), 0) * 100 + int(lp or 0)


class LpHistory:
    """클라이언트는 지난 LP를 주지 않으므로, 읽을 때마다 바뀐 값만 PC에 쌓는다."""
    def __init__(self, path=None):
        self.path = pathlib.Path(path) if path else data_dir() / 'lp_history.json'

    def load_all(self):
        try:
            value = json.loads(self.path.read_text(encoding='utf-8'))
            return value if isinstance(value, dict) else {}
        except (OSError, ValueError):
            return {}

    def points(self, puuid, queue='RANKED_SOLO_5x5'):
        return [p for p in self.load_all().get(str(puuid), {}).get(queue, []) if isinstance(p, dict)]

    def record(self, puuid, queue, entry, now=None):
        if not puuid or not entry or lp_score(entry.get('tier'), entry.get('division'), entry.get('lp')) is None:
            return self.points(puuid, queue)
        data = self.load_all()
        rows = data.setdefault(str(puuid), {}).setdefault(queue, [])
        point = dict(t=int(now if now is not None else time.time()), tier=entry['tier'], division=entry.get('division') or '',
                     lp=int(entry.get('lp') or 0), wins=int(entry.get('wins') or 0), losses=int(entry.get('losses') or 0))
        last = rows[-1] if rows else None
        if not last or any(last.get(k) != point[k] for k in ('tier', 'division', 'lp', 'wins', 'losses')):
            rows.append(point)
            del rows[:-200]
            try:
                self.path.parent.mkdir(parents=True, exist_ok=True)
                self.path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
            except OSError:
                pass
        return rows


def ranked_entry(stats, queue):
    entry = ((stats or {}).get('queueMap') or {}).get(queue) or {}
    tier = str(entry.get('tier') or '').upper()
    if tier not in TIERS:
        return None
    return dict(tier=tier, division=entry.get('division') if entry.get('division') not in ('NA', None) else '',
                lp=entry.get('leaguePoints') or 0, wins=entry.get('wins') or 0, losses=entry.get('losses') or 0)


def parse_match(game, puuid):
    """LCU 전적 한 판에서 내 기록만 꺼낸다. 다른 필드는 없으면 비워 둔다."""
    participants = game.get('participants') or []
    identities = game.get('participantIdentities') or []
    pid = next((i.get('participantId') for i in identities if (i.get('player') or {}).get('puuid') == puuid), None)
    me = next((p for p in participants if p.get('participantId') == pid), participants[0] if len(participants) == 1 else None)
    if me is None:
        return None
    stats = me.get('stats') or {}
    duration = int(game.get('gameDuration') or 0)
    if duration > 100000:  # 밀리초로 오는 경우
        duration //= 1000
    remake = duration and duration < 300 or bool(stats.get('gameEndedInEarlySurrender'))
    augments = [stats.get('playerAugment' + str(i)) for i in range(1, 7)]
    return dict(
        game_id=game.get('gameId'), created=int(game.get('gameCreation') or 0) // 1000, duration=duration,
        queue_id=game.get('queueId'), mode=game.get('gameMode'), map_id=game.get('mapId'),
        result='remake' if remake else ('win' if stats.get('win') else 'loss'),
        champion_id=me.get('championId'), level=stats.get('champLevel'),
        spells=[me.get('spell1Id'), me.get('spell2Id')],
        items=[stats.get('item' + str(i)) or 0 for i in range(7)],
        keystone=stats.get('perk0'), sub_style=stats.get('perkSubStyle'),
        kills=stats.get('kills') or 0, deaths=stats.get('deaths') or 0, assists=stats.get('assists') or 0,
        damage=stats.get('totalDamageDealtToChampions') or 0, gold=stats.get('goldEarned') or 0,
        cs=(stats.get('totalMinionsKilled') or 0) + (stats.get('neutralMinionsKilled') or 0),
        augments=[a for a in augments if a],
    )


class GameData:
    """아이템·스펠·룬·증강 id → 그림 경로. 한 번 읽어 두고 그림은 PC에 저장해 쓴다."""
    SOURCES = {
        'item': '/lol-game-data/assets/v1/items.json',
        'spell': '/lol-game-data/assets/v1/summoner-spells.json',
        'perk': '/lol-game-data/assets/v1/perks.json',
        'style': '/lol-game-data/assets/v1/perkstyles.json',
        'augment': '/lol-game-data/assets/v1/cherry-augments.json',
    }

    def __init__(self):
        self.paths = {}
        self.names = {}

    def load(self, client):
        for kind, endpoint in self.SOURCES.items():
            if kind in self.paths:
                continue
            value = client.get(endpoint)
            if value is None:
                continue
            rows = value.get('styles', []) if isinstance(value, dict) else value
            table, names = {}, {}
            for row in rows or []:
                if not isinstance(row, dict) or row.get('id') is None:
                    continue
                path = row.get('iconPath') or row.get('augmentSmallIconPath') or row.get('augmentLargeIconPath')
                if path:
                    table[int(row['id'])] = path
                names[int(row['id'])] = row.get('name') or row.get('nameTRA') or ''
            self.paths[kind] = table
            self.names[kind] = names

    def icon_file(self, client, kind, identifier):
        path = self.paths.get(kind, {}).get(identifier) if identifier else None
        if not path:
            return None
        suffix = pathlib.PurePosixPath(path).suffix or '.png'
        target = data_dir() / 'game-assets' / (hashlib.sha1(path.encode()).hexdigest()[:20] + suffix)
        if not target.is_file():
            content = client.get_asset(path)
            if not content:
                return None
            try:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
            except OSError:
                return None
        return str(target)


def attach_icons(client, game_data, match):
    """화면에서 쓸 그림 파일 경로를 전적 한 판에 붙인다."""
    match['spell_icons'] = [game_data.icon_file(client, 'spell', s) for s in match['spells']]
    match['item_icons'] = [game_data.icon_file(client, 'item', i) for i in match['items']]
    match['keystone_icon'] = game_data.icon_file(client, 'perk', match['keystone'])
    match['sub_style_icon'] = game_data.icon_file(client, 'style', match['sub_style'])
    match['augment_icons'] = [game_data.icon_file(client, 'augment', a) for a in match['augments']]
    return match


def profile_icon_file(client, identifier):
    """프로필 아이콘을 전적 창과 같은 폴더에 저장해 쓴다."""
    if type(identifier) is not int:
        return None
    target = data_dir() / 'profile-icons' / (str(identifier) + '.jpg')
    if not target.is_file():
        content = client.get_profile_icon(identifier)
        if content:
            try:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
            except OSError:
                return None
    return str(target) if target.is_file() else None


def load_history(client, game_data, begin=0, count=20, lp_history=None):
    """내 전적 페이지에 필요한 것을 한 번에 읽는다. 연결이 없으면 connected=False."""
    me = client.get('/lol-summoner/v1/current-summoner') or {}
    puuid = me.get('puuid')
    if not puuid:
        return dict(connected=False)
    stats = client.get('/lol-ranked/v1/ranked-stats/' + puuid) or {}
    solo, flex = ranked_entry(stats, 'RANKED_SOLO_5x5'), ranked_entry(stats, 'RANKED_FLEX_SR')
    history = lp_history or LpHistory()
    solo_points = history.record(puuid, 'RANKED_SOLO_5x5', solo) if solo else history.points(puuid)
    data = client.get('/lol-match-history/v1/products/lol/' + puuid + '/matches?begIndex=' + str(begin) + '&endIndex=' + str(begin + count - 1)) or {}
    container = data.get('games') or {}
    games = container.get('games', []) if isinstance(container, dict) else container
    game_data.load(client)
    matches = []
    for game in games or []:
        row = parse_match(game, puuid)
        if row:
            matches.append(attach_icons(client, game_data, row))
    matches.sort(key=lambda m: m['created'], reverse=True)
    return dict(connected=True, puuid=puuid, name=me.get('gameName') or me.get('displayName') or '', tag=me.get('tagLine') or '',
                level=me.get('summonerLevel'), xp=me.get('percentCompleteForNextLevel'), icon=profile_icon_file(client, me.get('profileIconId')),
                solo=solo, flex=flex, solo_points=solo_points, matches=matches, begin=begin, count=count,
                more=len(games or []) >= count)
