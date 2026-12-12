"""둥근 상자를 안티앨리어싱으로 그린다.

Qt 스타일시트의 border-radius는 모서리를 부드럽게 칠하지 않아 계단처럼 깨져 보인다.
그래서 배경과 테두리는 스타일시트에서 지우고(투명), 위젯이 그려지기 직전에 여기서 QPainter로 칠한다.
"""
from __future__ import annotations

from PySide6.QtCore import QEvent, QObject, QRectF
from PySide6.QtGui import QPainter, QPainterPath, QPen

from theme import QColor


def rounded_path(rect: QRectF, radius: float, top_only: bool = False) -> QPainterPath:
    path = QPainterPath()
    if top_only:
        # 아래 모서리는 각지게: 아래로 radius만큼 늘린 둥근 상자를 원래 영역으로 자른다.
        tall = QPainterPath()
        tall.addRoundedRect(rect.adjusted(0, 0, 0, radius), radius, radius)
        box = QPainterPath()
        box.addRect(rect)
        return tall.intersected(box)
    path.addRoundedRect(rect, radius, radius)
    return path


class RoundPainter(QObject):
    """위젯의 Paint 이벤트 앞에서 둥근 배경·테두리를 그린다. strip=(너비, 색)은 왼쪽 띠(설정 메뉴 바탕)."""

    def __init__(self, widget, background, border=None, radius=12, border_width=1.0, top_only=False, strip=None,
                 active_property=None, active_border=None, mask=False):
        super().__init__(widget)
        self.background = QColor(background) if background else None
        self.border = QColor(border) if border else None
        self.radius = radius
        self.border_width = border_width
        self.top_only = top_only
        self.strip = (strip[0], QColor(strip[1])) if strip else None
        self.active_property = active_property
        self.active_border = QColor(active_border) if active_border else None
        self.mask = mask
        widget.installEventFilter(self)

    def _apply_mask(self, widget):
        from PySide6.QtGui import QRegion
        path = rounded_path(QRectF(widget.rect()), self.radius, self.top_only)
        widget.setMask(QRegion(path.toFillPolygon().toPolygon()))

    def eventFilter(self, watched, event):
        if self.mask and event.type() == QEvent.Resize:
            self._apply_mask(watched)
        if event.type() == QEvent.Paint:
            painter = QPainter(watched)
            painter.setRenderHint(QPainter.Antialiasing)
            inset = self.border_width / 2 if self.border else 0
            rect = QRectF(watched.rect()).adjusted(inset, inset, -inset, -inset)
            path = rounded_path(rect, self.radius, self.top_only)
            if self.background is not None:
                painter.fillPath(path, self.background)
            if self.strip:
                width, color = self.strip
                band = QPainterPath()
                band.addRect(QRectF(rect.left(), rect.top(), width, rect.height()))
                painter.fillPath(path.intersected(band), color)
            if self.border is not None:
                border = self.border
                if self.active_property and self.active_border is not None and str(watched.property(self.active_property)).lower() == 'true':
                    border = self.active_border
                painter.setPen(QPen(border, self.border_width))
                painter.drawPath(path)
            painter.end()
        return False


def round_widget(widget, background, border=None, radius=12, **options):
    """편하게 쓰는 이름. 같은 위젯에 두 번 붙이지 않는다."""
    if getattr(widget, '_round_painter', None) is None:
        widget._round_painter = RoundPainter(widget, background, border, radius, **options)
    return widget._round_painter
