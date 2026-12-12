"""Exclude the overlay from Windows capture APIs while keeping it on-screen."""
import ctypes
import logging
import sys
from PySide6.QtCore import QObject, QEvent, QTimer

WDA_EXCLUDEFROMCAPTURE = 0x11
WDA_MONITOR = 0x01
EXCLUDE_BUILD = 19041   # Windows 10 2004 이상, Windows 11 전부


def windows_name(build):
    return 'Windows 11' if build>=22000 else 'Windows 10' if build>=10240 else 'Windows (older)'


def user32():
    api=ctypes.WinDLL('user32',use_last_error=True)
    api.SetWindowDisplayAffinity.argtypes=[ctypes.c_void_p,ctypes.c_uint];api.SetWindowDisplayAffinity.restype=ctypes.c_int
    api.GetWindowDisplayAffinity.argtypes=[ctypes.c_void_p,ctypes.POINTER(ctypes.c_uint)];api.GetWindowDisplayAffinity.restype=ctypes.c_int
    return api


def protect(hwnd,build=None):
    """창을 캡처에서 뺀다. 되는 방법을 차례로 쓰고, 실제로 들어간 값을 돌려준다.

    - Windows 10 2004 이상·Windows 11: WDA_EXCLUDEFROMCAPTURE (캡처에서 아예 안 보임)
    - 그보다 오래된 Windows 10이거나 위 방법이 거부되면: WDA_MONITOR (캡처에 검은 칸으로만 보임)
    """
    build=windows_build() if build is None else build
    api=user32();value=ctypes.c_uint();errors=[]
    for mode in ((WDA_EXCLUDEFROMCAPTURE,WDA_MONITOR) if build>=EXCLUDE_BUILD else (WDA_MONITOR,)):
        ctypes.set_last_error(0)
        if api.SetWindowDisplayAffinity(hwnd,mode) and api.GetWindowDisplayAffinity(hwnd,ctypes.byref(value)) and value.value==mode:
            return mode,errors
        errors.append(ctypes.get_last_error())
    return 0,errors


def unprotect(hwnd):
    """캡처 제외를 풀어 녹화·방송에 보이게 한다."""
    try:user32().SetWindowDisplayAffinity(hwnd,0)
    except Exception:logging.getLogger(__name__).exception('Unable to clear capture exclusion')


def wanted_by_user():
    """설정의 '캡처에서 오버레이 숨기기'. 켜져 있으면 True."""
    try:
        import app_settings
        return bool(app_settings.get('capture_protection'))
    except Exception:
        return True


def windows_build():
    # GetVersionEx/sys.getwindowsversion can report a compatibility version in
    # frozen applications without supportedOS declarations in their manifest.
    class VersionInfo(ctypes.Structure):
        _fields_=[('size',ctypes.c_uint32),('major',ctypes.c_uint32),
                  ('minor',ctypes.c_uint32),('build',ctypes.c_uint32),
                  ('platform',ctypes.c_uint32),('service_pack',ctypes.c_wchar*128)]
    info=VersionInfo();info.size=ctypes.sizeof(info)
    api=ctypes.WinDLL('ntdll').RtlGetVersion
    api.argtypes=[ctypes.POINTER(VersionInfo)];api.restype=ctypes.c_long
    return info.build if api(ctypes.byref(info))==0 else 0


