"""Assume Cosmic Insight for Inspiration users unless manually overridden."""
known = {}
manual = {}
_last_game_time = None


def confirmed(runes, full=None):
    runes = runes or {}
    if (runes.get('secondaryRuneTree') or {}).get('id') == 8300:
        return True
    if full and full.get('generalRunes') is not None:
        return any(r.get('id') == 8347 for r in full['generalRunes'])
    trees = [(runes.get(k) or {}).get('id') for k in ('primaryRuneTree','secondaryRuneTree')]
    if 8300 in trees:
        return True
    if all(trees):
        return False
    return None


def toggle_manual(player):
    enabled = not player.cosmic_insight
    manual[(player.slot,player.champion_id)] = enabled
    player.set_cosmic_insight(enabled)
    return enabled


def observe_match(game_time, players):
    global _last_game_time
    if _last_game_time is not None and game_time < _last_game_time-5:
        manual.clear()
    _last_game_time = game_time
    active = {(player.slot,player.champion_id) for player in players}
    for key in tuple(manual):
        if key not in active:
            manual.pop(key,None)


def install():
    """게임 정보를 읽을 때마다 룬에서 우주적 통찰력 여부를 확인해 known에 담는다."""
    from engine.live_client import LiveClientAdapter
    fetch = LiveClientAdapter.fetch
    if getattr(fetch, '_cosmic_wrapped', False):
        return

    def wrapped_fetch(self):
        result = fetch(self)
        values = {}
        if result:
            observe_match(result.game_time, result.players)
            raw = result.raw
            for parsed, player in zip(result.players, raw.get('allPlayers', [])):
                full = raw.get('activePlayer', {}).get('fullRunes') if parsed.is_self else None
                value = confirmed(player.get('runes', {}), full)
                if value is not None:
                    values[(parsed.slot, parsed.champion_id)] = value
        global known
        known = values
        return result

    wrapped_fetch._cosmic_wrapped = True
    LiveClientAdapter.fetch = wrapped_fetch


def publish(engine, snapshot):
    """수동 선택 > 룬 확인 순서로 타이머 엔진에 반영하고, 같은 값을 화면용 줄에도 적는다."""
    for slot, player in engine.players.items():
        key = (slot, player.champion_id)
        value = manual.get(key, known.get(key))
        if value is not None and player.cosmic_insight != value:
            player.set_cosmic_insight(value)
    for group in ('players', 'enemies', 'allies'):
        for row in snapshot.get(group, []) or []:
            player = engine.players.get(row.get('slot'))
            if player is not None:
                row['cosmic_insight'] = player.cosmic_insight
