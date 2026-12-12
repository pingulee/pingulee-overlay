"""Cooldown timer engine.

Tracks per-player state (champion, level, items, spells) and computes
real-time remaining cooldowns for D/F summoner spells and the ultimate,
applying item-derived ability haste and summoner spell haste.

Formula:
    effective_cd = base_cd / (1 + haste / 100)

Haste sources:
    ability_haste          -> ultimate cooldown
    summoner_spell_haste   -> D/F summoner spells

Ultimate rank by level (standard rule; exceptions exist):
    level < 6        -> rank 0 (not yet learned)
    6  <= level < 11 -> rank 1
    11 <= level < 16 -> rank 2
    level >= 16      -> rank 3
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from .data_store import get_store


def ult_rank_from_level(level: int) -> int:
    if level >= 16:
        return 3
    if level >= 11:
        return 2
    if level >= 6:
        return 1
    return 0


def cooldown_with_haste(base: float, haste: int) -> float:
    if base <= 0:
        return 0.0
    return base / (1.0 + haste / 100.0)


def remaining_seconds(
    used_at: float | None, effective_cd: float, now: float
) -> float | None:
    """None if not used / not tracked.
    0 if ready now.
    Otherwise, seconds until ready.
    """
    if used_at is None:
        return None
    elapsed = now - used_at
    if elapsed >= effective_cd:
        return 0.0
    return effective_cd - elapsed


@dataclass
class PlayerState:
    slot: str
    champion_id: str
    level: int = 1
    items: list[str] = field(default_factory=list)
    spell_d_id: str = ""
    spell_f_id: str = ""
    position: str = ""
    # Timestamps (time.time()) of the last use; None = not tracked.
    spell_d_used_at: float | None = None
    spell_f_used_at: float | None = None
    ult_used_at: float | None = None
    ward_used_at: float | None = None
    ward_uses: list[float] = field(default_factory=list)
    item_used_at: dict[str, float] = field(default_factory=dict)
    # Effective cooldown captured at the moment of use (haste can change
    # afterwards, e.g. buying items).
    spell_d_cd_at_use: float = 0.0
    spell_f_cd_at_use: float = 0.0
    ult_cd_at_use: float = 0.0
    ward_cd_at_use: float = 0.0
    item_cd_at_use: dict[str, float] = field(default_factory=dict)
    # Cosmic Insight rune: +18 summoner spell haste, +10 item haste.
    # (set manually from the UI)
    cosmic_insight: bool = False

    def set_level(self, lvl: int) -> None:
        self.level = max(1, min(18, int(lvl)))

    def set_items(self, item_ids: list[str]) -> None:
        self.items = [i for i in item_ids if i]

    def set_spells(self, d: str, f: str) -> None:
        self.spell_d_id = d
        self.spell_f_id = f

    def set_position(self, pos: str) -> None:
        self.position = (pos or "").upper()

    def set_cosmic_insight(self, enabled: bool) -> None:
        if self.cosmic_insight == bool(enabled):
            return
        self.cosmic_insight = bool(enabled)
        # Re-apply haste to timers that are already running.
        s = get_store()
        new_ssh = self.summoner_spell_haste
        new_ah = self.ability_haste
        new_ih = self.item_haste
        if self.spell_d_used_at is not None:
            self.spell_d_cd_at_use = cooldown_with_haste(s.spell_cooldown(self.spell_d_id), new_ssh)
        if self.spell_f_used_at is not None:
            self.spell_f_cd_at_use = cooldown_with_haste(s.spell_cooldown(self.spell_f_id), new_ssh)
        if self.ult_used_at is not None:
            self.ult_cd_at_use = cooldown_with_haste(
                s.ultimate_cooldown(self.champion_id, self.ult_rank), new_ah
            )
        for iid in list(self.item_used_at.keys()):
            base = s.item_active_cd(iid)
            if base is None:
                continue
            self.item_cd_at_use[iid] = cooldown_with_haste(base, new_ih)

    @property
    def ult_rank(self) -> int:
        return ult_rank_from_level(self.level)

    @property
    def ward_cooldown(self) -> float:
        """Stealth Ward 장신구 레벨별 충전 쿨타임 (소환사 스펠 haste 적용)."""
        lvl = max(1, min(18, self.level))
        base = 240.0 - (lvl - 1) * 120.0 / 17.0
        return cooldown_with_haste(base, self.summoner_spell_haste)

    @property
    def ward_max_charges(self) -> int:
        return 2

    @property
    def ability_haste(self) -> int:
        # Sum of ability haste from all items.
        s = get_store()
        return sum(s.item_ability_haste(i) for i in self.items)

    @property
    def summoner_spell_haste(self) -> int:
        s = get_store()
        total = sum(s.item_spell_haste(i) for i in self.items)
        if self.cosmic_insight:
            total += 18
        return total

    @property
    def item_haste(self) -> int:
        # Cosmic Insight grants 10 item haste.
        return 10 if self.cosmic_insight else 0


class TimerEngine:
    def __init__(self) -> None:
        self.store = get_store()
        self.players: dict[str, PlayerState] = {}

    def register(self, slot: str, champion_id: str) -> PlayerState:
        existing = self.players.get(slot)
        p = PlayerState(slot=slot, champion_id=champion_id)
        # Keep the manually toggled rune setting across re-registration.
        if existing is not None:
            p.cosmic_insight = existing.cosmic_insight
        self.players[slot] = p
        return p

    def mark_spell(self, slot: str, which: str, at: float | None = None) -> None:
        now = time.time()
        at = min(at if at is not None else now, now)
        p = self.players[slot]
        if which.upper() == "D":
            p.spell_d_used_at = at
            p.spell_d_cd_at_use = cooldown_with_haste(
                self.store.spell_cooldown(p.spell_d_id), p.summoner_spell_haste
            )
        elif which.upper() == "F":
            p.spell_f_used_at = at
            p.spell_f_cd_at_use = cooldown_with_haste(
                self.store.spell_cooldown(p.spell_f_id), p.summoner_spell_haste
            )
        else:
            raise ValueError(f"which must be 'D' or 'F', got {which!r}")

    def mark_ult(self, slot: str, at: float | None = None) -> None:
        now = time.time()
        at = min(at if at is not None else now, now)
        p = self.players[slot]
        p.ult_used_at = at
        p.ult_cd_at_use = cooldown_with_haste(
            self.store.ultimate_cooldown(p.champion_id, p.ult_rank), p.ability_haste
        )

    def mark_ward(self, slot: str, at: float | None = None) -> None:
        now = time.time()
        at = min(at if at is not None else now, now)
        p = self.players[slot]
        p.ward_used_at = at
        cd = p.ward_cooldown
        p.ward_cd_at_use = cd
        # Drop uses whose charge has already come back, then record this one.
        p.ward_uses = [t for t in p.ward_uses if at - t < cd]
        p.ward_uses.append(at)
        if len(p.ward_uses) > p.ward_max_charges:
            p.ward_uses = p.ward_uses[-p.ward_max_charges:]

    def mark_item(self, slot: str, item_id: str, at: float | None = None) -> None:
        now = time.time()
        at = min(at if at is not None else now, now)
        p = self.players[slot]
        p.item_used_at[item_id] = at
        base = self.store.item_active_cd(item_id) or 0
        p.item_cd_at_use[item_id] = cooldown_with_haste(base, p.item_haste)

    def reset_timer(self, slot: str, action: str) -> None:
        """Clear a timer (undo wrong tap). action: D/F/R/W or item_id or 'item:<id>'."""
        p = self.players.get(slot)
        if not p:
            return
        a = action.upper()
        if a == "D":
            p.spell_d_used_at = None; p.spell_d_cd_at_use = 0.0
        elif a == "F":
            p.spell_f_used_at = None; p.spell_f_cd_at_use = 0.0
        elif a == "R":
            p.ult_used_at = None; p.ult_cd_at_use = 0.0
        elif a == "W":
            p.ward_used_at = None; p.ward_cd_at_use = 0.0; p.ward_uses = []
        else:
            # Item timer.
            key = action[5:] if action.startswith("item:") else action
            p.item_used_at.pop(key, None)
            p.item_cd_at_use.pop(key, None)

    def set_remaining(self, slot: str, action: str, seconds: float) -> None:
        """Set remaining cooldown directly. 0 or negative clears the timer.
        action: D/F/R/W or item id string."""
        if seconds <= 0:
            self.reset_timer(slot, action)
            return
        p = self.players.get(slot)
        if not p:
            return
        a = action.upper()
        now = time.time()

        if a == "D":
            cd = cooldown_with_haste(self.store.spell_cooldown(p.spell_d_id), p.summoner_spell_haste)
            p.spell_d_used_at = now + seconds - cd if cd > 0 else now
        elif a == "F":
            cd = cooldown_with_haste(self.store.spell_cooldown(p.spell_f_id), p.summoner_spell_haste)
            p.spell_f_used_at = now + seconds - cd if cd > 0 else now
        elif a == "R":
            cd = cooldown_with_haste(
                self.store.ultimate_cooldown(p.champion_id, p.ult_rank), p.ability_haste
            )
            p.ult_used_at = now + seconds - cd if cd > 0 else now
        elif a == "W":
            # Ward: assume the level-1 base cooldown.
            p.ward_used_at = now + seconds - 240.0
        else:
            cd = self.store.item_active_cd(action) or 0
            if cd > 0:
                p.item_used_at[action] = now + seconds - cd

    def _ward_snapshot(self, p: PlayerState, now: float) -> dict:
        """와드 2충전 시스템: 남은 충전, 다음 충전까지 시간."""
        cd = p.ward_cd_at_use or p.ward_cooldown
        max_c = p.ward_max_charges
        # Uses still recharging.
        live = [t for t in p.ward_uses if now - t < cd]
        charges = max(0, max_c - len(live))
        next_at = None
        if live and charges < max_c:
            oldest = min(live)
            next_at = round(cd - (now - oldest), 1)
            if next_at <= 0:
                next_at = None
                charges += 1
        return {
            "effective": round(cd, 1),
            "charges": charges,
            "max_charges": max_c,
            "remaining": next_at,
        }

    def snapshot(self, now: float | None = None) -> dict:
        now = now if now is not None else time.time()
        out = {}
        for slot, p in self.players.items():
            cd_d_base = self.store.spell_cooldown(p.spell_d_id)
            cd_f_base = self.store.spell_cooldown(p.spell_f_id)
            cd_r_base = self.store.ultimate_cooldown(p.champion_id, p.ult_rank)
            sh = p.summoner_spell_haste
            ah = p.ability_haste
            cd_d_eff = cooldown_with_haste(cd_d_base, sh)
            cd_f_eff = cooldown_with_haste(cd_f_base, sh)
            cd_r_eff = cooldown_with_haste(cd_r_base, ah)

            out[slot] = {
                "champion_id": p.champion_id,
                "champion_name": self.store.champion_name(p.champion_id),
                "level": p.level,
                "ult_rank": p.ult_rank,
                "items": p.items,
                "position": p.position,
                "ability_haste": ah,
                "summoner_spell_haste": sh,
                "cosmic_insight": p.cosmic_insight,
                "D": {
                    "id": p.spell_d_id,
                    "base": cd_d_base,
                    "effective": round(cd_d_eff, 1),
                    # Use the cooldown captured at use time when available.
                    "remaining": (
                        round(r, 1)
                        if (r := remaining_seconds(p.spell_d_used_at, p.spell_d_cd_at_use or cd_d_eff, now))
                        is not None
                        else None
                    ),
                },
                "F": {
                    "id": p.spell_f_id,
                    "base": cd_f_base,
                    "effective": round(cd_f_eff, 1),
                    "remaining": (
                        round(r, 1)
                        if (r := remaining_seconds(p.spell_f_used_at, p.spell_f_cd_at_use or cd_f_eff, now))
                        is not None
                        else None
                    ),
                },
                "R": {
                    "rank": p.ult_rank,
                    "icon": self.store.champions.get(
                        p.champion_id, {}
                    ).get("ult", {}).get("icon", ""),
                    "base": cd_r_base,
                    "effective": round(cd_r_eff, 1),
                    "remaining": (
                        round(r, 1)
                        if (r := remaining_seconds(p.ult_used_at, p.ult_cd_at_use or cd_r_eff, now))
                        is not None
                        else None
                    ),
                },
                "W": self._ward_snapshot(p, now),
                "item_actives": {
                    iid: {
                        "effective": cooldown_with_haste(
                            self.store.item_active_cd(iid) or 0, p.item_haste
                        ),
                        "label": self.store.item_active_label(iid) or iid,
                        "remaining": (
                            round(r, 1)
                            if (r := remaining_seconds(
                                p.item_used_at.get(iid),
                                p.item_cd_at_use.get(iid) or cooldown_with_haste(
                                    self.store.item_active_cd(iid) or 0, p.item_haste),
                                now,
                            ))
                            is not None
                            else None
                        ),
                    }
                    for iid in p.items
                    if self.store.item_active_cd(iid) is not None
                },
            }
        return out
