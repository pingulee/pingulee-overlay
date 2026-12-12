"""설치된 롤 클라이언트 찾기와 실행: Riot 클라이언트, 중국 서버의 TCLS·WeGame (League Akari client-installation과 같은 방식, MIT, Hanxven)."""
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


# 중국 서버(텐센트) 롤은 설치 프로그램이 레지스트리 Tencent\LOL 의 InstallPath에 설치 폴더를 적는다.
TENCENT_KEYS = (r'Software\Tencent\LOL', r'SOFTWARE\WOW6432Node\Tencent\LOL')


def tencent_league_root() -> pathlib.Path | None:
    """중국 서버 롤 설치 폴더 (예: D:\\China\\英雄联盟(26)). 없으면 None."""
    try:
        import winreg
    except ImportError:
        return None
    for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        for key_path in TENCENT_KEYS:
            try:
                with winreg.OpenKey(hive, key_path) as key:
                    value, _ = winreg.QueryValueEx(key, 'InstallPath')
            except OSError:
                continue
            if isinstance(value, str) and value and pathlib.Path(value).is_dir():
                return pathlib.Path(value)
    return None


def installed_clients() -> list[tuple[str, str, str]]:
    """(종류, 이름, 실행 파일) 목록. Akari처럼 TCLS, WeGame, Riot 순서."""
    clients = []
    root = tencent_league_root()
    if root is not None:
        for kind, title, relative in (('tcls', 'TCLS Client', ('TCLS', 'client.exe')),
                                      ('wegame', 'WeGame', ('WeGameLauncher', 'launcher.exe'))):
            path = root.joinpath(*relative)
            if path.is_file():
                clients.append((kind, title, str(path)))
    riot = riot_client_path()
    if riot:
        clients.append(('riot', 'Riot Client', riot))
    return clients


def launch_client(kind: str, path: str) -> bool:
    """Riot 클라이언트는 롤을 바로 켜고, TCLS·WeGame은 자기 폴더에서 실행한다."""
    if kind == 'riot':
        return launch_league(path)
    try:
        subprocess.Popen([path], cwd=str(pathlib.Path(path).parent), close_fds=True,
                         creationflags=getattr(subprocess, 'DETACHED_PROCESS', 0))
        return True
    except OSError:
        return False
