"""작업표시줄 아이콘을 화면 DPI에 맞는 크기로 직접 지정한다.

창이 100% 배율 모니터에 있으면 32px 아이콘이 붙어, 200% 배율 모니터의 작업표시줄에서 작게 보인다.
아이콘 파일에서 가장 높은 배율에 맞는 크기를 골라 WM_SETICON으로 창에 붙인다.
"""
import ctypes
import sys

WM_SETICON=0x0080
ICON_SMALL,ICON_BIG=0,1
IMAGE_ICON=1
LR_LOADFROMFILE=0x10
SM_CXICON,SM_CXSMICON=11,49
_handles=[]


def icon_sizes(dpi):
    user32=ctypes.windll.user32
    try:
        big=user32.GetSystemMetricsForDpi(SM_CXICON,dpi)
        small=user32.GetSystemMetricsForDpi(SM_CXSMICON,dpi)
    except AttributeError:
        big,small=user32.GetSystemMetrics(SM_CXICON),user32.GetSystemMetrics(SM_CXSMICON)
    # Windows 11 작업표시줄은 작은 아이콘을 24px(배율 적용) 칸에 확대 없이 그리므로 그 크기 이상으로 준다.
    return max(big,32),max(small,round(24*dpi/96))


def apply(widget,path):
    if sys.platform!='win32':
        return False
    user32=ctypes.windll.user32
    user32.LoadImageW.restype=ctypes.c_void_p
    user32.LoadImageW.argtypes=[ctypes.c_void_p,ctypes.c_wchar_p,ctypes.c_uint,ctypes.c_int,ctypes.c_int,ctypes.c_uint]
    user32.SendMessageW.argtypes=[ctypes.c_void_p,ctypes.c_uint,ctypes.c_size_t,ctypes.c_void_p]
    hwnd=int(widget.winId())
    # 창이 있는 모니터가 아니라 배율이 가장 높은 모니터 기준으로 고른다.
    # 작업표시줄은 다른(고배율) 모니터에 있을 수 있고, 작은 아이콘은 확대하지 않고 그대로 그린다.
    from PySide6.QtGui import QGuiApplication
    ratios=[screen.devicePixelRatio() for screen in QGuiApplication.screens()] or [1]
    dpi=round(96*max(ratios))
    applied=False
    for kind,size in zip((ICON_BIG,ICON_SMALL),icon_sizes(dpi)):
        handle=user32.LoadImageW(None,str(path),IMAGE_ICON,size,size,LR_LOADFROMFILE)
        if handle:
            _handles.append(handle)
            user32.SendMessageW(ctypes.c_void_p(hwnd),WM_SETICON,kind,ctypes.c_void_p(handle))
            applied=True
    return applied
