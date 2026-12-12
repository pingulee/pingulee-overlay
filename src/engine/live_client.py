"""Riot Live Client Data API adapter.

LoL's running client exposes a local HTTPS endpoint on
``https://127.0.0.1:2999/liveclientdata/*`` while a match is active. The
payload is fully structured JSON — champions, items, summoner spells,
levels, game time, events. No OCR, no template matching.

Scope permitted by project policy (see feedback_exclude_game_client_touch):
  - /allgamedata, /gamestats, /playerlist, /activeplayer, /eventdata
  - Configurable BASE so this can reach LCA running on a separate LoL
    gaming box (Windows / Mac) via SSH tunnel or a thin relay, since the
    analyzer itself runs on Linux where LoL won't launch.

Caveats:
  - LCA deliberately does NOT expose enemy spell cooldown state. So even
    with LCA connected, the visual HudAnalyzer is still the ground truth
    for "when was an enemy spell cast".
  - LCA uses self-signed TLS; ``verify=False`` is the officially
    documented way to consume it.
"""
from __future__ import annotations

import logging
import os
import re
from dataclasses import dataclass, field

import requests
import urllib3

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)


DEFAULT_BASE = os.environ.get(
    "LCA_BASE", "https://127.0.0.1:2999/liveclientdata"
)
_TIMEOUT = float(os.environ.get("LCA_TIMEOUT", "0.6"))





_DISPLAY_TO_DDRAGON = {
    "Wukong": "MonkeyKing",
    "Nunu & Willump": "Nunu",
    "Renata Glasc": "Renata",
    "Cho'Gath": "Chogath",
    "Kai'Sa": "Kaisa",
    "Kha'Zix": "Khazix",
    "Kog'Maw": "KogMaw",
    "LeBlanc": "Leblanc",
    "Rek'Sai": "RekSai",
    "Vel'Koz": "Velkoz",
    "Dr. Mundo": "DrMundo",
    "Jarvan IV": "JarvanIV",
    "Master Yi": "MasterYi",
    "Miss Fortune": "MissFortune",
    "Twisted Fate": "TwistedFate",
    "Tahm Kench": "TahmKench",
    "Xin Zhao": "XinZhao",
    "Aurelion Sol": "AurelionSol",
    "Lee Sin": "LeeSin",
    "K'Sante": "KSante",
    "Bel'Veth": "Belveth",
}


_SPELL_NAME_TO_ID = {
    "Flash": "SummonerFlash", "점멸": "SummonerFlash",
    "Ignite": "SummonerDot", "점화": "SummonerDot",
    "Teleport": "SummonerTeleport", "순간이동": "SummonerTeleport",
    "Heal": "SummonerHeal", "회복": "SummonerHeal",
    "Exhaust": "SummonerExhaust", "탈진": "SummonerExhaust",
    "Barrier": "SummonerBarrier", "방어막": "SummonerBarrier",
    "Cleanse": "SummonerBoost", "정화": "SummonerBoost",
    "Ghost": "SummonerHaste", "유체화": "SummonerHaste",
    "Smite": "SummonerSmite", "강타": "SummonerSmite",
}


_LOCALIZED_NAME_TO_ID: dict[str, str] | None = None

def _ensure_localized_index() -> dict[str, str]:
    """champions.json의 한글(또는 현지화) name을 역으로 DDragon id로 매핑."""
    global _LOCALIZED_NAME_TO_ID
    if _LOCALIZED_NAME_TO_ID is not None:
        return _LOCALIZED_NAME_TO_ID
    try:
        from engine.data_store import get_store
        store = get_store()
        _LOCALIZED_NAME_TO_ID = {
            (info.get("name") or "").strip(): cid
            for cid, info in store.champions.items()
            if info.get("name")
        }
    except Exception:
        _LOCALIZED_NAME_TO_ID = {}
    return _LOCALIZED_NAME_TO_ID


def champion_name_to_ddragon(display_name: str) -> str:
    if not display_name:
        return ""
    if display_name in _DISPLAY_TO_DDRAGON:
        return _DISPLAY_TO_DDRAGON[display_name]

    idx = _ensure_localized_index()
    if display_name in idx:
        return idx[display_name]

    cleaned = re.sub(r"[^A-Za-z0-9]", "", display_name)
    if cleaned:
        return cleaned
    return ""


def _raw_champion_to_ddragon(raw: str) -> str:
    """'game_character_displayname_Yone' → 'Yone' (locale-independent)."""
    prefix = "game_character_displayname_"
    if raw.startswith(prefix):
        name = raw[len(prefix):]
        return _DISPLAY_TO_DDRAGON.get(name, name)
    return ""



_RAW_SPELL_PREFIX = "GeneratedTip_SummonerSpell_"
_RAW_SPELL_SUFFIX = "_DisplayName"


_RAW_SPELL_REMAP = {
    "S12_SummonerTeleportUpgrade": "SummonerTeleport",
    "SummonerTeleportUpgrade": "SummonerTeleport",
}

