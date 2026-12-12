"""프로그램을 켤 때 뜨는 로그인 창. Discord로 로그인해야 pinglee로 넘어간다 (이미 로그인했으면 건너뜀)."""
from __future__ import annotations

from PySide6.QtCore import QRectF, Qt, QTimer, Signal
from PySide6.QtGui import QPainter, QPainterPath, QPen, QPixmap
from PySide6.QtWidgets import QDialog, QHBoxLayout, QLabel, QPushButton, QVBoxLayout, QWidget

from i18n import tr
from theme import QColor


STYLE = '''
QWidget#loginRoot {background:transparent;}
QLabel {background:transparent;}
QLabel#loginTitle {color:#ececf0;font-family:"Comfortaa";font-size:30px;font-weight:700;}
QLabel#loginVersion {color:rgba(255,255,255,0.45);font-size:12px;}
QLabel#loginText {color:rgba(255,255,255,0.7);font-size:13px;}
QLabel#loginStatus {color:rgba(255,255,255,0.55);font-size:12px;}
QPushButton#discordButton {background:#5865f2;color:#ffffff;border:0;border-radius:8px;font-size:14px;font-weight:700;padding:0 18px;min-height:42px;}
QPushButton#discordButton:hover {background:#4752c4;}
QPushButton#discordButton:disabled {background:#3a3e48;color:rgba(255,255,255,0.5);}
QPushButton#loginClose {background:transparent;border:0;border-radius:6px;}
QPushButton#loginClose:hover {background:#c42b1c;}
'''


class LoginWindow(QDialog):
    """둥근 어두운 창: 펭귄 로고, pingulee, 버전, 안내 문구, Discord로 로그인 버튼."""
    finished_login = Signal(object, object)

    def __init__(self):
        super().__init__()
        from paths import resource_root
        self.setWindowTitle('pinglee')
        self.setWindowFlags(Qt.Window | Qt.FramelessWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground, True)
        self.setFixedSize(420, 480)
        self.setStyleSheet(STYLE)
        self.drag_from = None
        root = QWidget(self)
        root.setObjectName('loginRoot')
        root.setGeometry(0, 0, 420, 480)
        column = QVBoxLayout(root)
        column.setContentsMargins(28, 12, 12, 32)
        column.setSpacing(0)
        top = QHBoxLayout()
        top.addStretch(1)
        close = QPushButton()
        close.setObjectName('loginClose')
        close.setFixedSize(34, 30)
        close.setCursor(Qt.PointingHandCursor)
        close.setAccessibleName(tr('Close'))
        from companion_chrome import window_glyph, HEADER_ICON_SIZE
        from PySide6.QtCore import QSize
        close.setIcon(window_glyph('close'))
        close.setIconSize(QSize(HEADER_ICON_SIZE, HEADER_ICON_SIZE))
        close.clicked.connect(self.reject)
        top.addWidget(close)
        column.addLayout(top)
        column.addSpacing(18)
        inner = QVBoxLayout()
        inner.setContentsMargins(16, 0, 16, 0)
        inner.setSpacing(0)
        logo = QLabel()
        logo.setAlignment(Qt.AlignCenter)
        image = QPixmap(str(resource_root() / 'assets/pingulee.png'))
        if not image.isNull():
            image = image.scaled(220, 220, Qt.KeepAspectRatio, Qt.SmoothTransformation)
            image.setDevicePixelRatio(2)
            logo.setPixmap(image)
        inner.addWidget(logo)
        inner.addSpacing(12)
        title = QLabel('pingulee')
        title.setObjectName('loginTitle')
        title.setAlignment(Qt.AlignCenter)
        inner.addWidget(title)
        try:
            from version import LOCAL_VERSION
            version_text = 'v' + LOCAL_VERSION.split('-')[0]
        except Exception:
            version_text = ''
        version = QLabel(version_text)
        version.setObjectName('loginVersion')
        version.setAlignment(Qt.AlignCenter)
        inner.addSpacing(4)
        inner.addWidget(version)
        inner.addSpacing(30)
        text = QLabel(tr('Sign in with Discord to use pinglee.'))
        text.setObjectName('loginText')
        text.setAlignment(Qt.AlignCenter)
        text.setWordWrap(True)
        inner.addWidget(text)
        inner.addSpacing(16)
        self.button = QPushButton('  ' + tr('Sign in with Discord'))
        self.button.setObjectName('discordButton')
        self.button.setCursor(Qt.PointingHandCursor)
        from companion_chrome import fluent_icon
        logo_icon = fluent_icon('discord', 36)
        if logo_icon is not None:
            self.button.setIcon(logo_icon)
            self.button.setIconSize(QSize(18, 18))
        self.button.clicked.connect(self.sign_in)
        inner.addWidget(self.button)
        inner.addSpacing(10)
        self.status = QLabel('')
        self.status.setObjectName('loginStatus')
        self.status.setAlignment(Qt.AlignCenter)
        self.status.setWordWrap(True)
        inner.addWidget(self.status)
        column.addLayout(inner)
        column.addStretch(1)
        self.finished_login.connect(self.finish)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        path = QPainterPath()
        path.addRoundedRect(QRectF(self.rect()).adjusted(1, 1, -1, -1), 12, 12)
        painter.fillPath(path, QColor('#141416'))
        painter.setPen(QPen(QColor(255, 255, 255, 40), 2))
        painter.drawPath(path)
        painter.end()

    # 창 아무 곳이나 끌어서 옮긴다.
    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.drag_from = event.globalPosition().toPoint() - self.frameGeometry().topLeft()

    def mouseMoveEvent(self, event):
        if self.drag_from is not None and event.buttons() & Qt.LeftButton:
            self.move(event.globalPosition().toPoint() - self.drag_from)

    def mouseReleaseEvent(self, event):
        self.drag_from = None

    def sign_in(self):
        import discord_auth
        self.button.setEnabled(False)
        self.status.setText(tr('Finish signing in in your browser.'))
        try:
            self.flow = discord_auth.LoginFlow(lambda profile, error: self.finished_login.emit(profile, error),
                                               tr('Signed in. You can close this tab and return to pinglee.'))
            self.flow.start()
        except OSError as error:
            self.finish(None, str(error))

    def finish(self, profile, error):
        if profile:
            self.status.setText(tr('Signed in as {name}', name=profile.get('name') or ''))
            QTimer.singleShot(400, self.accept)
            return
        self.button.setEnabled(True)
        self.status.setText(tr('Could not sign in.') + (' (' + str(error) + ')' if error else ''))


def require_login() -> bool:
    """로그인돼 있으면 바로 True. 아니면 로그인 창을 띄워 로그인하면 True, 닫으면 False."""
    import discord_auth
    if discord_auth.load_profile():
        return True
    window = LoginWindow()
    from companion_chrome import load_fonts
    load_fonts()
    return window.exec() == QDialog.Accepted
