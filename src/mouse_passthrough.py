"""평소에는 게임에 마우스를 전달하고, 멈춰 있는 스펠·궁 아이콘 위나 Alt를 누를 때만 클릭을 받는다."""
import ctypes
from ctypes import wintypes
from PySide6.QtCore import QObject,QTimer,QAbstractNativeEventFilter

WM_SETCURSOR=0x0020


class CURSORINFO(ctypes.Structure):
    _fields_=[('cbSize',wintypes.DWORD),('flags',wintypes.DWORD),('hCursor',ctypes.c_void_p),('ptScreenPos',wintypes.POINT)]


class KeepGameCursor(QAbstractNativeEventFilter):
    """아이콘 위에서 클릭을 받을 때도 Windows 기본 화살표 대신 게임 커서를 그대로 보여준다."""
    def __init__(self,owner):
        super().__init__();self.owner=owner

    def nativeEventFilter(self,event_type,message):
        if event_type!=b'windows_generic_MSG' or not self.owner.game_cursor:return False,0
        msg=wintypes.MSG.from_address(int(message))
        if msg.message!=WM_SETCURSOR or int(msg.hWnd or 0)!=self.owner.hwnd:return False,0
        self.owner.api.SetCursor(self.owner.game_cursor)
        return True,1


class MousePassthrough(QObject):
    def __init__(self,widget):
        super().__init__(widget)
        self.widget=widget
        self.previous=None
        self.api=ctypes.WinDLL('user32',use_last_error=True)
        self.api.GetWindowLongPtrW.argtypes=[ctypes.c_void_p,ctypes.c_int]
        self.api.GetWindowLongPtrW.restype=ctypes.c_ssize_t
        self.api.SetWindowLongPtrW.argtypes=[ctypes.c_void_p,ctypes.c_int,ctypes.c_ssize_t]
        self.api.SetWindowLongPtrW.restype=ctypes.c_ssize_t
        self.api.GetAsyncKeyState.argtypes=[ctypes.c_int]
        self.api.GetAsyncKeyState.restype=ctypes.c_short
        self.api.GetCursorInfo.argtypes=[ctypes.POINTER(CURSORINFO)]
        self.api.SetCursor.argtypes=[ctypes.c_void_p];self.api.SetCursor.restype=ctypes.c_void_p
        self.game_cursor=None;self.hwnd=None
        self.timer=QTimer(self)
        self.timer.timeout.connect(self.poll)
        self.timer.start(50)
        self.poll()

    def poll(self):
        editing=bool(getattr(getattr(self.widget,'_layout_editor',None),'editing',False))
        interactive=editing or bool(self.api.GetAsyncKeyState(0x12)&0x8000) or self.over_icon()
        hwnd=int(self.widget.winId());self.hwnd=hwnd
        current=(hwnd,interactive)
        if current==self.previous:
            return
        style=self.api.GetWindowLongPtrW(hwnd,-20)
        style=(style&~0x20) if interactive else (style|0x20)
        self.api.SetWindowLongPtrW(hwnd,-20,style|0x08000000)
        self.previous=current

    def remember_cursor(self):
        # 오버레이가 클릭을 통과시키는 동안 보이는 커서는 게임이 정한 커서다.
        info=CURSORINFO();info.cbSize=ctypes.sizeof(CURSORINFO)
        if self.api.GetCursorInfo(ctypes.byref(info)) and info.flags&1 and info.hCursor:
            self.game_cursor=info.hCursor

    def over_icon(self):
        if not self.widget.isVisible():return False
        from PySide6.QtGui import QCursor
        point=self.widget.mapFromGlobal(QCursor.pos())
        return any(rect.contains(point) for _,_,rect in getattr(self.widget,'_click_rects',[]))
