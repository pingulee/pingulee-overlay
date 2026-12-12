"""Centralized loader for crawled DDragon data."""
from __future__ import annotations

import json
from pathlib import Path

from paths import resource_root

BASE = resource_root()
ROOT = BASE
DATA_DIR = BASE / "data"
ICONS_DIR = BASE / "assets" / "icons"


class DataStore:
    def __init__(self) -> None:
        self.champions = json.loads((DATA_DIR / "champions.json").read_text(encoding="utf-8"))
        self.items = json.loads((DATA_DIR / "items.json").read_text(encoding="utf-8"))
        self.spells = json.loads((DATA_DIR / "spells.json").read_text(encoding="utf-8"))
        self.version = json.loads((DATA_DIR / "version.json").read_text(encoding="utf-8"))
        _ai = DATA_DIR / "active_items.json"
        self.active_items = json.loads(_ai.read_text(encoding="utf-8")) if _ai.exists() else {}

    def champion_name(self, cid: str) -> str:
        return self.champions.get(cid, {}).get("name", cid)

    def item_name(self, iid: str) -> str:
        return self.items.get(iid, {}).get("name", iid)

    def item_ability_haste(self, iid: str) -> int:
        return self.items.get(iid, {}).get("ability_haste", 0)

    def item_spell_haste(self, iid: str) -> int:
        return self.items.get(iid, {}).get("summoner_spell_haste", 0)

    def item_active_cd(self, iid: str) -> float | None:
        ai = self.active_items.get(str(iid))
        return float(ai["cd"]) if ai else None

    def item_active_label(self, iid: str) -> str | None:
        ai = self.active_items.get(str(iid))
        return ai.get("label") if ai else None

    def spell_cooldown(self, sid: str) -> float:
        return self.spells.get(sid, {}).get("cooldown", 0)

    def ultimate_cooldown(self, cid: str, rank: int) -> float:
        """rank: 1..N (returns 0 if ult not learned)."""
        if rank <= 0:
            return 0
        c = self.champions.get(cid)
        if not c:
            return 0
        cds = c["ult"]["cooldown"]
        return cds[min(rank - 1, len(cds) - 1)]

    @property
    def items_icon_dir(self) -> Path:
        return ICONS_DIR / "items"

    @property
    def champions_icon_dir(self) -> Path:
        return ICONS_DIR / "champions"

    @property
    def spells_icon_dir(self) -> Path:
        return ICONS_DIR / "spells"


global _instance
_instance: DataStore | None = None


def get_store() -> DataStore:
    global _instance
    if _instance is None:
        _instance = DataStore()
    return _instance
