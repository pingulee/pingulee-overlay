"""투명 always-on-top 오버레이 위젯.

- 적팀 5명 미니 카드 (챔프 아이콘 + D/F 스펠 + R 궁쿨)
- 드래그로 이동 (편집 모드 ON 시)
- 클릭 통과 (편집 모드 OFF 시 — 게임 클릭이 LoL로 전달)
- 우클릭 메뉴: 편집모드 토글, 마킹, 종료
"""
from __future__ import annotations


from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QColor, QMouseEvent, QMoveEvent
from PySide6.QtWidgets import QWidget, QApplication

import settings as _settings

from paths import resource_root

ROOT = resource_root()
ICONS_CHAMP = ROOT / "assets" / "icons" / "champions"
ICONS_SPELL = ROOT / "assets" / "icons" / "spells"
ICONS_ULT = ROOT / "assets" / "icons" / "ults"
ICONS_ITEM = ROOT / "assets" / "icons" / "items"

CARD_W = 260
CARD_H = 80
GAP = 3
HINT_H = 26
ITEM_ROW_H = 24

ACCENT = QColor(201, 168, 105)
PANEL = QColor(15, 21, 32, 230)
BORDER = QColor(26, 37, 53)
TEXT = QColor(226, 232, 239)
DIM = QColor(108, 122, 140)
OK = QColor(74, 222, 128)
WARN = QColor(245, 158, 11)


