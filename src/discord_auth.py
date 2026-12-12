"""Discord 로그인 (OAuth2 implicit grant, 비밀 키 없이).

흐름:
1. PC 안에 잠깐 작은 웹 서버(127.0.0.1:REDIRECT_PORT)를 띄운다.
2. 기본 브라우저로 Discord 승인 페이지를 연다.
3. 승인하면 Discord가 http://127.0.0.1:REDIRECT_PORT/callback#access_token=... 으로 돌려보낸다.
   토큰은 주소의 # 뒤에 있어 서버로 오지 않으므로, 돌아온 페이지의 스크립트가 /token 으로 넘겨 준다.
4. 토큰으로 내 프로필(이름·아바타)만 읽고, 토큰은 저장하지 않는다. 프로필은 %LOCALAPPDATA%\\pinglee\\discord.json.

Discord 개발자 포털(https://discord.com/developers/applications)에서 앱을 만들고
OAuth2 > Redirects 에 REDIRECT_URI 를 그대로 등록한 뒤, 그 앱의 Client ID를 CLIENT_ID 에 넣는다.
"""
from __future__ import annotations

import json
import os
import pathlib
import secrets
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

CLIENT_ID = '1581245307658961038'  # Discord 앱 'pingulee overlay' Client ID (공개 값, 비밀 아님)
REDIRECT_PORT = 53134
REDIRECT_URI = f'http://127.0.0.1:{REDIRECT_PORT}/callback'
SCOPES = 'identify'
API = 'https://discord.com/api/v10'

_CALLBACK_PAGE = '''<!doctype html><html><head><meta charset="utf-8"><title>pinglee</title>
<style>body{background:#141416;color:#e6e6ea;font-family:"Segoe UI","Malgun Gothic",sans-serif;display:flex;
align-items:center;justify-content:center;height:100vh;margin:0}div{font-size:18px}</style></head>
<body><div id="m">pinglee</div><script>
const p=new URLSearchParams(location.hash.slice(1));
fetch('/token',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({token:p.get('access_token'),state:p.get('state'),error:new URLSearchParams(location.search).get('error')})})
.then(()=>{document.getElementById('m').textContent='%s'});
</script></body></html>'''


def configured() -> bool:
    return bool(CLIENT_ID)


def profile_path() -> pathlib.Path:
    return pathlib.Path(os.environ.get('LOCALAPPDATA', '.')) / 'pinglee' / 'discord.json'


def _signature(profile: dict) -> str:
    """프로필 내용으로 만든 서명. 이 앱만 아는 키로 만들어, 직접 쓴 가짜 discord.json으로 로그인을 건너뛰지 못하게 한다."""
    import hashlib
    import hmac
    from app_secret import login_key
    core = {k: profile.get(k) for k in ('id', 'username', 'name', 'avatar')}
    message = json.dumps(core, ensure_ascii=False, sort_keys=True).encode('utf-8')
    return hmac.new(login_key(), message, hashlib.sha256).hexdigest()


def load_profile() -> dict | None:
    try:
        data = json.loads(profile_path().read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or not data.get('id'):
        return None
    # 서명이 없거나 맞지 않으면(= 직접 만든 파일이면) 로그인 안 된 것으로 본다.
    import hmac
    signature = data.get('sig')
    if not isinstance(signature, str) or not hmac.compare_digest(signature, _signature(data)):
        return None
    return data


def save_profile(profile: dict) -> None:
    profile = dict(profile)
    profile['sig'] = _signature(profile)
    path = profile_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(profile, ensure_ascii=False), encoding='utf-8')


def sign_out() -> None:
    try:
        profile_path().unlink()
    except OSError:
        pass
    try:
        avatar_path().unlink()
    except OSError:
        pass


def default_avatar(size: int, ratio: float = 2.0):
    """로그인 전 Discord 기본 아바타: 블러플 원 안에 흰 Discord 로고."""
    from PySide6.QtCore import QRectF, Qt
    from PySide6.QtGui import QColor, QImageReader, QPainter, QPixmap
    from PySide6.QtCore import QSize
    from paths import resource_root
    canvas = QPixmap(round(size * ratio), round(size * ratio))
    canvas.fill(Qt.transparent)
    canvas.setDevicePixelRatio(ratio)
    painter = QPainter(canvas)
    painter.setRenderHint(QPainter.Antialiasing)
    painter.setPen(Qt.NoPen)
    painter.setBrush(QColor('#5865f2'))
    painter.drawEllipse(QRectF(0, 0, size, size))
    logo = size * 0.58
    reader = QImageReader(str(resource_root() / 'assets/icons/ui/discord.svg'))
    reader.setScaledSize(QSize(round(logo * ratio), round(logo * ratio)))
    image = reader.read()
    if not image.isNull():
        painter.drawImage(QRectF((size - logo) / 2, (size - logo) / 2 + size * 0.02, logo, logo), image)
    painter.end()
    return canvas


