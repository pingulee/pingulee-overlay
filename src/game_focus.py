"""오버레이는 롤 게임이 실행 중이고 최소화되지 않았을 때만 보이게 한다.
(Alt+Tab으로 다른 창을 봐도 게임이 떠 있으면 그대로 보인다.)

Qt가 알고 있는 표시 상태는 건드리지 않고 Windows 창만 숨긴다. 그래서 다른 코드가
show()/hide()로 정한 상태가 그대로 유지되고, 게임으로 돌아오면 원래 보이던 창만 다시 보인다.
"""
import ctypes
from PySide6.QtCore import QObject,QTimer

SW_HIDE=0
SW_SHOWNOACTIVATE=4
GAME_TITLE='League of Legends (TM) Client'


class GameFocusGate(QObject):
    def __init__(self,overlay,interval=80):
        super().__init__(overlay.widget)
        self.overlay=overlay
        self.hidden=set()
        self.game=None;self.game_rect=None;self.connected=False
        self.api=ctypes.WinDLL('user32',use_last_error=True)
        self.api.FindWindowW.restype=ctypes.c_void_p
        self.api.FindWindowW.argtypes=[ctypes.c_wchar_p,ctypes.c_wchar_p]
        self.api.GetForegroundWindow.restype=ctypes.c_void_p
        self.api.ShowWindow.argtypes=[ctypes.c_void_p,ctypes.c_int]
        self.api.IsIconic.argtypes=[ctypes.c_void_p]
        self.timer=QTimer(self);self.timer.timeout.connect(self.poll);self.timer.start(interval)

    def windows(self):
        found=[self.overlay.widget]
        controller=getattr(self.overlay,'feature_controller',None)
        for name in ('window',):
            window=getattr(controller,name,None)
            if window is not None:found.append(window)
        return found

    def game_in_front(self):
        game=self.api.FindWindowW(None,GAME_TITLE)
        return bool(game) and not self.api.IsIconic(game)

    def watch_game(self):
        """게임 창이 새로 생기거나 크기·위치가 바뀌거나 실제 게임이 시작되면 오버레이를 새로 띄운다.

        pinglee가 게임보다 먼저 켜져 있으면, 게임이 전체 화면으로 바뀌는 순간 오버레이 창이
        보임 상태인데도 화면에 그려지지 않는 일이 있었다. 게임 중에 다시 켜면 보였으므로
        같은 효과를 내도록 창을 다시 띄운다.
        """
        import ctypes.wintypes as wintypes
        game=self.api.FindWindowW(None,GAME_TITLE)
        rect=None
        if game:
            box=wintypes.RECT()
            if self.api.GetWindowRect(ctypes.c_void_p(game),ctypes.byref(box)):rect=(box.left,box.top,box.right,box.bottom)
        connected=bool(self.overlay.widget.snapshot.get('connected')) if isinstance(getattr(self.overlay.widget,'snapshot',None),dict) else False
        changed=bool(game) and (game!=self.game or rect!=self.game_rect or (connected and not self.connected))
        self.game,self.game_rect,self.connected=game,rect,connected
        if changed:
            for delay in (300,2000,6000):QTimer.singleShot(delay,self.refresh)

    def refresh(self):
        if not self.game_in_front():return
        for window in self.windows():
            try:
                if not window.isVisible():continue
                window.hide();window.show();window.raise_();window.update()
            except RuntimeError:
                continue
        self.hidden.clear()

    def poll(self):
        self.watch_game()
        editor=getattr(self.overlay.widget,'_layout_editor',None)
        visible=self.game_in_front() or bool(getattr(editor,'editing',False))
        self.overlay.widget._game_hidden=not visible
        for window in self.windows():
            try:
                if not window.isVisible():
                    self.hidden.discard(id(window));continue
                hwnd=int(window.winId())
            except RuntimeError:
                continue
            if not visible and id(window) not in self.hidden:
                self.api.ShowWindow(hwnd,SW_HIDE);self.hidden.add(id(window))
            elif visible and id(window) in self.hidden:
                self.api.ShowWindow(hwnd,SW_SHOWNOACTIVATE);self.hidden.discard(id(window))
                window.update()


def install(overlay):
    import sys
    from PySide6.QtWidgets import QApplication
    if sys.platform!='win32' or QApplication.instance().platformName()=='offscreen':return None
    overlay.game_focus=GameFocusGate(overlay)
    return overlay.game_focus
