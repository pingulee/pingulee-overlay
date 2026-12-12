"""오버레이 설정 저장 — %APPDATA%\\pinglee\\overlay.json"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any


def _config_dir() -> Path:
    if sys.platform == "win32":
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
    elif sys.platform == "darwin":
        base = os.path.expanduser("~/Library/Application Support")
    else:
        base = os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config")
    p = Path(base) / "pinglee"
    p.mkdir(parents=True, exist_ok=True)
    return p


CONFIG_PATH = _config_dir() / "overlay.json"

DEFAULTS: dict[str, Any] = {
    "x": None,
    "y": None,
    "scale": 1.0,
    "show_ally": False,
    "edit_mode": False,
    "time_format": "auto",
}


def load() -> dict[str, Any]:
    if not CONFIG_PATH.exists():
        return DEFAULTS.copy()
    try:
        data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        merged = DEFAULTS.copy()
        if isinstance(data, dict):
            merged.update({k: v for k, v in data.items() if k in DEFAULTS})
        return merged
    except Exception:
        return DEFAULTS.copy()


def save(d: dict[str, Any]) -> None:
    try:
        clean = {k: d.get(k, DEFAULTS[k]) for k in DEFAULTS}
        CONFIG_PATH.write_text(json.dumps(clean, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception:
        pass


def update(partial: dict[str, Any]) -> dict[str, Any]:
    current = load()
    current.update({k: v for k, v in partial.items() if k in DEFAULTS})
    save(current)
    return current