def avatar_path() -> pathlib.Path:
    return profile_path().with_name('discord-avatar.png')


def authorize_url(state: str) -> str:
    query = urllib.parse.urlencode({'client_id': CLIENT_ID, 'response_type': 'token', 'redirect_uri': REDIRECT_URI,
                                    'scope': SCOPES, 'state': state, 'prompt': 'consent'})
    return 'https://discord.com/oauth2/authorize?' + query


def fetch_profile(token: str) -> dict:
    """토큰으로 내 Discord 프로필을 읽고 아바타 그림을 저장한다."""
    import requests
    from network_policy import discord_connection
    with discord_connection():
        response = requests.get(API + '/users/@me', headers={'Authorization': 'Bearer ' + token}, timeout=8)
        response.raise_for_status()
        user = response.json()
        profile = {'id': user.get('id'), 'name': user.get('global_name') or user.get('username'),
                   'username': user.get('username'), 'avatar': None}
        if user.get('avatar'):
            image = requests.get(f"https://cdn.discordapp.com/avatars/{user['id']}/{user['avatar']}.png?size=128", timeout=8)
            if image.ok:
                avatar_path().parent.mkdir(parents=True, exist_ok=True)
                avatar_path().write_bytes(image.content)
                profile['avatar'] = str(avatar_path())
    return profile


class LoginFlow:
    """브라우저 로그인을 한 번 진행한다. 끝나면 on_done(profile 또는 None, 오류 문자열 또는 None)을 부른다 (작업 스레드에서)."""

    def __init__(self, on_done, done_text='Done. You can close this tab.', timeout=180):
        self.on_done = on_done
        self.done_text = done_text
        self.timeout = timeout
        self.state = secrets.token_urlsafe(16)
        self.server = None

    def start(self) -> None:
        flow = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                if self.path.startswith('/callback'):
                    body = (_CALLBACK_PAGE % flow.done_text.replace("'", "\\'")).encode('utf-8')
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    self.wfile.write(body)
                else:
                    self.send_error(404)

            def do_POST(self):
                if self.path != '/token':
                    self.send_error(404)
                    return
                length = int(self.headers.get('Content-Length') or 0)
                try:
                    data = json.loads(self.rfile.read(min(length, 8192)) or b'{}')
                except ValueError:
                    data = {}
                self.send_response(204)
                self.end_headers()
                threading.Thread(target=flow.finish, args=(data,), daemon=True).start()

        class Server(HTTPServer):
            allow_reuse_address = False  # Windows에서 다른 프로그램과 같은 포트를 같이 쓰지 않게

        import time
        for attempt in range(20):
            try:
                self.server = Server(('127.0.0.1', REDIRECT_PORT), Handler)
                break
            except OSError:
                if attempt == 19:
                    raise
                time.sleep(0.1)  # 직전 로그인 서버가 닫히는 중
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.timer = threading.Timer(self.timeout, lambda: self.finish({'error': 'timeout'}))
        self.timer.daemon = True
        self.timer.start()
        from PySide6.QtCore import QUrl
        from PySide6.QtGui import QDesktopServices
        QDesktopServices.openUrl(QUrl(authorize_url(self.state)))

    def finish(self, data: dict) -> None:
        if self.server is None:
            return
        server, self.server = self.server, None
        self.timer.cancel()
        def close():
            server.shutdown()
            server.server_close()

        threading.Thread(target=close, daemon=True).start()
        if data.get('error') or not data.get('token'):
            self.on_done(None, data.get('error') or 'cancelled')
            return
        if data.get('state') != self.state:
            self.on_done(None, 'state mismatch')
            return
        try:
            profile = fetch_profile(data['token'])
            save_profile(profile)
            self.on_done(profile, None)
        except Exception as error:
            self.on_done(None, str(error) or type(error).__name__)
