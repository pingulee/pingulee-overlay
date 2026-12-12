"""게임 모드와 공개 인벤토리 정보를 화면 모델로 변환한다."""
import math


def map_number(raw):
    data=raw.get('gameData') or {}
    try:
        return int(data.get('mapNumber') or str(data.get('mapName','')).removeprefix('Map'))
    except (TypeError,ValueError):
        return None


def summoners_rift(raw):
    mode=str((raw.get('gameData') or {}).get('gameMode','')).upper()
    return map_number(raw)==11 and mode in ('CLASSIC','PRACTICETOOL')


def enrich_snapshot(snapshot,raw):
    result=dict(snapshot)
    result['map_number']=map_number(raw)
    result['game_mode']=(raw.get('gameData') or {}).get('gameMode')
    result['spell_tracking_enabled']=bool(snapshot.get('connected') and summoners_rift(raw))
    return result


def identity(player):
    return player.get('riotId') or player.get('summonerName')


_ITEM_TOTALS=None


def item_total(item_id):
    """Blitz처럼 아이템 전체 가격(하위 아이템 포함)을 쓴다. Live Client의 price는 조합 비용뿐이다."""
    global _ITEM_TOTALS
    if _ITEM_TOTALS is None:
        import json
        root=__import__('paths').resource_root()
        try:
            data=json.loads((root/'data/items.json').read_text(encoding='utf-8'))
            _ITEM_TOTALS={str(key):value.get('gold_total') for key,value in data.items() if isinstance(value,dict)}
        except (OSError,ValueError):_ITEM_TOTALS={}
    value=_ITEM_TOTALS.get(str(item_id))
    return value if isinstance(value,(int,float)) and value>=0 else None


def inventory_value(items):
    if not isinstance(items,list):
        return None
    total=0
    for item in items:
        if not isinstance(item,dict):
            return None
        if item.get('slot')==6:
            continue
        total_price=item_total(item.get('itemID'))
        price,count=(total_price if total_price is not None else item.get('price')),item.get('count',1)
        if not isinstance(price,(int,float)) or not isinstance(count,(int,float)):
            return None
        if not math.isfinite(price) or not math.isfinite(count) or price<0 or count<0:
            return None
        total+=price*count
    return round(total)


def item_comparisons(raw):
    players=raw.get('allPlayers') or []
    own=next((p for p in players if identity(p) and identity(p)==identity(raw.get('activePlayer') or {})),None)
    if own is None:
        return []
    allies=[p for p in players if p.get('team')==own.get('team')]
    enemies=[p for p in players if p.get('team')!=own.get('team')]
    rows=[]
    for role,label in (('TOP','탑'),('JUNGLE','정글'),('MIDDLE','미드'),('BOTTOM','바텀'),('UTILITY','서포터')):
        a=[p for p in allies if p.get('position')==role]
        b=[p for p in enemies if p.get('position')==role]
        if len(a)==len(b)==1:
            av,bv=inventory_value(a[0].get('items')),inventory_value(b[0].get('items'))
            if av is not None and bv is not None:
                rows.append(dict(label=label,ally=av,enemy=bv,difference=av-bv))
    av=[inventory_value(p.get('items')) for p in allies]
    bv=[inventory_value(p.get('items')) for p in enemies]
    if av and bv and all(v is not None for v in av+bv):
        rows.append(dict(label='팀 합계',ally=sum(av),enemy=sum(bv),difference=sum(av)-sum(bv)))
    return rows


ROLE_ORDER=('TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY')


def scoreboard_order(players):
    """탭 점수판과 같은 순서. 모든 플레이어에 포지션이 있으면 포지션 순서를 따른다."""
    if players and all(p.get('position') in ROLE_ORDER for p in players) and len({p.get('position') for p in players})==len(players):
        return sorted(players,key=lambda p:ROLE_ORDER.index(p['position']))
    return list(players)


def scoreboard_gold(raw):
    """탭 점수판 줄별 아이템 가치 비교. 게임 점수판은 내 진영과 상관없이 왼쪽이 블루(ORDER), 오른쪽이 레드(CHAOS)다."""
    players=raw.get('allPlayers') or []
    own=next((p for p in players if identity(p) and identity(p)==identity(raw.get('activePlayer') or {})),None)
    if own is None:
        return None
    left=scoreboard_order([p for p in players if p.get('team')=='ORDER'])
    right=scoreboard_order([p for p in players if p.get('team')!='ORDER'])
    values=lambda team:[inventory_value(p.get('items')) for p in team]
    lv,rv=values(left),values(right)
    rows=[]
    for index in range(min(5,max(len(lv),len(rv)))):
        a=lv[index] if index<len(lv) else None
        b=rv[index] if index<len(rv) else None
        rows.append(None if a is None or b is None else dict(left=a,right=b,difference=a-b))
    totals=None
    if lv and rv and all(v is not None for v in lv+rv):
        totals=dict(left=sum(lv),right=sum(rv),difference=sum(lv)-sum(rv))
    return dict(left_side='ORDER',own_side=own.get('team'),rows=rows,totals=totals)


def own_trinket(raw):
    own=next((p for p in raw.get('allPlayers',[]) if identity(p) and identity(p)==identity(raw.get('activePlayer') or {})),{})
    return next((i for i in own.get('items',[]) if i.get('slot')==6),None)
