"""프로그램 자체 설정(언어, 자동 시작, 하드웨어 가속, 테마, 애니메이션, 트레이로 최소화, 성능 최적화)."""
import os
import sys
from PySide6.QtCore import QSettings

DEFAULTS = {
    'language': 'en',              # en / ko / zh
    'autostart': False,            # Windows 로그인 시 자동 실행
    'hardware_acceleration': True, # 끄면 소프트웨어 그리기로 재시작
    'theme': 'dark',               # dark / light
    'animations': True,            # 사이드바 접기 등 전환 효과
    'minimize_to_tray': True,      # 닫기 버튼 = 트레이로 숨기기 / 끄면 완전 종료
    'performance': False,
    'capture_protection': True,    # 오버레이를 녹화·방송 캡처에서 뺀다          # 전적 창이 안 보일 때 새로고침 멈춤
}
LANGUAGES = (('en', 'English'), ('ko', '한국어'), ('zh', '中文'))
RUN_KEY = r'Software\Microsoft\Windows\CurrentVersion\Run'
RUN_NAME = 'pinglee'


def store():
    # 기본 형식을 따른다(실제 앱은 레지스트리, 시험은 임시 폴더).
    return QSettings(QSettings.defaultFormat(), QSettings.UserScope, 'pingulee', 'pinglee_app')


def get(key):
    default = DEFAULTS[key]
    value = store().value('app/' + key, default)
    if isinstance(default, bool):
        if isinstance(value, str):
            return value.lower() in ('1', 'true', 'yes')
        return bool(value)
    return value if value is not None else default


def set(key, value):
    settings = store()
    settings.setValue('app/' + key, value)
    settings.sync()
    if key == 'autostart':
        apply_autostart(bool(value))


def launch_command():
    """자동 시작·재시작에 쓸 실행 명령. 개발 중(파이썬 실행)에는 None."""
    if not getattr(sys, 'frozen', False):
        return None
    return '"%s"' % sys.executable


def apply_autostart(enabled):
    """HKCU Run 키에 등록하거나 지운다. 트레이로 조용히 시작하도록 --startup을 붙인다."""
    if sys.platform != 'win32':
        return False
    import winreg
    command = launch_command()
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE) as key:
            if enabled and command:
                winreg.SetValueEx(key, RUN_NAME, 0, winreg.REG_SZ, command + ' --startup')
            else:
                try:
                    winreg.DeleteValue(key, RUN_NAME)
                except FileNotFoundError:
                    pass
        return True
    except OSError:
        return False


def autostart_registered():
    if sys.platform != 'win32':
        return False
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            winreg.QueryValueEx(key, RUN_NAME)
            return True
    except OSError:
        return False


def apply_before_app():
    """QApplication을 만들기 전에 적용해야 하는 설정 (하드웨어 가속)."""
    # 설치 위치가 바뀌었을 수 있으니 자동 시작 경로를 지금 exe로 다시 적는다.
    if get('autostart') or autostart_registered():
        try:
            apply_autostart(True)
        except OSError:
            pass
    if not get('hardware_acceleration'):
        from PySide6.QtCore import QCoreApplication, Qt
        os.environ['QT_OPENGL'] = 'software'
        QCoreApplication.setAttribute(Qt.AA_UseSoftwareOpenGL, True)


def restart():
    """프로그램을 다시 켠다. 지금 프로세스가 단일 실행 잠금을 놓을 시간을 두고 새로 실행한다."""
    command = launch_command()
    if command is None:
        return False
    import subprocess
    flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'DETACHED_PROCESS', 0)
    subprocess.Popen('cmd /c ping 127.0.0.1 -n 3 >nul & start "" ' + command, shell=False, creationflags=flags)
    from PySide6.QtWidgets import QApplication
    QApplication.quit()
    return True
