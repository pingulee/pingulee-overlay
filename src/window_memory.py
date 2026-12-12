"""창을 닫거나 숨길 때 위치·크기(최대화 여부 포함)를 기억하고, 다음에 열 때 그대로 되살린다."""
from PySide6.QtCore import QObject, QEvent, QSettings, QTimer, QByteArray, QRect
from PySide6.QtGui import QGuiApplication


def store():
    return QSettings(QSettings.defaultFormat(), QSettings.UserScope, 'pingulee', 'pinglee_windows')


def visible_on_screens(rect):
    """저장된 자리가 지금 연결된 모니터에 충분히 걸쳐 있는지 (모니터를 뺀 경우 대비)."""
    for screen in QGuiApplication.screens():
        common = screen.availableGeometry().intersected(rect)
        if common.width() >= 120 and common.height() >= 80:
            return True
    return False


class WindowMemory(QObject):
    def __init__(self, window, key):
        super().__init__(window)
        self.window = window
        self.key = key
        self.restoring = False
        self.timer = QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.setInterval(400)
        self.timer.timeout.connect(self.save)
        self.restore()
        window.installEventFilter(self)
        from PySide6.QtWidgets import QApplication
        app = QApplication.instance()
        if app is not None:
            app.aboutToQuit.connect(self.save)

    def restore(self):
        data = store().value(self.key + '/geometry')
        if not isinstance(data, (QByteArray, bytes)) or not data:
            return False
        self.restoring = True
        try:
            if not self.window.restoreGeometry(QByteArray(data)):
                return False
            normal = store().value(self.key + '/normal')
            if isinstance(normal, QRect) and not visible_on_screens(normal):
                # 저장한 모니터가 없어졌으면 기본 자리로 되돌린다.
                screen = QGuiApplication.primaryScreen().availableGeometry()
                size = self.window.size()
                self.window.setGeometry(screen.x() + (screen.width() - size.width()) // 2,
                                        screen.y() + (screen.height() - size.height()) // 2,
                                        size.width(), size.height())
            return True
        finally:
            self.restoring = False

    def save(self):
        try:
            window = self.window
            settings = store()
            settings.setValue(self.key + '/geometry', window.saveGeometry())
            settings.setValue(self.key + '/normal', window.normalGeometry())
            settings.sync()
        except RuntimeError:
            pass

    def eventFilter(self, watched, event):
        kind = event.type()
        if kind in (QEvent.Hide, QEvent.Close):
            self.timer.stop()
            self.save()
        elif kind in (QEvent.Move, QEvent.Resize, QEvent.WindowStateChange) and not self.restoring and watched.isVisible():
            self.timer.start()
        return False


def remember(window, key):
    if not hasattr(window, '_window_memory'):
        window._window_memory = WindowMemory(window, key)
    return window._window_memory
