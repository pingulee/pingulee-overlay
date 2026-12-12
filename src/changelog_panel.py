"""Blitz Changelog처럼 창 안에 띄우는 패치노트: 왼쪽은 버전 목록, 오른쪽은 고른 버전의 변경 내용.

내용은 앱에 들어 있는 data/changelog.json 에서 읽는다 (인터넷 없이도 보임).
"""
from __future__ import annotations

import datetime
import json

from PySide6.QtCore import QEvent, QRectF, QSize, Qt
from PySide6.QtGui import QPainter, QPainterPath, QPixmap
from PySide6.QtWidgets import (QFrame, QHBoxLayout, QLabel, QPushButton, QScrollArea, QVBoxLayout, QWidget)

from i18n import language, tr
from theme import QColor

ACCENT = '#8b5cf6'
# 영역 아이콘: (아이콘 파일, 배경색)
SECTION_ICONS = {
    'account': ('person_circle_20_regular', '#5865f2'),
    'history': ('data_histogram_24_filled', '#8b5cf6'),
    'game': ('games_24_filled', '#0ea5c6'),
    'overlay': ('layer_20_filled', '#10b981'),
    'app': ('rocket_20_filled', '#e8833a'),
}

STYLE = '''
QFrame#changelogPanel {background:transparent;border:0;}
QLabel {background:transparent;}
QLabel#changelogTitle {color:#f2f2f5;font-size:20px;font-weight:700;}
QPushButton#changelogClose {background:transparent;border:0;border-radius:6px;}
QPushButton#changelogClose:hover {background:rgba(255,255,255,0.08);}
QPushButton#versionItem {background:transparent;border:0;border-radius:8px;text-align:left;}
QPushButton#versionItem:hover {background:rgba(255,255,255,0.04);}
QPushButton#versionItem[active="true"] {background:#22232a;}
QScrollArea#changelogScroll, QWidget#changelogViewport, QWidget#changelogBody, QWidget#versionList {background:transparent;border:0;}
QScrollBar:vertical {background:transparent;width:8px;margin:2px;}
QScrollBar::handle:vertical {background:rgba(255,255,255,0.18);border-radius:3px;min-height:30px;}
QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {height:0;}
QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {background:transparent;}
'''


def load_changelog() -> list[dict]:
    """data/changelog.json 의 버전 목록 (최신이 먼저). 읽지 못하면 빈 목록."""
    try:
        from paths import resource_root
        data = json.loads((resource_root() / 'data' / 'changelog.json').read_text(encoding='utf-8'))
        versions = data.get('versions') if isinstance(data, dict) else None
        return [v for v in versions if isinstance(v, dict) and v.get('version')] if isinstance(versions, list) else []
    except (OSError, ValueError):
        return []


def localized(value, code=None):
    """{'ko':..., 'en':...} 에서 지금 언어 값을 고른다. 없으면 영어, 그것도 없으면 아무거나."""
    if not isinstance(value, dict):
        return value
    code = code or language()
    for key in (code, 'en', 'ko'):
        if key in value:
            return value[key]
    return next(iter(value.values()), '')


