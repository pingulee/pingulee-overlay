"""Automatic physical-resolution selection with legacy display profiles."""
import pathlib
import sys

layout_scale = 1.0
_auto_profile = None


def automatic():
    return pathlib.Path(sys.executable).stem.lower() in ('pinglee', 'pingulee')


def profile_for_resolution(width, height):
    return '4k' if max(width,height)>=3000 and min(width,height)>=1800 else 'hd'


def physical_resolution():
    from chat_ocr import game_rect
    rect=game_rect()
    if rect:
        return rect[2],rect[3]
    if sys.platform=='win32':
        import ctypes
        api=ctypes.windll.user32
        width,height=api.GetSystemMetrics(0),api.GetSystemMetrics(1)
        if width>0 and height>0:
            return width,height
    return 3840,2160


def refresh_profile():
    global _auto_profile
    if automatic():
        _auto_profile=profile_for_resolution(*physical_resolution())


def active_profile():
    if automatic():
        if _auto_profile is None:
            refresh_profile()
        return _auto_profile
    stem=pathlib.Path(sys.executable).stem.lower()
    return 'hd' if stem in ('pingulee_hd','pingulee_hd_cn','pingulee_win10_hd','pingulee_win11_hd') else '4k'


def settings_profile():
    return 'pinglee_'+active_profile() if automatic() else pathlib.Path(sys.executable).stem.lower()


_reference_cache=(0.,None)


def reference_rect():
    """게임 화면(없으면 주 모니터)의 논리 좌표 영역 (x, y, w, h)."""
    import time
    global _reference_cache
    now=time.monotonic()
    rect=None
    try:
        from PySide6.QtGui import QGuiApplication
        screen=QGuiApplication.primaryScreen()
        if screen is not None:
            from chat_ocr import game_rect
            game=game_rect() if sys.platform=='win32' else None
            ratio=screen.devicePixelRatio() or 1.
            if game:rect=(game[0]/ratio,game[1]/ratio,game[2]/ratio,game[3]/ratio)
            else:
                g=screen.geometry();rect=(g.x(),g.y(),g.width(),g.height())
    except Exception:
        rect=None
    rect=rect or (0,0,1920,1080)
    _reference_cache=(now,rect)
    return rect


def screen_factor():
    """4K·HD 상관없이 화면 높이에 비례한 크기 (논리 1080 기준 1배)."""
    return max(.5,min(3.,reference_rect()[3]/1080))


def ui_scale():
    # 자동 선택판(pinglee.exe)은 화면 높이에 비례, 예전 고정판 이름은 기존 크기를 유지한다.
    if automatic():
        return layout_scale * screen_factor()
    return layout_scale * (.75 if active_profile()=='hd' else 1.)
