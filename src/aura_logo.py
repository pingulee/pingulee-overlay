"""핑구리 로고 뒤에 보라색 불꽃 오오라를 그리는 위젯. 불꽃은 위로 일렁이며, 애니메이션을 끄면 멈춘 모양으로 그린다."""
from __future__ import annotations

import math
import time

from PySide6.QtCore import QPointF, QRectF, Qt, QTimer
from PySide6.QtGui import QPainter, QPainterPath, QPixmap, QRadialGradient
from PySide6.QtWidgets import QWidget

from theme import QColor

# 불꽃 갈래: (각도 위치 0~1, 속도, 위상). 위쪽 갈래가 더 길게 솟는다.
TONGUES = [(i / 13, 1.5 + (i * 7 % 5) * 0.22, i * 2.39) for i in range(13)]


def _animations_on():
    try:
        import app_settings
        return bool(app_settings.get('animations'))
    except Exception:
        return True


class AuraLogo(QWidget):
    def __init__(self, logo_size=120, parent=None):
        super().__init__(parent)
        from paths import resource_root
        self.logo_size = logo_size
        self.margin = int(logo_size * 0.55)
        side = logo_size + self.margin * 2
        self.setFixedSize(side, side)
        self.setAttribute(Qt.WA_TranslucentBackground, True)
        self.pixmap = QPixmap(str(resource_root() / 'assets/pingulee.png'))
        if not self.pixmap.isNull():
            ratio = 2.0
            self.pixmap = self.pixmap.scaled(int(logo_size * ratio), int(logo_size * ratio), Qt.KeepAspectRatio, Qt.SmoothTransformation)
            self.pixmap.setDevicePixelRatio(ratio)
        self.start = time.monotonic()
        self.timer = QTimer(self)
        self.timer.setInterval(33)
        self.timer.timeout.connect(self.update)

    def showEvent(self, event):
        if _animations_on():
            self.timer.start()
        super().showEvent(event)

    def hideEvent(self, event):
        self.timer.stop()
        super().hideEvent(event)

    def flame_path(self, center, radius, t):
        """둥근 몸통 둘레에서 바깥(주로 위)으로 솟는 불꽃 갈래들을 하나의 경로로."""
        path = QPainterPath()
        count = len(TONGUES)
        points = []
        for index, (position, speed, phase) in enumerate(TONGUES):
            angle = position * math.tau - math.pi / 2
            up = max(0.0, -math.sin(angle))          # 위쪽일수록 1
            sway = math.sin(t * speed + phase) * 0.5 + math.sin(t * speed * 1.9 + phase * 1.7) * 0.25
            length = radius * (0.22 + 0.85 * up ** 1.5 + 0.16 * sway)
            tip_angle = angle + 0.10 * math.sin(t * 1.3 + phase)
            tip = QPointF(center.x() + math.cos(tip_angle) * (radius + length),
                          center.y() + math.sin(tip_angle) * (radius + length) - length * 0.45 * up)
            gap_angle = angle + math.tau / count / 2
            gap = QPointF(center.x() + math.cos(gap_angle) * radius * 0.98, center.y() + math.sin(gap_angle) * radius * 0.98)
            points.append((tip, gap))
        first_gap = points[-1][1]
        path.moveTo(first_gap)
        previous = first_gap
        for tip, gap in points:
            # 갈래마다 부드러운 곡선 (골짜기 → 끝 → 골짜기)
            path.quadTo(QPointF((previous.x() + tip.x()) / 2 + (tip.y() - previous.y()) * 0.15,
                                (previous.y() + tip.y()) / 2), tip)
            path.quadTo(QPointF((tip.x() + gap.x()) / 2 - (gap.y() - tip.y()) * 0.15,
                                (tip.y() + gap.y()) / 2), gap)
            previous = gap
        path.closeSubpath()
        return path

    def paintEvent(self, event):
        t = time.monotonic() - self.start if self.timer.isActive() else 0.0
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        rect = QRectF(self.rect())
        center = QPointF(rect.center().x(), rect.center().y() + self.logo_size * 0.06)
        radius = self.logo_size * 0.40
        pulse = 1.0 + 0.04 * math.sin(t * 2.2)
        # 1) 넓고 흐린 보라색 빛
        glow = QRadialGradient(center, rect.width() / 2 * pulse)
        glow.setColorAt(0.0, QColor(168, 85, 247, 110))
        glow.setColorAt(0.35, QColor(139, 92, 246, 45))
        glow.setColorAt(0.75, QColor(139, 92, 246, 0))
        painter.setPen(Qt.NoPen)
        painter.setBrush(glow)
        painter.drawEllipse(rect)
        # 2) 불꽃 세 겹 (바깥: 진보라, 안쪽: 밝은 연보라). 겹칠수록 밝아지게 더한다.
        painter.setCompositionMode(QPainter.CompositionMode_Plus)
        # 같은 불꽃을 크기를 조금씩 달리해 옅게 여러 번 겹쳐 가장자리를 흐리게 한다.
        layers = []
        for base, offset, inner, outer in ((1.12, 0.0, (126, 34, 206), (88, 28, 135)),
                                           (1.00, 1.7, (168, 85, 247), (126, 34, 206)),
                                           (0.88, 3.1, (233, 213, 255), (192, 132, 252))):
            for blur in (1.10, 1.05, 1.0, 0.95):
                layers.append((base * blur, offset, QColor(*inner, 52), QColor(*outer, 0)))
        for scale, offset, inner, outer in layers:
            path = self.flame_path(center, radius * scale, t * 1.15 + offset)
            fill = QRadialGradient(center, radius * scale * 1.9)
            fill.setColorAt(0.45, inner)
            fill.setColorAt(1.0, outer)
            painter.setBrush(fill)
            painter.drawPath(path)
        painter.setCompositionMode(QPainter.CompositionMode_SourceOver)
        # 3) 로고
        if not self.pixmap.isNull():
            size = self.pixmap.deviceIndependentSize()
            painter.drawPixmap(QRectF(rect.center().x() - size.width() / 2, rect.center().y() - size.height() / 2,
                                      size.width(), size.height()), self.pixmap, QRectF(self.pixmap.rect()))
        painter.end()