def relative_date(text, today=None):
    """'2026-12-12' → 오늘 / N일 전 / 지난주 / N주 전 / 지난달 / N개월 전 / N년 전."""
    try:
        day = datetime.date.fromisoformat(str(text))
    except ValueError:
        return str(text or '')
    days = ((today or datetime.date.today()) - day).days
    if days <= 0:
        return tr('Today')
    if days == 1:
        return tr('Yesterday')
    if days < 7:
        return tr('{n} days ago', n=days)
    if days < 14:
        return tr('Last week')
    if days < 30:
        return tr('{n} weeks ago', n=days // 7)
    if days < 60:
        return tr('Last month')
    if days < 365:
        return tr('{n} months ago', n=days // 30)
    return tr('{n} years ago', n=days // 365)


def section_badge(kind, size=28):
    """Blitz처럼 색 바탕 둥근 네모 위의 흰 아이콘."""
    from companion_chrome import tinted_icon
    name, color = SECTION_ICONS.get(kind, SECTION_ICONS['app'])
    ratio = 2
    pixmap = QPixmap(size * ratio, size * ratio)
    pixmap.fill(Qt.transparent)
    painter = QPainter(pixmap)
    painter.setRenderHint(QPainter.Antialiasing)
    path = QPainterPath()
    path.addRoundedRect(QRectF(0, 0, size * ratio, size * ratio), 7 * ratio, 7 * ratio)
    painter.fillPath(path, QColor(color))
    icon = tinted_icon(name, int(size * 0.6), '#ffffff')
    if icon is not None:
        inner = size * 0.6 * ratio
        offset = (size * ratio - inner) / 2
        painter.drawPixmap(QRectF(offset, offset, inner, inner), icon, QRectF(icon.rect()))
    painter.end()
    pixmap.setDevicePixelRatio(ratio)
    return pixmap


class ChangelogPanel(QWidget):
    """창 내용 위를 어둡게 덮고 가운데에 패치노트 패널을 띄운다. 닫기 버튼이나 Esc로 닫는다."""

    def __init__(self, host):
        super().__init__(host)
        self.host = host
        self.versions = load_changelog()
        self.version_buttons = []
        self.setFocusPolicy(Qt.StrongFocus)
        self.panel = QFrame(self)
        self.panel.setObjectName('changelogPanel')
        from round_paint import round_widget
        round_widget(self.panel, '#16171b', '#26272d', 14, mask=True)
        self.panel.setStyleSheet(STYLE)
        outer = QVBoxLayout(self.panel)
        outer.setContentsMargins(22, 18, 14, 18)
        outer.setSpacing(16)
        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 4, 0)
        self.title = QLabel()
        self.title.setObjectName('changelogTitle')
        top.addWidget(self.title)
        top.addStretch(1)
        close = QPushButton()
        close.setObjectName('changelogClose')
        close.setFixedSize(32, 32)
        close.setCursor(Qt.PointingHandCursor)
        from companion_chrome import window_glyph
        close.setIcon(window_glyph('close'))
        close.setIconSize(QSize(18, 18))
        close.clicked.connect(self.hide)
        self.close_button = close
        top.addWidget(close)
        outer.addLayout(top)
        body = QHBoxLayout()
        body.setSpacing(0)
        # 왼쪽: 버전 목록
        self.list_scroll = self.scroll_area()
        self.list_scroll.setFixedWidth(176)
        self.list_holder = QWidget()
        self.list_holder.setObjectName('versionList')
        self.list_layout = QVBoxLayout(self.list_holder)
        self.list_layout.setContentsMargins(0, 0, 12, 0)
        self.list_layout.setSpacing(4)
        self.list_scroll.setWidget(self.list_holder)
        body.addWidget(self.list_scroll)
        divider = QFrame()
        divider.setFixedWidth(1)
        divider.setStyleSheet('background:rgba(255,255,255,0.06);')
        body.addWidget(divider)
        # 오른쪽: 변경 내용
        self.detail_scroll = self.scroll_area()
        body.addWidget(self.detail_scroll, 1)
        outer.addLayout(body, 1)
        host.installEventFilter(self)
        self.selected = 0
        self.build()
        self.hide()

    def scroll_area(self):
        area = QScrollArea()
        area.setObjectName('changelogScroll')
        area.setWidgetResizable(True)
        area.setFrameShape(QFrame.NoFrame)
        area.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        area.viewport().setObjectName('changelogViewport')
        return area

    # ---------- 배치 ----------
    def place(self):
        area = self.host.rect().adjusted(2, 2, -2, -2)
        self.setGeometry(area)
        width = min(860, max(560, area.width() - 160))
        height = min(720, max(400, area.height() - 120))
        self.panel.setGeometry((area.width() - width) // 2, (area.height() - height) // 2, width, height)

    def eventFilter(self, watched, event):
        if watched is self.host and event.type() == QEvent.Resize and not self.isHidden():
            self.place()
        return False

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        path = QPainterPath()
        path.addRoundedRect(QRectF(self.rect()), 12, 12)
        painter.fillPath(path, QColor(0, 0, 0, 160))
        painter.end()

    def mousePressEvent(self, event):
        # 패널 바깥을 누르면 닫는다 (Blitz와 같음).
        if not self.panel.geometry().contains(event.position().toPoint()):
            self.hide()
        event.accept()

    def keyPressEvent(self, event):
        if event.key() == Qt.Key_Escape:
            self.hide()
            return
        super().keyPressEvent(event)

    def open(self):
        self.build()
        self.place()
        self.show()
        self.raise_()
        self.setFocus()

    # ---------- 내용 ----------
    def build(self):
        self.title.setText(tr('pinglee Changelog'))
        self.close_button.setAccessibleName(tr('Close'))
        while self.list_layout.count():
            item = self.list_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
        self.version_buttons = []
        for index, entry in enumerate(self.versions):
            button = self.version_button(index, entry)
            self.version_buttons.append(button)
            self.list_layout.addWidget(button)
        self.list_layout.addStretch(1)
        self.select(min(self.selected, max(0, len(self.versions) - 1)))

    def version_button(self, index, entry):
        button = QPushButton()
        button.setObjectName('versionItem')
        button.setCursor(Qt.PointingHandCursor)
        button.setFixedHeight(56)
        line = QVBoxLayout(button)
        line.setContentsMargins(14, 8, 10, 8)
        line.setSpacing(2)
        head = QHBoxLayout()
        head.setSpacing(8)
        number = QLabel('v' + str(entry.get('version')))
        number.setObjectName('versionNumber')
        head.addWidget(number)
        if index == 0:
            latest = QLabel(tr('Latest'))
            latest.setStyleSheet('color:%s;font-size:11px;font-weight:600;' % ACCENT)
            head.addWidget(latest)
        head.addStretch(1)
        line.addLayout(head)
        when = QLabel(relative_date(entry.get('date')))
        when.setObjectName('versionDate')
        line.addWidget(when)
        for label in button.findChildren(QLabel):
            label.setAttribute(Qt.WA_TransparentForMouseEvents, True)
        button.clicked.connect(lambda: self.select(index))
        return button

    def select(self, index):
        self.selected = index
        for position, button in enumerate(self.version_buttons):
            active = position == index
            button.setProperty('active', active)
            button.style().unpolish(button)
            button.style().polish(button)
            number = button.findChild(QLabel, 'versionNumber')
            when = button.findChild(QLabel, 'versionDate')
            number.setStyleSheet('color:%s;font-size:14px;font-weight:700;' % ('#f2f2f5' if active else 'rgba(255,255,255,0.55)'))
            when.setStyleSheet('color:%s;font-size:11px;' % ('rgba(255,255,255,0.8)' if active else 'rgba(255,255,255,0.4)'))
        self.detail_scroll.setWidget(self.detail(self.versions[index] if 0 <= index < len(self.versions) else None))
        self.detail_scroll.verticalScrollBar().setValue(0)

    def detail(self, entry):
        body = QWidget()
        body.setObjectName('changelogBody')
        column = QVBoxLayout(body)
        column.setContentsMargins(40, 6, 40, 24)
        column.setSpacing(0)
        if not entry:
            empty = QLabel(tr('No patch notes yet.'))
            empty.setStyleSheet('color:rgba(255,255,255,0.5);font-size:13px;')
            column.addWidget(empty)
            column.addStretch(1)
            return body
        for section_index, section in enumerate(entry.get('sections') or []):
            if section_index:
                column.addSpacing(40)
            head = QHBoxLayout()
            head.setSpacing(10)
            badge = QLabel()
            badge.setPixmap(section_badge(section.get('icon', 'app')))
            head.addWidget(badge)
            title = QLabel(str(localized(section.get('title')) or ''))
            title.setStyleSheet('color:#f2f2f5;font-size:22px;font-weight:700;')
            head.addWidget(title)
            head.addStretch(1)
            column.addLayout(head)
            for group in section.get('groups') or []:
                column.addSpacing(20)
                name = QLabel(str(localized(group.get('title')) or ''))
                name.setStyleSheet('color:#e6e6ea;font-size:14px;font-weight:700;')
                column.addWidget(name)
                column.addSpacing(6)
                items = localized(group.get('items')) or []
                for text in items if isinstance(items, list) else [items]:
                    row = QHBoxLayout()
                    row.setContentsMargins(6, 3, 0, 3)
                    row.setSpacing(10)
                    dot = QLabel('•')
                    dot.setStyleSheet('color:rgba(255,255,255,0.6);font-size:13px;')
                    dot.setAlignment(Qt.AlignTop)
                    row.addWidget(dot)
                    line = QLabel(str(text))
                    line.setWordWrap(True)
                    line.setStyleSheet('color:rgba(255,255,255,0.68);font-size:13px;')
                    row.addWidget(line, 1)
                    column.addLayout(row)
        column.addStretch(1)
        return body