class CaptureExclusion(QObject):
    def __init__(self, widget):
        super().__init__(widget)
        self.widget = widget
        self.enabled = False
        self.error = None
        self.pending = False
        self.last_diagnostic = None
        widget.installEventFilter(self)
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.verify)
        self.timer.start(2000)
        self.apply()

    def apply(self):
        self.pending = False
        if sys.platform != 'win32':
            self.enabled = False;self.mode = 0
            self.error = 'Capture exclusion requires Windows'
            self.write_diagnostic()
            return
        if not wanted_by_user():
            unprotect(int(self.widget.winId()))
            self.enabled = False;self.mode = 0;self.error = 'Turned off in settings'
            self.write_diagnostic()
            return
        build = windows_build()
        self.mode, errors = protect(int(self.widget.winId()), build)
        # enabled: 캡처에서 완전히 빠짐. Windows 10 2004 이전에는 검은 칸(WDA_MONITOR)이 최선이다.
        self.enabled = self.mode == WDA_EXCLUDEFROMCAPTURE
        self.error = None if self.enabled else (errors[-1] if errors else None) if build >= EXCLUDE_BUILD else \
            'Windows 10 version 2004 or newer hides the overlay completely; older builds show a black box'
        self.write_diagnostic(self.mode)
        if not self.mode:
            logging.getLogger(__name__).warning('Overlay capture exclusion failed: %s', errors)

    def write_diagnostic(self, affinity=None):
        """API confirmation is diagnostic evidence, not a recording guarantee."""
        import json, pathlib
        build=windows_build() if sys.platform=='win32' else 0
        values=dict(windows=windows_name(build) if build else None,windows_build=build or None,
                    supported=sys.platform=='win32' and build>=EXCLUDE_BUILD,
                    mode={WDA_EXCLUDEFROMCAPTURE:'hidden',WDA_MONITOR:'black box',0:'none'}.get(affinity or 0,'none'),
                    api_confirmed=self.enabled, affinity=affinity, error=self.error,
                    executable=pathlib.Path(sys.executable).name,
                    note='API confirmation does not verify the capture software output.')
        if values==self.last_diagnostic:
            return
        self.last_diagnostic=values
        if not getattr(sys,'frozen',False):
            return
        import os
        text=json.dumps(values,ensure_ascii=False,indent=2)
        # 다른 PC에서 문제를 볼 수 있게 %LOCALAPPDATA%\pinglee 에도 남긴다 (exe 옆은 쓰기 금지일 수 있음).
        for folder in (pathlib.Path(sys.executable).parent,pathlib.Path(os.environ.get('LOCALAPPDATA','.'))/'pinglee'):
            try:
                folder.mkdir(parents=True,exist_ok=True);(folder/'capture_status.json').write_text(text,encoding='utf-8')
            except OSError:
                logging.getLogger(__name__).warning('Unable to write capture diagnostics to %s',folder)

    def verify(self):
        if sys.platform!='win32':
            return
        affinity=ctypes.c_uint()
        wanted=(WDA_EXCLUDEFROMCAPTURE if windows_build()>=EXCLUDE_BUILD else WDA_MONITOR) if wanted_by_user() else 0
        if not user32().GetWindowDisplayAffinity(int(self.widget.winId()),ctypes.byref(affinity)) or affinity.value!=wanted:
            self.apply()

    def eventFilter(self, watched, event):
        # Qt can recreate HWNDs after window flag changes. Reapply to the new HWND.
        if event.type() in (QEvent.Show, QEvent.WinIdChange) and not self.pending:
            self.pending = True
            QTimer.singleShot(0,self.apply)
        return False


class PopupGuard(QObject):
    """오버레이에서 뜨는 오른쪽 클릭 메뉴·안내 말풍선도 캡처에서 뺀다."""
    def eventFilter(self, watched, event):
        if event.type()==QEvent.Show and sys.platform=='win32' and wanted_by_user():
            from PySide6.QtWidgets import QWidget
            if isinstance(watched,QWidget) and watched.isWindow() and self.belongs(watched):
                try:protect(int(watched.winId()))
                except Exception:logging.getLogger(__name__).exception('Popup capture exclusion failed')
        return False

    @staticmethod
    def belongs(window):
        from PySide6.QtCore import Qt
        if window.windowType()==Qt.ToolTip:
            return True
        parent=window.parentWidget()
        while parent is not None:
            if hasattr(parent,'_capture_exclusion'):return True
            parent=parent.parentWidget()
        return False


def install_popup_guard():
    from PySide6.QtWidgets import QApplication
    app=QApplication.instance()
    if app is not None and not hasattr(app,'_capture_popup_guard'):
        app._capture_popup_guard=PopupGuard(app);app.installEventFilter(app._capture_popup_guard)


def refresh_all():
    """설정을 바꾸면 열려 있는 오버레이 창 모두에 바로 적용한다."""
    from PySide6.QtWidgets import QApplication
    for widget in QApplication.allWidgets():
        guard=getattr(widget,'_capture_exclusion',None)
        if isinstance(guard,CaptureExclusion):guard.apply()


def install(widget):
    import os
    # 위치 확인용: PINGLEE_SHOW_IN_CAPTURE=1 이면 캡처 제외를 하지 않아 스크린샷에 오버레이가 보인다.
    if os.environ.get('PINGLEE_SHOW_IN_CAPTURE')=='1':
        return None
    install_popup_guard()
    if not hasattr(widget,'_capture_exclusion'):
        widget._capture_exclusion = CaptureExclusion(widget)
    return widget._capture_exclusion
