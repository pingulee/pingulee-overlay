"""Overlay 데이터 소스.

LCA(Live Client Data API) 127.0.0.1:2999 를 polling 하며,
적팀 5명의 챔피언/레벨/스펠/아이템을 분석 후 cooldown 상태 계산.

서버/로그인 의존 X — 게임 PC에서 단독 실행 가능.
"""
from __future__ import annotations

import time
import threading
from typing import Callable


from engine.live_client import LiveClientAdapter
from engine.timer import TimerEngine
from engine.data_store import get_store


class DataSource:
    """LCA 폴링 + 타이머 엔진을 별도 스레드에서 돌리고 콜백으로 스냅샷 전달."""

    def __init__(self, on_snapshot: Callable[[dict], None], poll_interval: float = 0.4) -> None:
        self._on_snapshot = on_snapshot
        self._poll_interval = poll_interval
        self._stop = threading.Event()
        self._thread = None
        self._lca = LiveClientAdapter()
        self._engine = TimerEngine()
        self._store = get_store()

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True, name="pinglee-live-data")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=1.5)

    def _loop(self) -> None:
        last_my_team = ""
        while not self._stop.is_set():
            snap = None
            try:
                snap = self._lca.fetch()
            except Exception:
                snap = None

            if snap is None:
                self._on_snapshot({"connected": False, "players": []})
                time.sleep(self._poll_interval)
                continue


            my_team = snap.my_team_side
            allies = [p for p in snap.players if p.team_side and p.team_side == my_team]
            enemies = [p for p in snap.players if p.team_side and p.team_side != my_team]


            if last_my_team and last_my_team != my_team:
                self._engine = TimerEngine()
            last_my_team = my_team


            for p in enemies + allies:
                if not p.champion_id:
                    continue
                state = self._engine.players.get(p.slot)
                if state is None or state.champion_id != p.champion_id:
                    state = self._engine.register(p.slot, p.champion_id)
                state.set_level(p.level)
                state.set_items(p.items)
                if p.spell_d_id and not state.spell_d_id:
                    state.spell_d_id = p.spell_d_id
                if p.spell_f_id and not state.spell_f_id:
                    state.spell_f_id = p.spell_f_id


            now = time.time()
            def _to_payload(p, side: str):
                state = self._engine.players.get(p.slot)
                if not state:
                    return None


                TRINKETS = {"3340", "3363", "3364", "2420"}
                active_list = []
                for iid in p.items:
                    cd = self._store.item_active_cd(iid)
                    label = self._store.item_active_label(iid) or self._store.item_name(iid) or iid
                    used_at = state.item_used_at.get(iid)
                    cd_at_use = state.item_cd_at_use.get(iid, 0)
                    if used_at is None or not cd:
                        rem = 0.0
                    else:
                        rem = max(0.0, cd_at_use - (now - used_at))
                    active_list.append({
                        "id": iid, "label": label,
                        "remaining": rem, "base_cd": cd or 0,
                        "has_active": bool(cd and cd > 0),
                        "_priority": 1 if iid in TRINKETS else (0 if cd else 2),
                    })

                active_list.sort(key=lambda it: (it["_priority"], it["id"]))
                return {
                    "slot": p.slot,
                    "side": side,
                    "champion_id": p.champion_id,
                    "champion_name": self._store.champion_name(p.champion_id),
                    "level": p.level,
                    "spell_d_id": state.spell_d_id,
                    "spell_f_id": state.spell_f_id,
                    "spell_d_remaining": _spell_remaining(state, "d", now),
                    "spell_f_remaining": _spell_remaining(state, "f", now),
                    "ult_remaining": _ult_remaining(state, now, self._store),
                    "cosmic_insight": state.cosmic_insight,
                    "active_items": active_list,
                }
            payload_enemies = [x for x in (_to_payload(p, "enemy") for p in enemies) if x]
            payload_allies = [x for x in (_to_payload(p, "ally") for p in allies) if x]

            self._on_snapshot({
                "connected": True,
                "game_time": snap.game_time,
                "players": payload_enemies,
                "enemies": payload_enemies,
                "allies": payload_allies,
            })
            time.sleep(self._poll_interval)


def _spell_remaining(state, slot: str, now: float) -> float:
    used_at = getattr(state, f"spell_{slot}_used_at", None)
    cd_lock = getattr(state, f"spell_{slot}_cd_at_use", None)
    if used_at is None or cd_lock is None:
        return 0.0
    elapsed = now - used_at
    return max(0.0, cd_lock - elapsed)


def _ult_remaining(state, now: float, store) -> float:
    used_at = getattr(state, "ult_used_at", None)
    if used_at is None:
        return 0.0
    rank = getattr(state, "ult_rank", 1)
    base = store.ultimate_cooldown(state.champion_id, rank)
    if base <= 0:
        return 0.0

    ah = state.ability_haste
    actual = base / (1.0 + ah / 100.0)
    elapsed = now - used_at
    return max(0.0, actual - elapsed)



def mark_used(engine: TimerEngine, slot: str, kind: str) -> None:
    if slot not in engine.players:
        return
    k = kind.upper()
    if k in ("D", "F"):
        engine.mark_spell(slot, k)
    elif k == "R":
        engine.mark_ult(slot)
