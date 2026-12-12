"""앱 안에서만 쓰는 서명 키.

로그인한 프로필(discord.json)에 서명을 달아, 직접 손으로 쓴 가짜 파일로 로그인을 건너뛰지 못하게 한다.
완벽한 보안은 아니다(파일을 뜯어보면 키가 보임). 그래서 배포 exe는 pyarmor로 코드를 난독화해 쉽게 읽지 못하게 한다.
이 키 자체는 비밀번호나 토큰이 아니다. 바뀌면 이미 로그인한 사람은 한 번 다시 로그인하면 된다.
"""
from __future__ import annotations

# 이 값이 바뀌면 기존 로그인 서명이 무효가 된다.
_LOGIN_KEY = b'pinglee/pingulee-overlay::login-signature::v1::b7Q2m9Xr4Lp8'


def login_key() -> bytes:
    return _LOGIN_KEY
