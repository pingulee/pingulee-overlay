"""Blitz처럼 전적 창 안에 뜨는 설정 패널. 움직이지 않고, 오른쪽 위 닫기 버튼으로만 닫는다.

왼쪽: 앱 설정 / 오버레이, 오른쪽: 선택한 페이지.
"""
from PySide6.QtCore import Qt, QRectF, QSize, QPoint, Signal, QPropertyAnimation, Property, QEasingCurve, QEvent
from PySide6.QtGui import QPainter, QPainterPath, QIcon
from theme import QColor
from PySide6.QtWidgets import (QWidget, QFrame, QLabel, QPushButton, QVBoxLayout, QHBoxLayout, QGridLayout,
                               QScrollArea, QStackedWidget, QAbstractButton)
from i18n import tr
import app_settings

STYLE = '''
  QFrame#settingsPanel {background:transparent;border:0;}
  QFrame#settingsNav {background:transparent;border:0;border-right:1px solid #24272e;}
  QWidget#settingsPage, QWidget#settingsHost, QWidget#settingsViewport {background:transparent;}
  QLabel {background:transparent;}
  QLabel#navBrand {color:#ffffff;}
  QPushButton#accountCard {background:#1a1d23;border:0;border-radius:10px;text-align:left;padding:0;min-height:58px;}
  QPushButton#accountCard:hover {background:#20232b;}
  QPushButton#accountCard:checked {background:#262a33;}
  QLabel#accountCardName {color:#ffffff;font-size:15px;font-weight:700;background:transparent;}
  QLabel#accountCardSub {color:rgba(255,255,255,0.55);font-size:12px;background:transparent;}
  QFrame#accountBanner {background:transparent;border:0;min-height:46px;max-height:46px;}
  QLabel#accountName {color:#ffffff;font-size:20px;font-weight:700;}
  QLabel#accountHandle {color:rgba(255,255,255,0.55);font-size:13px;}
  QPushButton#discordButton {background:#5865f2;color:#ffffff;border:0;border-radius:8px;font-size:14px;font-weight:700;padding:0 18px;min-height:40px;}
  QPushButton#discordButton:hover {background:#4752c4;}
  QPushButton#discordButton:disabled {background:#3a3e48;color:rgba(255,255,255,0.5);}
  QPushButton#signOutButton {background:#f0143c;color:#ffffff;border:0;border-radius:8px;font-size:13px;font-weight:700;padding:0 16px;min-height:34px;}
  QPushButton#signOutButton:hover {background:#d0102f;}
  QPushButton#navItem {background:transparent;border:0;border-radius:8px;color:rgba(255,255,255,0.75);font-size:14px;text-align:left;padding:0 10px;min-height:38px;}
  QPushButton#navItem:hover {background:#1d2027;color:#ffffff;}
  QPushButton#navItem:checked {background:#262a33;color:#ffffff;}
  QLabel#navNote {color:#6f7480;font-size:11px;}
  QLabel#panelTitle {color:#c9ccd4;font-size:15px;font-weight:500;}
  QPushButton#panelClose {background:transparent;border:0;border-radius:6px;}
  QPushButton#panelClose:hover {background:#2a2d35;}
  QFrame#panelDivider {background:#24272e;border:0;max-height:1px;min-height:1px;}
  QFrame#settingsCard {background:transparent;border:0;}
  QFrame#rowDivider {background:#262930;border:0;max-height:1px;min-height:1px;}
  QLabel#rowTitle {color:#ececf0;font-size:14px;font-weight:500;}
  QLabel#rowDescription {color:#8d919c;font-size:12px;}
  QPushButton#dropdown {background:#262a33;color:#ececf0;border:1px solid #31353f;border-radius:8px;padding:6px 10px;font-size:13px;min-width:120px;text-align:left;}
  QPushButton#dropdown:hover {border-color:#454a56;}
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


class DropdownPopup(QFrame):
    """Blitz 같은 선택 목록: 둥근 어두운 상자, 고른 항목은 밝은 바탕과 오른쪽 체크 표시."""
    def __init__(self, dropdown):
        super().__init__(None, Qt.Popup | Qt.FramelessWindowHint | Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground, True)
        self.setAttribute(Qt.WA_DeleteOnClose, True)
        box = QFrame(self)
        box.setObjectName('dropdownBox')
        from round_paint import round_widget
        round_widget(box, '#1b1d22', '#2c2f37', 10)
        box.setStyleSheet('''
          QFrame#dropdownBox {background:transparent;border:0;}
          QPushButton {background:transparent;border:0;border-radius:7px;color:#e6e6ea;font-size:13px;text-align:left;padding:0 12px;min-height:34px;}
          QPushButton:hover {background:#24272e;}
          QPushButton[selected="true"] {background:#33363e;color:#ffffff;}
        ''')
        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.addWidget(box)
        rows = QVBoxLayout(box)
        rows.setContentsMargins(6, 6, 6, 6)
        rows.setSpacing(2)
        check = ui_icon('checkmark_16_regular', 32)
        for index, (label, _data) in enumerate(dropdown.items):
            row = QPushButton()
            row.setCursor(Qt.PointingHandCursor)
            row.setProperty('selected', index == dropdown.index)
            line = QHBoxLayout(row)
            line.setContentsMargins(12, 0, 10, 0)
            text = QLabel(label)
            # Qt 스타일시트는 color:inherit를 지원하지 않아 검정으로 떨어진다. 색을 직접 지정한다.
            text.setStyleSheet('background:transparent;color:%s;font-size:13px;' % ('#ffffff' if index == dropdown.index else '#e6e6ea'))
            text.setAttribute(Qt.WA_TransparentForMouseEvents, True)
            line.addWidget(text, 1)
            if index == dropdown.index and check is not None:
                mark = QLabel()
                mark.setPixmap(check.pixmap(QSize(16, 16)))
                mark.setStyleSheet('background:transparent;')
                mark.setAttribute(Qt.WA_TransparentForMouseEvents, True)
                line.addWidget(mark)
            row.clicked.connect(lambda checked=False, index=index: (self.close(), dropdown.choose(index)))
            rows.addWidget(row)
        self.adjustSize()
        self.resize(max(dropdown.width(), 140), self.height())


class Dropdown(QPushButton):
    """클릭으로만 여는 선택 상자 (마우스 휠로는 바뀌지 않음). changed(data) 신호를 낸다."""
    changed = Signal(object)

    def __init__(self, items, current=None, parent=None):
        super().__init__(parent)
        self.setObjectName('dropdown')
        self.setCursor(Qt.PointingHandCursor)
        self.items = list(items)
        datas = [data for _label, data in self.items]
        self.index = datas.index(current) if current in datas else 0
        self.setLayoutDirection(Qt.RightToLeft)  # 화살표 아이콘을 오른쪽에
        arrow = ui_icon('chevron_down_16_regular', 32)
        if arrow is not None:
            self.setIcon(arrow)
            self.setIconSize(QSize(12, 12))
        self.clicked.connect(self.open_popup)
        self.refresh()

    def refresh(self):
        self.setText(self.items[self.index][0] if self.items else '')

    def data(self):
        return self.items[self.index][1] if self.items else None

    def choose(self, index):
        if index == self.index:
            return
        self.index = index
        self.refresh()
        self.changed.emit(self.data())

    def open_popup(self):
        popup = DropdownPopup(self)
        # Akari처럼 버튼 바로 아래에, 버튼과 같은 왼쪽 끝에 붙여 연다.
        top_left = self.mapToGlobal(QPoint(0, self.height() + 4))
        popup.move(top_left.x(), top_left.y())
        screen = self.screen().availableGeometry() if self.screen() else None
        if screen is not None and popup.geometry().bottom() > screen.bottom():
            # 아래에 자리가 없으면 위로 연다.
            above = self.mapToGlobal(QPoint(0, -4))
            popup.move(above.x(), above.y() - popup.height())
        self._set_open(True)
        popup.destroyed.connect(lambda: self._set_open(False))
        popup.show()
        self.popup = popup

    def _set_open(self, opened):
        # 열려 있으면 화살표를 위로 뒤집는다.
        arrow = ui_icon('chevron_down_16_regular', 32)
        if arrow is None:
            return
        pixmap = arrow.pixmap(QSize(12, 12))
        if opened:
            from PySide6.QtGui import QTransform
            pixmap = pixmap.transformed(QTransform().scale(1, -1), Qt.SmoothTransformation)
        self.setIcon(QIcon(pixmap))

    def wheelEvent(self, event):
        event.ignore()  # 휠은 스크롤에 넘긴다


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


class CardGrid(QWidget):
    """Blitz처럼 너비에 따라 한 줄에 1~3장씩 카드를 놓는다."""
    CARD_MIN = 330   # 카드 한 장의 최소 너비
    SPACING = 18
    MARGINS = (24, 20, 24, 24)

    def __init__(self, cards):
        super().__init__()
        self.cards = cards
        self.columns = 0
        self.grid = QGridLayout(self)
        self.grid.setContentsMargins(*self.MARGINS)
        self.grid.setSpacing(self.SPACING)
        self.arrange(2)

    def columns_for(self, width):
        usable = width - self.MARGINS[0] - self.MARGINS[2]
        return max(1, min(3, (usable + self.SPACING) // (self.CARD_MIN + self.SPACING)))

    def arrange(self, columns):
        if columns == self.columns:
            return
        self.columns = columns
        for card in self.cards:
            self.grid.removeWidget(card)
        for index, card in enumerate(self.cards):
            self.grid.addWidget(card, index // columns, index % columns)
        for column in range(3):
            self.grid.setColumnStretch(column, 1 if column < columns else 0)

    def resizeEvent(self, event):
        self.arrange(self.columns_for(event.size().width()))
        super().resizeEvent(event)


class SettingsPanel(QWidget):
    """창 내용 위를 어둡게 덮고 가운데에 고정 패널을 띄운다."""
    PAGES = ('account', 'app', 'client', 'overlay')

    def __init__(self, window, host):
        super().__init__(host)
        self.window = window
        self.host = host
        self.cards = {}
        self.page = 'account'  # 처음 화면은 계정
        self.setObjectName('settingsBackdrop')
        self.setAttribute(Qt.WA_StyledBackground, False)
        self.setFocusPolicy(Qt.StrongFocus)
        self.panel = QFrame(self)
        self.panel.setObjectName('settingsPanel')
        from round_paint import round_widget
        round_widget(self.panel, '#16181d', '#2a2d35', 12, strip=(240, '#121419'), mask=True)
        self.panel.setStyleSheet(STYLE)
        holder = QVBoxLayout(self.panel)
        holder.setContentsMargins(0, 0, 0, 0)
        self.content = None
        host.installEventFilter(self)
        self.build()
        self.hide()

    # ---------- 배치 ----------
    def place(self):
        # Blitz처럼 위쪽 메뉴까지 창 전체를 어둡게 덮어 뒤를 누를 수 없게 하고, 패널은 가운데에 띄운다.
        area = self.host.rect().adjusted(2, 2, -2, -2)
        self.setGeometry(area)
        width = min(1640, max(600, area.width() - 128))  # 큰 창에서는 카드가 한 줄에 3장까지
        height = min(900, max(420, area.height() - 80))
        self.panel.setGeometry((area.width() - width) // 2, (area.height() - height) // 2, width, height)

    def eventFilter(self, watched, event):
        if watched is self.host and event.type() == QEvent.Resize and not self.isHidden():
            self.place()
        return False

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        path = QPainterPath()
        rect = QRectF(self.rect())
        # 창 전체를 덮으므로 네 모서리 모두 창 모서리처럼 둥글게
        path.addRoundedRect(rect, 12, 12)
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
        # 설정 버튼으로 열면 항상 계정 화면부터
        self.show_page(page if page in self.PAGES else 'account')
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
        self.nav_buttons = {'account': self.account_card()}
        side.addWidget(self.nav_buttons['account'])
        side.addSpacing(12)
        for key, label, icon in (('app', tr('App Settings'), 'penguin'), ('client', tr('Client Settings'), 'plug_disconnected_20_filled'), ('overlay', tr('Overlay'), 'layer_20_filled')):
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
        self.stack.addWidget(self.account_page())
        self.stack.addWidget(self.app_page())
        self.stack.addWidget(self.client_page())
        self.stack.addWidget(self.overlay_page())
        body.addWidget(self.stack, 1)
        layout.addWidget(right, 1)
        self.show_page(self.page)

    def show_page(self, key):
        self.page = key
        self.stack.setCurrentIndex(self.PAGES.index(key))
        for name, button in self.nav_buttons.items():
            button.setChecked(name == key)
        self.title.setText({'account': tr('Account'), 'app': tr('App Settings'), 'client': tr('Client Settings')}.get(key, tr('Overlay')))

    def scroll_page(self, content):
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        content.setObjectName('settingsHost')
        scroll.setWidget(content)
        scroll.viewport().setObjectName('settingsViewport')
        return scroll

    def app_page(self):
        host = QWidget()
        outer = QVBoxLayout(host)
        outer.setContentsMargins(24, 20, 24, 24)
        outer.setSpacing(16)
        card = QFrame()
        card.setObjectName('settingsCard')
        from round_paint import round_widget
        round_widget(card, '#1b1e24', None, 12)  # Blitz처럼 바깥 테두리 없이 행 구분선만
        rows = QVBoxLayout(card)
        rows.setContentsMargins(0, 4, 0, 4)
        rows.setSpacing(0)
        self.controls = {}

        language = Dropdown([(label, code) for code, label in app_settings.LANGUAGES], app_settings.get('language'))
        language.changed.connect(self.change_language)
        self.controls['language'] = language

        theme = Dropdown([(tr('Dark'), 'dark'), (tr('Light'), 'light')], app_settings.get('theme'))
        theme.changed.connect(self.change_theme)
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

    # ---------- 계정 (Discord 로그인) ----------
    def account_avatar(self, size):
        """Discord 아바타를 둥글게. 로그인 전이면 펭귄 로고."""
        from PySide6.QtGui import QPixmap
        import discord_auth
        profile = discord_auth.load_profile()
        if not (profile and profile.get('avatar')):
            return discord_auth.default_avatar(size)
        path = profile['avatar']
        source = QPixmap(path)
        ratio = 2.0
        canvas = QPixmap(round(size * ratio), round(size * ratio))
        canvas.fill(Qt.transparent)
        canvas.setDevicePixelRatio(ratio)
        painter = QPainter(canvas)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        clip = QPainterPath()
        clip.addEllipse(QRectF(0, 0, size, size))
        painter.fillPath(clip, QColor('#2a2d35'))
        painter.setClipPath(clip)
        if not source.isNull():
            inset = 0 if profile and profile.get('avatar') else size * 0.12
            painter.drawPixmap(QRectF(inset, inset, size - 2 * inset, size - 2 * inset), source, QRectF(source.rect()))
        painter.end()
        return canvas

    def account_card(self):
        """사이드바 맨 위 카드: 아바타 + 이름 + 상세 보기 (누르면 계정 화면)."""
        import discord_auth
        profile = discord_auth.load_profile()
        card = QPushButton()
        card.setObjectName('accountCard')
        card.setCheckable(True)
        card.setCursor(Qt.PointingHandCursor)
        line = QHBoxLayout(card)
        line.setContentsMargins(10, 8, 10, 8)
        line.setSpacing(10)
        avatar = QLabel()
        avatar.setPixmap(self.account_avatar(40))
        avatar.setAttribute(Qt.WA_TransparentForMouseEvents, True)
        line.addWidget(avatar)
        text = QVBoxLayout()
        text.setSpacing(0)
        name = QLabel(profile['name'] if profile else tr('Sign in'))
        name.setObjectName('accountCardName')
        sub = QLabel(tr('View details') if profile else 'Discord')
        sub.setObjectName('accountCardSub')
        for label in (name, sub):
            label.setAttribute(Qt.WA_TransparentForMouseEvents, True)
            text.addWidget(label)
        line.addLayout(text, 1)
        card.clicked.connect(lambda: self.show_page('account'))
        return card

    def account_page(self):
        import discord_auth
        profile = discord_auth.load_profile()
        host = QWidget()
        outer = QVBoxLayout(host)
        outer.setContentsMargins(24, 20, 24, 24)
        outer.setSpacing(16)
        card = QFrame()
        card.setObjectName('settingsCard')
        from round_paint import round_widget
        round_widget(card, '#1b1e24', '#262930', 12)
        rows = QVBoxLayout(card)
        rows.setContentsMargins(0, 0, 0, 20)
        rows.setSpacing(0)
        banner = QFrame()
        banner.setObjectName('accountBanner')
        from round_paint import round_widget
        round_widget(banner, '#2a2d35', None, 11, top_only=True)
        rows.addWidget(banner)
        rows.addSpacing(16)
        head = QHBoxLayout()
        head.setContentsMargins(24, 0, 24, 0)
        head.setSpacing(16)
        avatar = QLabel()
        avatar.setPixmap(self.account_avatar(72))
        avatar.setStyleSheet('background:transparent;')
        head.addWidget(avatar)
        names = QVBoxLayout()
        names.setSpacing(2)
        title = QLabel(profile['name'] if profile else tr('Sign in with Discord'))
        title.setObjectName('accountName')
        names.addWidget(title)
        handle = QLabel('@' + profile['username'] if profile else tr('Sign in to keep your pinglee account.'))
        handle.setObjectName('accountHandle')
        handle.setWordWrap(True)
        names.addWidget(handle)
        head.addLayout(names, 1)
        rows.addLayout(head)
        rows.addSpacing(18)
        actions = QHBoxLayout()
        actions.setContentsMargins(24, 0, 24, 0)
        if profile:
            button = QPushButton(tr('Sign out'))
            button.setObjectName('signOutButton')
            button.setCursor(Qt.PointingHandCursor)
            button.clicked.connect(self.sign_out)
        else:
            button = QPushButton('  ' + tr('Sign in with Discord'))
            button.setObjectName('discordButton')
            button.setCursor(Qt.PointingHandCursor)
            logo = ui_icon('discord', 36)
            if logo is not None:
                button.setIcon(logo)
                button.setIconSize(QSize(18, 18))
            button.clicked.connect(self.sign_in)
            if not discord_auth.configured():
                button.setEnabled(False)
                button.setToolTip(tr('Coming soon'))
        self.login_button = button
        actions.addWidget(button)
        actions.addStretch(1)
        rows.addLayout(actions)
        self.login_status = QLabel('')
        self.login_status.setObjectName('rowDescription')
        self.login_status.setContentsMargins(24, 10, 24, 0)
        self.login_status.setWordWrap(True)
        rows.addWidget(self.login_status)
        outer.addWidget(card)
        outer.addStretch(1)
        return self.scroll_page(host)

    def sign_in(self):
        import discord_auth
        self.login_button.setEnabled(False)
        self.login_status.setText(tr('Finish signing in in your browser.'))

        def done(profile, error):
            from PySide6.QtCore import QTimer
            QTimer.singleShot(0, self, lambda: self.finish_sign_in(profile, error))

        try:
            self.login_flow = discord_auth.LoginFlow(done, tr('Signed in. You can close this tab and return to pinglee.'))
            self.login_flow.start()
        except OSError as error:
            self.finish_sign_in(None, str(error))

    def finish_sign_in(self, profile, error):
        if profile:
            self.build()
            self.show_page('account')
            self.refresh_header()
            return
        self.login_button.setEnabled(True)
        self.login_status.setText(tr('Could not sign in.') + (' (' + error + ')' if error else ''))

    def sign_out(self):
        import discord_auth
        discord_auth.sign_out()
        # 로그인해야 쓸 수 있으므로 로그아웃하면 다시 시작해 로그인 창부터 띄운다.
        app_settings.restart()

    def refresh_header(self):
        chrome = getattr(self.window, '_chrome', None)
        if chrome is not None and hasattr(chrome, 'refresh_account'):
            chrome.refresh_account()

    def client_page(self):
        from match_history_page import StartupPane
        import client_install
        host = QWidget()
        outer = QVBoxLayout(host)
        outer.setContentsMargins(24, 20, 24, 24)
        outer.setSpacing(10)
        intro = QLabel(tr('Installed League clients. Click one to launch it.'))
        intro.setStyleSheet('color:rgba(255,255,255,0.6);font-size:13px;background:transparent;')
        intro.setWordWrap(True)
        outer.addWidget(intro)
        outer.addSpacing(6)
        clients = client_install.installed_clients()
        if clients:
            builder = StartupPane.__new__(StartupPane)  # client_row만 쓰기 위한 가벼운 인스턴스
            for kind, title, path in clients:
                row = builder.client_row(title, path, kind)
                outer.addWidget(row, 0, Qt.AlignLeft)
        else:
            hint = QLabel(tr('No League client found.'))
            hint.setStyleSheet('color:rgba(255,255,255,0.5);font-size:13px;background:transparent;')
            outer.addWidget(hint)
        outer.addStretch(1)
        return self.scroll_page(host)

    def overlay_page(self):
        from overlay_settings_ui import CARDS, OverlayCard
        cards = []
        for key, title, description, image in CARDS:
            card = OverlayCard(self, key, title, description, image)
            self.cards[key] = card
            cards.append(card)
        host = CardGrid(cards)
        from overlay_settings_ui import CARD_STYLE
        host.setStyleSheet(CARD_STYLE)
        return self.scroll_page(host)
