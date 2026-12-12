"""실행 중인 로컬 롤 클라이언트의 읽기 전용 API 연결."""
import json
import os
import pathlib
import subprocess
import time
import requests
import re


def discover_lockfile():
    candidates=[pathlib.Path(r'D:\Riot Games\League of Legends\lockfile'),
                pathlib.Path(r'C:\Riot Games\League of Legends\lockfile')]
    for root in (os.environ.get('ProgramFiles'),os.environ.get('ProgramFiles(x86)')):
        if root:candidates.append(pathlib.Path(root)/'Riot Games/League of Legends/lockfile')
    for candidate in candidates:
        if candidate.is_file():return candidate
    command="[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); Get-CimInstance Win32_Process -Filter \"Name='LeagueClientUx.exe'\" | Select-Object -ExpandProperty ExecutablePath | ConvertTo-Json -Compress"
    result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',command],
                          capture_output=True,text=True,encoding='utf-8',errors='replace',
                          timeout=8,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try:paths=json.loads(result.stdout)
    except ValueError:return None
    for path in ([paths] if isinstance(paths,str) else paths or []):
        candidate=pathlib.Path(path).parent/'lockfile'
        if candidate.is_file():return candidate
    return None


class LeagueClient:
    # League Akari 연결 메뉴와 같은 클라이언트 제어 (Restart UX, Launch/Kill UX, Quit, Play Again)
    ACTIONS={'restart_ux':'/riotclient/kill-and-restart-ux','launch_ux':'/riotclient/launch-ux','kill_ux':'/riotclient/kill-ux',
             'quit_client':'/process-control/v1/process/quit','play_again':'/lol-lobby/v2/play-again'}

    def __init__(self):
        self.path=None;self.retry_at=0
        self.disconnected=False
        self.session=requests.Session();self.session.trust_env=False;self.session.verify=False

    def get(self,endpoint):
        if self.disconnected:return None
        return self._get(endpoint)

    def disconnect(self):
        """Akari의 Disconnect: 클라이언트 조회를 멈춘다(클라이언트는 그대로 둔다)."""
        self.disconnected=True

    def connect(self):
        self.disconnected=False;self.retry_at=0

    def client_pid(self):
        """실행 중인 클라이언트의 PID (lockfile 기준). 없으면 None."""
        path=self.path if self.path and self.path.is_file() else discover_lockfile()
        if path is None:return None
        try:
            values=path.read_text(encoding='utf-8').strip().split(':')
            return int(values[1]) if len(values)==5 else None
        except (OSError,ValueError):
            return None

    def action(self,name):
        """허용된 제어 요청만 POST로 보낸다. 성공하면 True."""
        endpoint=self.ACTIONS.get(name)
        if endpoint is None:raise ValueError('허용되지 않은 클라이언트 제어입니다')
        if self.disconnected:return False
        return self._request('post',endpoint) is not None

    def get_profile_icon(self,identifier):
        if type(identifier) is not int or not 0<=identifier<=100000:return None
        return self._get('/lol-game-data/assets/v1/profile-icons/'+str(identifier)+'.jpg',binary=True)

    def get_champion_icon(self,identifier):
        if type(identifier) is not int or not -1<=identifier<=100000:return None
        return self._get('/lol-game-data/assets/v1/champion-icons/'+str(identifier)+'.png',binary=True)

    def get_asset(self,path):
        if not isinstance(path,str):return None
        # 클라이언트는 'lol-game-data/assets/...'처럼 앞의 / 없이 주기도 한다.
        if not path.startswith('/'):path='/'+path
        if not path.startswith('/lol-game-data/assets/'):return None
        return self._get(path,binary=True)

    def _get(self,endpoint,binary=False):
        allowed=('/lol-lobby/v2/','/lol-gameflow/v1/','/lol-champ-select/v1/','/lol-ranked/v1/','/lol-match-history/v1/','/lol-summoner/v1/','/lol-summoner/v2/summoners/puuid/','/entitlements/v1/token','/riotclient/region-locale','/lol-game-queues/v1/queues',
                 # 전적 화면의 아이템·스펠·룬·증강 이름과 그림 경로 (읽기 전용 게임 데이터)
                 '/lol-game-data/assets/v1/items.json','/lol-game-data/assets/v1/summoner-spells.json','/lol-game-data/assets/v1/perks.json',
                 '/lol-game-data/assets/v1/perkstyles.json','/lol-game-data/assets/v1/cherry-augments.json')
        asset=bool(binary and (re.fullmatch(r'/lol-game-data/assets/v1/profile-icons/[0-9]+\.jpg',endpoint)
                               or re.fullmatch(r'/lol-game-data/assets/v1/champion-icons/-?[0-9]+\.png',endpoint)
                               # 모드·맵 아이콘(게임 모드 그림): 제목 줄에 쓴다.
                               or re.fullmatch(r'/lol-game-data/assets/[A-Za-z0-9_\-/.]+\.(png|jpg|svg)',endpoint)))
        if (not asset and not endpoint.startswith(allowed)) or '://' in endpoint or '..' in endpoint:
            raise ValueError('허용되지 않은 클라이언트 조회입니다')
        if not self.path or not self.path.is_file():
            if time.monotonic()<self.retry_at:return None
            self.retry_at=time.monotonic()+15
            self.path=discover_lockfile()
        if self.path is None:return None
        try:
            values=self.path.read_text(encoding='utf-8').strip().split(':')
            if len(values)!=5 or values[4]!='https':return None
            port=int(values[2]);password=values[3]
            from network_policy import local_client_connection
            with local_client_connection(port):
                response=self.session.get('https://127.0.0.1:'+str(port)+endpoint,
                    auth=('riot',password),timeout=(1,3),allow_redirects=False)
                if response.status_code!=200:return None
                if binary:return response.content if len(response.content)<=1_000_000 else None
                return response.json()
        except (OSError,ValueError,requests.RequestException):
            return None


def _post(self,endpoint):
    if not self.path or not self.path.is_file():self.path=discover_lockfile()
    if self.path is None:return None
    try:
        values=self.path.read_text(encoding='utf-8').strip().split(':')
        if len(values)!=5 or values[4]!='https':return None
        port=int(values[2]);password=values[3]
        from network_policy import local_client_connection
        with local_client_connection(port):
            response=self.session.post('https://127.0.0.1:'+str(port)+endpoint,auth=('riot',password),timeout=(1,5),allow_redirects=False)
        return True if 200<=response.status_code<300 else None
    except (OSError,ValueError,requests.RequestException):
        return None


def _request(self,method,endpoint):
    if method!='post' or endpoint not in LeagueClient.ACTIONS.values():raise ValueError('허용되지 않은 클라이언트 제어입니다')
    return _post(self,endpoint)


LeagueClient._request=_request
