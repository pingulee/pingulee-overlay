"""Blitz처럼 전적 창 안에 뜨는 설정 패널. 움직이지 않고, 오른쪽 위 닫기 버튼으로만 닫는다.

왼쪽: 앱 설정 / 오버레이, 오른쪽: 선택한 페이지.
"""
from PySide6.QtCore import Qt, QRectF, QSize, QPropertyAnimation, Property, QEasingCurve, QEvent
from PySide6.QtGui import QPainter, QPainterPath, QFont
from theme import QColor
from PySide6.QtWidgets import (QWidget, QFrame, QLabel, QPushButton, QVBoxLayout, QHBoxLayout, QGridLayout,
                               QScrollArea, QStackedWidget, QComboBox, QAbstractButton)
from i18n import tr
import app_settings

STYLE = '''
  QFrame#settingsPanel {background:#16181d;border:1px solid #2a2d35;border-radius:12px;}
  QFrame#settingsNav {background:#121419;border:0;border-right:1px solid #24272e;border-top-left-radius:12px;border-bottom-left-radius:12px;}
  QWidget#settingsPage, QWidget#settingsHost {background:transparent;}
  QLabel {background:transparent;}
  QLabel#navBrand {color:#ffffff;}
  QPushButton#navItem {background:transparent;border:0;border-radius:8px;color:rgba(255,255,255,0.75);font-size:14px;text-align:left;padding:0 10px;min-height:38px;}
  QPushButton#navItem:hover {background:#1d2027;color:#ffffff;}
  QPushButton#navItem:checked {background:#262a33;color:#ffffff;}
  QLabel#navNote {color:#6f7480;font-size:11px;}
  QLabel#panelTitle {color:#c9ccd4;font-size:15px;font-weight:600;}
  QPushButton#panelClose {background:transparent;border:0;border-radius:6px;}
  QPushButton#panelClose:hover {background:#2a2d35;}
  QFrame#panelDivider {background:#24272e;border:0;max-height:1px;min-height:1px;}
  QFrame#settingsCard {background:#1b1e24;border:1px solid #262930;border-radius:12px;}
  QFrame#rowDivider {background:#262930;border:0;max-height:1px;min-height:1px;}
  QLabel#rowTitle {color:#ececf0;font-size:14px;font-weight:600;}
  QLabel#rowDescription {color:#8d919c;font-size:12px;}
  QComboBox {background:#262a33;color:#ececf0;border:1px solid #31353f;border-radius:8px;padding:6px 10px;font-size:13px;min-width:140px;}
  QComboBox:hover {border-color:#454a56;}
  QComboBox::drop-down {border:0;width:22px;}
  QComboBox QAbstractItemView {background:#1f2229;color:#ececf0;border:1px solid #31353f;selection-background-color:#2f3440;outline:0;}
  QScrollArea {border:0;background:transparent;}
  QScrollBar:vertical {background:transparent;width:7px;margin:0;}
  QScrollBar::handle:vertical {background:#3a3f4a;min-height:35px;border-radius:3px;}
  QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical {height:0;}
  QScrollBar::add-page:vertical,QScrollBar::sub-page:vertical {background:transparent;}
'''


def ui_icon(name, size=20):
    from companion_chrome import fluent_icon
    return fluent_icon(name, size)


class ToggleSwitch(QAbstractButton):
    """둥근 켜기/끄기 스위치. 애니메이션 설정이 켜져 있으면 손잡이가 미끄러진다."""
    def __init__(self, checked=False, parent=None):
        super().__init__(parent)
        self.setCheckable(True)
        self.setChecked(checked)
        self.setCursor(Qt.PointingHandCursor)
        self.setFixedSize(42, 24)
        self._position = 1.0 if checked else 0.0
        self.animation = QPropertyAnimation(self, b'position', self)
        self.animation.setDuration(160)
        self.animation.setEasingCurve(QEasingCurve.OutCubic)
        self.toggled.connect(self.slide)

    def get_position(self):
        return self._position

    def set_position(self, value):
        self._position = value
        self.update()

    position = Property(float, get_position, set_position)

    def slide(self, checked):
        target = 1.0 if checked else 0.0
        self.animation.stop()
        if app_settings.get('animations'):
            self.animation.setStartValue(self._position)
            self.animation.setEndValue(target)
            self.animation.start()
        else:
            self.set_position(target)

    def sizeHint(self):
        return QSize(42, 24)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        off, on = QColor('#3a3e48'), QColor('#22c55e')
        t = self._position
        track = QColor(round(off.red() + (on.red() - off.red()) * t), round(off.green() + (on.green() - off.green()) * t),
                       round(off.blue() + (on.blue() - off.blue()) * t))
        painter.setPen(Qt.NoPen)
        painter.setBrush(track)
        painter.drawRoundedRect(QRectF(0, 0, self.width(), self.height()), self.height() / 2, self.height() / 2)
        knob = self.height() - 6
        x = 3 + (self.width() - knob - 6) * t
        painter.setBrush(QColor('#ffffff'))
        painter.drawEllipse(QRectF(x, 3, knob, knob))
        painter.end()