class OverlayWidget(QWidget):
    request_mark = Signal(str, str)
    request_reset = Signal(str, str)
    request_quit = Signal()
    request_reload_data = Signal()
    request_toggle_cosmic = Signal(str)
    request_mark_item = Signal(str, str)
    request_adjust = Signal(str, str, float)

    def __init__(self) -> None:
        super().__init__()
        self.setWindowTitle("pinglee")

        self.setWindowFlags(
            Qt.FramelessWindowHint
            | Qt.WindowStaysOnTopHint
            | Qt.Tool
        )
        # 투명 배경은 사용하지 않음 (불투명 패널)
        # - WA_TranslucentBackground 는 일부 환경에서
        #   테두리 없는 창 모드 위에 그려지지 않는 문제가 있어
        #   단색 배경으로 그린다.
        # 위치는 settings 에서 복원
        self._cfg = _settings.load()
        self.resize(CARD_W + 16, (CARD_H + GAP) * 5 + HINT_H + 24)
        screen = QApplication.primaryScreen().availableGeometry()
        if self._cfg["x"] is not None and self._cfg["y"] is not None:
            # 저장된 위치가 화면 밖이면 기본 위치로
            x, y = int(self._cfg["x"]), int(self._cfg["y"])
            if not (screen.left() <= x <= screen.right() - 50 and screen.top() <= y <= screen.bottom() - 50):
                x = screen.right() - self.width() - 24
                y = screen.top() + 100
            self.move(x, y)
        else:
            self.move(screen.right() - self.width() - 24, screen.top() + 100)

        self.snapshot = {"connected": False, "enemies": [], "allies": []}
        self._edit_mode = False
        self._show_ally = bool(self._cfg.get("show_ally", False))
        self._time_format = self._cfg.get("time_format", "countdown")
        self._drag_pos = None
        # (slot, kind, QRect) — 편집모드 클릭 영역
        self._click_rects = []
        # (slot, item_id, QRect) — 아이템 클릭 영역
        self._item_rects = []
        # slot -> QRect (챔프 아이콘)
        self._champ_rects = {}
        self._save_timer = QTimer(self)
        self._save_timer.setSingleShot(True)
        self._save_timer.timeout.connect(self._persist_position)
        self._champ_pixmaps = {}
        self._spell_pixmaps = {}

        # 기본은 클릭 통과
        self._set_click_through(True)

        # 100ms 마다 다시 그리기 (카운트다운)
        self._tick = QTimer(self)
        self._tick.timeout.connect(self.update)
        self._tick.start(100)

    def _set_click_through(self, enabled: bool) -> None:
        # WindowTransparentForInput 플래그로 클릭 통과
        flags = self.windowFlags()
        if enabled:
            flags |= Qt.WindowTransparentForInput
        else:
            flags &= ~Qt.WindowTransparentForInput

        was_visible = self.isVisible()
        self.setWindowFlags(flags)
        if was_visible:
            self.show()

    def toggle_edit_mode(self) -> None:
        self._edit_mode = not self._edit_mode
        self._set_click_through(not self._edit_mode)
        self.update()

    def toggle_ally(self) -> None:
        self._show_ally = not self._show_ally
        _settings.update({"show_ally": self._show_ally})
        # 높이 재계산
        rows = 5 + (5 if self._show_ally else 0)
        self.resize(CARD_W + 16, (CARD_H + GAP) * rows + HINT_H + 24 + (16 if self._show_ally else 0))
        self.update()

    def toggle_time_format(self) -> None:
        # auto → minsec → seconds → auto
        order = ["auto", "minsec", "seconds"]
        try:
            idx = order.index(self._time_format)
        except ValueError:
            idx = 0
        self._time_format = order[(idx + 1) % len(order)]
        _settings.update({"time_format": self._time_format})
        self.update()

    # ── 그리기 ──
    def _fmt_time(self, remaining: float) -> str:
        """time_format 별 표시:
           auto    : <60s "Xs",  ≥60s "M:SS"
           minsec  : 항상 "M:SS" (예: "4:14", "0:30")
           seconds : 항상 "Xs"   (예: "254s", "30s")
        """
        if remaining <= 0:
            return "0s"
        s = int(round(remaining))
        if self._time_format == "minsec":
            m = s // 60
            sec = s - m * 60
            return f"{m}:{sec:02d}"
        if self._time_format == "seconds":
            return f"{s}s"
        # auto
        if remaining < 60:
            return f"{s}s"
        m = s // 60
        sec = s - m * 60
        return f"{m}:{sec:02d}"

    # ── 마우스 ──
    def mousePressEvent(self, ev: QMouseEvent) -> None:
        if not self._edit_mode:
            return
        if ev.button() == Qt.LeftButton:
            local = ev.position().toPoint()
            shift = bool(ev.modifiers() & Qt.ShiftModifier)
            # 챔프 아이콘 클릭 = 우주적 통찰 토글
            for s, rect in self._champ_rects.items():
                if rect.contains(local):
                    self.request_toggle_cosmic.emit(s)
                    self.update()
                    return

            for slot, kind, rect in self._click_rects:
                if rect.contains(local):
                    if shift:
                        self.request_reset.emit(slot, kind)
                    else:
                        self.request_mark.emit(slot, kind)
                    self.update()
                    return

            for slot, iid, rect in self._item_rects:
                if rect.contains(local):
                    if shift:
                        self.request_reset.emit(slot, "item:" + iid)
                    else:
                        self.request_mark_item.emit(slot, iid)
                    self.update()
                    return
            self._drag_pos = ev.globalPosition().toPoint() - self.frameGeometry().topLeft()
            ev.accept()
        elif ev.button() == Qt.RightButton:
            local = ev.position().toPoint()
            # 챔프 아이콘 우클릭 = 챔프 메뉴
            for slot, rect in self._champ_rects.items():
                if rect.contains(local):
                    self._show_champ_menu(ev.globalPosition().toPoint(), slot)
                    return

            for slot, kind, rect in self._click_rects:
                if rect.contains(local):
                    self._show_box_menu(ev.globalPosition().toPoint(), slot, kind)
                    return
            self._show_context_menu(ev.globalPosition().toPoint())

    def mouseMoveEvent(self, ev: QMouseEvent) -> None:
        if not self._edit_mode or self._drag_pos is None:
            return
        if ev.buttons() & Qt.LeftButton:
            self.move(ev.globalPosition().toPoint() - self._drag_pos)
            ev.accept()

    def mouseReleaseEvent(self, ev: QMouseEvent) -> None:
        self._drag_pos = None
        # 0.5초 뒤 위치 저장
        self._save_timer.start(500)

    def _persist_position(self) -> None:
        pos = self.pos()
        _settings.update({"x": pos.x(), "y": pos.y()})

    def moveEvent(self, ev: QMoveEvent) -> None:
        super().moveEvent(ev)
        # __init__ 중 move() 호출 시에는 _save_timer 가 아직 없음
        if hasattr(self, "_save_timer"):
            self._save_timer.start(500)


# 아이콘은 화면 배율에 맞춰 선명하게 그리는 high_dpi 쪽 함수를 쓴다.
from high_dpi import _champ, _item, _spell, _ultimate  # noqa: E402

OverlayWidget._champ_pixmap = _champ
OverlayWidget._spell_pixmap = _spell
OverlayWidget._item_pixmap = _item
OverlayWidget._champ_ult_pixmap = _ultimate