def _raw_spell_to_id(raw: str) -> str | None:
    """'GeneratedTip_SummonerSpell_SummonerFlash_DisplayName' → 'SummonerFlash'."""
    if raw.startswith(_RAW_SPELL_PREFIX) and raw.endswith(_RAW_SPELL_SUFFIX):
        extracted = raw[len(_RAW_SPELL_PREFIX):-len(_RAW_SPELL_SUFFIX)]
        return _RAW_SPELL_REMAP.get(extracted, extracted)
    return None


def spell_name_to_id(display_name: str) -> str | None:
    return _SPELL_NAME_TO_ID.get(display_name)


@dataclass
class LcaPlayer:
    slot: str
    champion_id: str
    champion_name_display: str
    level: int
    items: list[str] = field(default_factory=list)
    spell_d_id: str | None = None
    spell_f_id: str | None = None
    team_side: str = ""
    is_self: bool = False
    position: str = ""


@dataclass
class LcaSnapshot:
    game_time: float
    my_team_side: str
    players: list[LcaPlayer]
    raw: dict = field(default_factory=dict)


class LiveClientAdapter:
    def __init__(self, base=None):
        self._session = requests.Session()
        self._session.verify = False  # LoL's local API uses a self-signed certificate.
        self._session.trust_env = False
        self._session.proxies.clear()
        self._base = 'https://127.0.0.1:2999/liveclientdata'
        self._log = logging.getLogger(self.__class__.__name__)
        from spell_rules import SpellLoadouts
        self._spell_loadouts = SpellLoadouts()

    @property
    def base_url(self) -> str:
        return self._base

    def available(self):
        try:
            response = self._session.get(
                'https://127.0.0.1:2999/liveclientdata/gamestats',
                timeout=0.6, allow_redirects=False,
            )
            return response.status_code == 200
        except requests.RequestException:
            return False

    def fetch(self):
        try:
            response = self._session.get(
                'https://127.0.0.1:2999/liveclientdata/allgamedata',
                timeout=0.6, allow_redirects=False,
            )
            if response.status_code != 200:
                return None
            data = response.json()
        except (requests.RequestException, ValueError):
            return None
        # Practice-tool target dummies are returned as players with empty names
        # and error dictionaries instead of spell/item arrays. They are not champions.
        data = dict(data)
        data['allPlayers'] = [player for player in data.get('allPlayers', [])
                              if isinstance(player, dict) and
                              (player.get('rawChampionName') or player.get('championName'))]
        self._feature_raw = data
        snapshot = self._parse(data)
        self._feature_snapshot = snapshot
        from client_locale import observe_live_names
        observe_live_names(snapshot.players, data['allPlayers'])
        return self._spell_loadouts.apply(snapshot)

    @staticmethod
    def _parse(data: dict) -> LcaSnapshot:
        gs = data.get("gameData") or data.get("gameStats") or {}
        game_time = float(gs.get("gameTime", 0))

        active_name = (
            data.get("activePlayer", {}).get("summonerName")
            or data.get("activePlayer", {}).get("riotIdGameName")
            or ""
        )
        all_players = data.get("allPlayers", [])


        my_team_side = ""
        for p in all_players:
            if (p.get("summonerName") == active_name
                    or p.get("riotIdGameName") == active_name):
                my_team_side = p.get("team", "")
                break


        team_counters = {"ORDER": 0, "CHAOS": 0}
        mapped = []
        for p in all_players:
            team = p.get("team", "")
            team_counters[team] = team_counters.get(team, 0) + 1
            idx = team_counters[team]
            is_enemy = team != my_team_side and my_team_side != ""
            prefix = "RED" if is_enemy else "BLUE"
            slot = f"{prefix}_{idx}"

            display = p.get("championName", "")

            raw = p.get("rawChampionName", "")
            champ_id = _raw_champion_to_ddragon(raw) or champion_name_to_ddragon(display)
            items = [
                str(it.get("itemID")) for it in p.get("items", [])
                if it.get("itemID")
            ]
            spells = p.get("summonerSpells", {})
            s1 = spell_name_to_id(
                spells.get("summonerSpellOne", {}).get("displayName", "")
            ) or _raw_spell_to_id(
                spells.get("summonerSpellOne", {}).get("rawDisplayName", "")
            )
            s2 = spell_name_to_id(
                spells.get("summonerSpellTwo", {}).get("displayName", "")
            ) or _raw_spell_to_id(
                spells.get("summonerSpellTwo", {}).get("rawDisplayName", "")
            )

            mapped.append(LcaPlayer(
                slot=slot,
                champion_id=champ_id,
                champion_name_display=display,
                level=int(p.get("level", 1)),
                items=items,
                spell_d_id=s1,
                spell_f_id=s2,
                team_side=team,
                is_self=(
                    p.get("summonerName") == active_name
                    or p.get("riotIdGameName") == active_name
                ),
                position=p.get("position", "") or "",
            ))

        return LcaSnapshot(
            game_time=game_time,
            my_team_side=my_team_side,
            players=mapped,
            raw=data,
        )