def setting_row(title, description, control):
    row = QWidget()
    layout = QHBoxLayout(row)
    layout.setContentsMargins(20, 16, 20, 16)
    layout.setSpacing(24)
    text = QVBoxLayout()
    text.setSpacing(4)
    heading = QLabel(title)
    heading.setObjectName('rowTitle')
    text.addWidget(heading)
    if description:
        note = QLabel(description)
        note.setObjectName('rowDescription')
        note.setWordWrap(True)
        text.addWidget(note)
    layout.addLayout(text, 1)
    layout.addWidget(control, 0, Qt.AlignVCenter)
    return row


class SettingsPanel(QWidget):
    """창 내용 위를 어둡게 덮고 가운데에 고정 패널을 띄운다."""
    PAGES = ('app', 'overlay')

    def __init__(self, window, host):
        super().__init__(host)
        self.window = window
        self.host = host
        self.cards = {}
        self.page = 'app'
        self.setObjectName('settingsBackdrop')
        self.setAttribute(Qt.WA_StyledBackground, False)
        self.setFocusPolicy(Qt.StrongFocus)
        self.panel = QFrame(self)
        self.panel.setObjectName('settingsPanel')
        self.panel.setStyleSheet(STYLE)
        holder = QVBoxLayout(self.panel)
        holder.setContentsMargins(0, 0, 0, 0)
        self.content = None
        host.installEventFilter(self)
        self.build()
        self.hide()

    # ---------- 배치 ----------
    def top_offset(self):
        # 위쪽 머리글(로고·가로 메뉴) 아래부터 덮는다.
        header = getattr(getattr(self.window, '_chrome', None), 'header', None)
        return header.height() + 1 if header is not None else 36

    def place(self):
        area = self.host.rect().adjusted(2, 2 + self.top_offset(), -2, -2)
        self.setGeometry(area)
        width = min(1100, max(600, area.width() - 96))
        height = min(900, max(420, area.height() - 44))
        self.panel.setGeometry((area.width() - width) // 2, 12, width, height)

    def eventFilter(self, watched, event):
        if watched is self.host and event.type() == QEvent.Resize and not self.isHidden():
            self.place()
        return False

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        path = QPainterPath()
        rect = QRectF(self.rect())
        radius = 12
        # 위는 각지고(제목 줄 아래), 아래 두 모서리만 창 모서리처럼 둥글게
        path.moveTo(rect.left(), rect.top())
        path.lineTo(rect.right(), rect.top())
        path.lineTo(rect.right(), rect.bottom() - radius)
        path.quadTo(rect.right(), rect.bottom(), rect.right() - radius, rect.bottom())
        path.lineTo(rect.left() + radius, rect.bottom())
        path.quadTo(rect.left(), rect.bottom(), rect.left(), rect.bottom() - radius)
        path.closeSubpath()
        painter.fillPath(path, QColor(0, 0, 0, 150))
        painter.end()

    def mousePressEvent(self, event):
        # 바깥을 눌러도 닫히지 않는다 (닫기 버튼으로만). 아래 창으로 클릭이 새지 않게 먹는다.
        event.accept()

    def keyPressEvent(self, event):
        if event.key() == Qt.Key_Escape:
            self.close_panel()
            return
        super().keyPressEvent(event)

    # ---------- 열고 닫기 ----------
    def open(self, page=None):
        if page in self.PAGES:
            self.show_page(page)
        self.place()
        self.show()
        self.raise_()
        self.setFocus()

    def close_panel(self):
        self.hide()

    # ---------- 내용 ----------
    def build(self):
        # 내용 전체를 한 위젯에 담아 통째로 바꾼다.
        if self.content is not None:
            self.content.hide()
            self.panel.layout().removeWidget(self.content)
            self.content.deleteLater()
        self.cards = {}
        self.content = QWidget()
        self.content.setObjectName('settingsHost')
        self.panel.layout().addWidget(self.content)
        layout = QHBoxLayout(self.content)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        nav = QFrame()
        nav.setObjectName('settingsNav')
        nav.setFixedWidth(240)
        side = QVBoxLayout(nav)
        side.setContentsMargins(14, 18, 14, 16)
        side.setSpacing(4)
        brand = QHBoxLayout()
        brand.setSpacing(10)
        logo = QLabel()
        from overlay_settings_ui import resource_root
        from PySide6.QtGui import QPixmap
        pixmap = QPixmap(str(resource_root() / 'assets/pingulee.png'))
        if pixmap.isNull():
            pixmap = QPixmap(str(resource_root() / 'assets/pingulee.ico'))
        if not pixmap.isNull():
            logo.setPixmap(pixmap.scaled(28, 28, Qt.KeepAspectRatio, Qt.SmoothTransformation))
        brand.addWidget(logo)
        name = QLabel('pingulee')
        name.setObjectName('navBrand')
        font = QFont('Comfortaa')
        font.setPixelSize(16)
        font.setWeight(QFont.Bold)
        name.setFont(font)
        brand.addWidget(name, 1)
        side.addLayout(brand)
        side.addSpacing(18)
        self.nav_buttons = {}
        for key, label, icon in (('app', tr('App Settings'), 'flash_20_filled'), ('overlay', tr('Overlay'), 'layer_20_filled')):
            button = QPushButton('  ' + label)
            button.setObjectName('navItem')
            button.setCheckable(True)
            button.setCursor(Qt.PointingHandCursor)
            symbol = ui_icon(icon, 18)
            if symbol is not None:
                button.setIcon(symbol)
                button.setIconSize(QSize(18, 18))
            button.clicked.connect(lambda checked=False, key=key: self.show_page(key))
            side.addWidget(button)
            self.nav_buttons[key] = button
        side.addStretch(1)
        note = QLabel(tr('Changes are saved automatically'))
        note.setObjectName('navNote')
        note.setWordWrap(True)
        side.addWidget(note)
        layout.addWidget(nav)

        right = QWidget()
        right.setObjectName('settingsPage')
        body = QVBoxLayout(right)
        body.setContentsMargins(0, 0, 0, 0)
        body.setSpacing(0)
        header = QWidget()
        header.setFixedHeight(56)
        top = QHBoxLayout(header)
        top.setContentsMargins(24, 0, 14, 0)
        self.title = QLabel()
        self.title.setObjectName('panelTitle')
        top.addWidget(self.title, 1)
        close = QPushButton()
        close.setObjectName('panelClose')
        close.setFixedSize(34, 34)
        close.setCursor(Qt.PointingHandCursor)
        close.setToolTip(tr('Close'))
        close.setAccessibleName(tr('Close'))
        icon = ui_icon('dismiss_20_regular', 20)
        if icon is not None:
            close.setIcon(icon)
            close.setIconSize(QSize(20, 20))
        else:
            close.setText('×')
        close.clicked.connect(self.close_panel)
        self.close_button = close
        top.addWidget(close)
        body.addWidget(header)
        divider = QFrame()
        divider.setObjectName('panelDivider')
        body.addWidget(divider)
        self.stack = QStackedWidget()
        self.stack.addWidget(self.app_page())
        self.stack.addWidget(self.overlay_page())
        body.addWidget(self.stack, 1)
        layout.addWidget(right, 1)
        self.show_page(self.page)

    def show_page(self, key):
        self.page = key
        self.stack.setCurrentIndex(self.PAGES.index(key))
        for name, button in self.nav_buttons.items():
            button.setChecked(name == key)
        self.title.setText(tr('Settings - App') if key == 'app' else tr('Settings - Overlay'))

    def scroll_page(self, content):
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        content.setObjectName('settingsHost')
        scroll.setWidget(content)
        scroll.viewport().setStyleSheet('background:transparent;')
        return scroll

    def app_page(self):
        host = QWidget()
        outer = QVBoxLayout(host)
        outer.setContentsMargins(24, 20, 24, 24)
        outer.setSpacing(16)
        card = QFrame()
        card.setObjectName('settingsCard')
        rows = QVBoxLayout(card)
        rows.setContentsMargins(0, 4, 0, 4)
        rows.setSpacing(0)
        self.controls = {}

        language = QComboBox()
        for code, label in app_settings.LANGUAGES:
            language.addItem(label, code)
        language.setCurrentIndex(max(0, [c for c, _ in app_settings.LANGUAGES].index(app_settings.get('language'))
                                     if app_settings.get('language') in [c for c, _ in app_settings.LANGUAGES] else 0))
        language.currentIndexChanged.connect(lambda index: self.change_language(language.itemData(index)))
        self.controls['language'] = language

        theme = QComboBox()
        theme.addItem(tr('Dark'), 'dark')
        theme.addItem(tr('Light'), 'light')
        theme.setCurrentIndex(max(0, theme.findData(app_settings.get('theme'))))
        theme.currentIndexChanged.connect(lambda index: self.change_theme(theme.itemData(index)))
        self.controls['theme'] = theme

        entries = [
            (tr('Language'), tr('Choose the language used across pingulee.'), language),
            (tr('Launch pingulee on startup'), tr('Automatically start pingulee when you sign in to Windows.'),
             self.toggle('autostart', app_settings.autostart_registered() if app_settings.launch_command() else app_settings.get('autostart'))),
            (tr('Enable hardware acceleration'),
             tr('Hardware acceleration uses the GPU to make pingulee smoother. Turn it off if you run into problems while playing. Changing this option restarts pingulee immediately.'),
             self.toggle('hardware_acceleration')),
            (tr('Theme'), tr('Choose the app color theme.'), theme),
            (tr('Enable animations'), tr('Allow interface animations and transitions throughout pingulee.'), self.toggle('animations')),
            (tr('Minimize pingulee to tray'), tr('When you press the close button, the app minimizes to the tray instead of quitting.'),
             self.toggle('minimize_to_tray')),
            (tr('Enable performance optimizations'), tr('Use extra performance optimizations for the desktop app.'), self.toggle('performance')),
            (tr('Hide overlay from capture'),
             tr('Keep the in-game overlay out of recording and streaming programs. It stays visible on your screen. Turn it off to record or stream the overlay.'),
             self.toggle('capture_protection')),
        ]
        for index, (title, description, control) in enumerate(entries):
            if index:
                line = QFrame()
                line.setObjectName('rowDivider')
                rows.addWidget(line)
            rows.addWidget(setting_row(title, description, control))
        outer.addWidget(card)
        outer.addStretch(1)
        return self.scroll_page(host)

    def toggle(self, key, value=None):
        switch = ToggleSwitch(app_settings.get(key) if value is None else value)
        switch.setAccessibleName(key)
        switch.toggled.connect(lambda checked, key=key: self.change(key, checked))
        self.controls[key] = switch
        return switch

    def change(self, key, value):
        app_settings.set(key, value)
        if key == 'hardware_acceleration':
            app_settings.restart()
        elif key == 'capture_protection':
            import capture_exclusion
            capture_exclusion.refresh_all()

    def change_language(self, code):
        if not code or code == app_settings.get('language'):
            return
        app_settings.set('language', code)
        # 선택 상자 신호 처리가 끝난 뒤에 다시 만든다 (처리 중에 상자를 지우면 프로그램이 죽을 수 있다).
        from PySide6.QtCore import QTimer
        QTimer.singleShot(0, self.apply_language)

    def change_theme(self, code):
        if not code or code == app_settings.get('theme'):
            return
        from PySide6.QtCore import QTimer
        chrome = getattr(self.window, '_chrome', None)
        QTimer.singleShot(0, lambda: chrome.change_theme(code) if chrome is not None else app_settings.set('theme', code))

    def apply_language(self):
        if hasattr(self.window, 'retranslate'):
            self.window.retranslate()
        page = self.page
        self.build()
        self.show_page(page)
        self.place()

    def overlay_page(self):
        from overlay_settings_ui import CARDS, OverlayCard
        host = QWidget()
        grid = QGridLayout(host)
        grid.setContentsMargins(24, 20, 24, 24)
        grid.setSpacing(18)
        for index, (key, title, description, image) in enumerate(CARDS):
            card = OverlayCard(self, key, title, description, image)
            self.cards[key] = card
            grid.addWidget(card, index // 2, index % 2)
        grid.setColumnStretch(0, 1)
        grid.setColumnStretch(1, 1)
        from overlay_settings_ui import CARD_STYLE
        host.setStyleSheet(CARD_STYLE)
        return self.scroll_page(host)
