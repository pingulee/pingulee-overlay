"""설치된 Riot 클라이언트 찾기와 롤 실행 (League Akari client-installation과 같은 방식, MIT, Hanxven)."""
from __future__ import annotations

import json
import os
import pathlib
import subprocess


def installs_file() -> pathlib.Path:
    return pathlib.Path(os.environ.get('ProgramData', r'C:\ProgramData')) / 'Riot Games' / 'RiotClientInstalls.json'


def riot_client_path() -> str | None:
    """RiotClientInstalls.json에 적힌 Riot 클라이언트(RiotClientServices.exe) 중 실제로 있는 것."""
    try:
        data = json.loads(installs_file().read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict):
        return None
    candidates = []
    associated = data.get('associated_client')
    if isinstance(associated, dict):
        candidates += [v for v in associated.values() if isinstance(v, str)]
    candidates += [data.get(k) for k in ('rc_default', 'rc_live') if isinstance(data.get(k), str)]
    for value in candidates:
        path = pathlib.Path(value)
        if path.name.lower() == 'riotclientservices.exe' and path.is_file():
            return str(path)
    return None


def launch_league(path: str) -> bool:
    """Riot 클라이언트로 리그 오브 레전드를 켠다."""
    try:
        subprocess.Popen([path, '--launch-product=league_of_legends', '--launch-patchline=live'],
                         close_fds=True, creationflags=getattr(subprocess, 'DETACHED_PROCESS', 0))
        return True
    except OSError:
        return False
