"""Restrict this Python application's sockets to the local LoL data API."""
import sys
import threading
from contextlib import contextmanager

LOCAL_HOST = '127.0.0.1'
LOCAL_PORT = 2999
_installed = False
_approved = threading.local()


@contextmanager
def opgg_connection():
    previous=getattr(_approved,'opgg',False)
    _approved.opgg=True
    try:
        yield
    finally:
        _approved.opgg=previous


@contextmanager
def github_connection():
    """트레이의 업데이트 확인: api.github.com:443 만 잠깐 허용한다."""
    previous=getattr(_approved,'github',False)
    _approved.github=True
    try:
        yield
    finally:
        _approved.github=previous


@contextmanager
def discord_connection():
    """Discord 로그인 뒤 프로필 읽기: discord.com, cdn.discordapp.com 443 만 잠깐 허용한다."""
    previous=getattr(_approved,'discord',False)
    _approved.discord=True
    try:
        yield
    finally:
        _approved.discord=previous


@contextmanager
def sgp_connection():
    """Riot 전적 서버(SGP, *.pp.sgp.pvp.net 443): 진행 중 게임의 다른 플레이어 전적. League Akari와 같은 서버."""
    previous=getattr(_approved,'sgp',False)
    _approved.sgp=True
    try:
        yield
    finally:
        _approved.sgp=previous


def _sgp_host(host):
    if isinstance(host,bytes):host=host.decode('ascii','ignore')
    return isinstance(host,str) and host.endswith('.pp.sgp.pvp.net')


DISCORD_HOSTS=('discord.com',b'discord.com','cdn.discordapp.com',b'cdn.discordapp.com')


@contextmanager
def local_client_connection(port):
    port=int(port)
    if not 1024<=port<=65535:
        raise ValueError('클라이언트 포트를 확인할 수 없습니다')
    previous=getattr(_approved,'client_port',None)
    _approved.client_port=port
    try:
        yield
    finally:
        _approved.client_port=previous


def _local_endpoint(host, port):
    return host in (LOCAL_HOST, b'127.0.0.1') and str(port) == str(LOCAL_PORT)


def _audit(event, args):
    if event == 'socket.connect':
        address = args[1]
        if isinstance(address,tuple) and address[0]=='127.0.0.1' and address[1]==getattr(_approved,'client_port',None):
            return
        if (getattr(_approved,'opgg',False) or getattr(_approved,'github',False) or getattr(_approved,'discord',False) or getattr(_approved,'sgp',False)) and isinstance(address,tuple) and str(address[1])=='443':
            return
        if not isinstance(address, tuple) or not _local_endpoint(*address[:2]):
            raise PermissionError('Only the local LoL API (127.0.0.1:2999) is allowed.')
    elif event == 'socket.getaddrinfo':
        if args[0] in ('127.0.0.1',b'127.0.0.1') and str(args[1])==str(getattr(_approved,'client_port',None)):
            return
        if getattr(_approved,'opgg',False) and args[0] in ('op.gg',b'op.gg') and str(args[1])=='443':
            return
        if getattr(_approved,'github',False) and args[0] in ('api.github.com',b'api.github.com') and str(args[1])=='443':
            return
        if getattr(_approved,'discord',False) and args[0] in DISCORD_HOSTS and str(args[1])=='443':
            return
        if getattr(_approved,'sgp',False) and _sgp_host(args[0]) and str(args[1])=='443':
            return
        if not _local_endpoint(args[0], args[1]):
            raise PermissionError('External host resolution is disabled.')
    elif event in ('socket.gethostbyname', 'socket.gethostbyaddr'):
        if args[0] not in (LOCAL_HOST, b'127.0.0.1'):
            raise PermissionError('External host resolution is disabled.')
    elif event in ('socket.sendto', 'socket.sendmsg', 'webbrowser.open'):
        raise PermissionError('Datagrams and browser launches are disabled.')


def install():
    global _installed
    if not _installed:
        sys.addaudithook(_audit)
        _installed = True
