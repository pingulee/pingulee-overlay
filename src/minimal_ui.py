"""Transparent overlay with game information only; no help or waiting cards."""
from PySide6.QtCore import Qt, QRect, QRectF, QPoint
from PySide6.QtGui import QColor, QPainter, QPainterPath, QFont, QPen, QRegion

_original_toggle_ally = None
_original_mouse_press = None


def _clickable(self, enabled=False):
    self._edit_mode = True
    flags = ((self.windowFlags() & ~Qt.WindowTransparentForInput) |
             Qt.FramelessWindowHint | Qt.NoDropShadowWindowHint | Qt.WindowDoesNotAcceptFocus)
    visible = self.isVisible()
    self.setWindowFlags(flags)
    if visible:
        self.show()


def _always_clickable(self):
    _clickable(self)


def _context_menu(self, *args):
    return None


def _mouse_press(self, event):
    if event.button() == Qt.RightButton:
        event.accept()
        return
    return _original_mouse_press(self, event)


def _context_event(self, event):
    event.accept()


def _scaled_rect(rect):
    from display_profile import ui_scale
    factor = ui_scale()
    return QRect(round(rect.x()*factor), round(rect.y()*factor),
                 round(rect.width()*factor), round(rect.height()*factor))


def _remove_native_frame(self):
    import sys
    if sys.platform != 'win32':
        return
    import ctypes
    hwnd = int(self.winId())
    user32 = ctypes.WinDLL('user32', use_last_error=True)
    get_style = user32.GetWindowLongPtrW
    set_style = user32.SetWindowLongPtrW
    get_style.argtypes = [ctypes.c_void_p, ctypes.c_int]
    get_style.restype = ctypes.c_ssize_t
    set_style.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_ssize_t]
    set_style.restype = ctypes.c_ssize_t
    style = get_style(hwnd, -16)
    set_style(hwnd, -16, style & ~(0x00800000 | 0x00400000 | 0x00040000))
    user32.SetWindowPos(ctypes.c_void_p(hwnd), None, 0, 0, 0, 0, 0x37)
    dwm = ctypes.WinDLL('dwmapi')
    class BlurBehind(ctypes.Structure):
        _fields_ = [('flags',ctypes.c_uint),('enabled',ctypes.c_int),
                    ('region',ctypes.c_void_p),('transition',ctypes.c_int)]
    blur = BlurBehind(1,0,None,0)
    dwm.DwmEnableBlurBehindWindow(ctypes.c_void_p(hwnd),ctypes.byref(blur))
    class Margins(ctypes.Structure):
        _fields_ = [('l',ctypes.c_int),('r',ctypes.c_int),('t',ctypes.c_int),('b',ctypes.c_int)]
    dwm.DwmExtendFrameIntoClientArea(ctypes.c_void_p(hwnd),ctypes.byref(Margins(0,0,0,0)))
    for attribute, value in ((34, 0xFFFFFFFE), (33, 1), (2, 1), (38, 1)):
        setting = ctypes.c_uint(value)
        dwm.DwmSetWindowAttribute(ctypes.c_void_p(hwnd), attribute, ctypes.byref(setting), 4)


def keep_frameless(widget):
    """Windows 11 그림자·둥근 모서리·테두리를 끄고, 창 핸들이 다시 만들어져도 계속 꺼 둔다."""
    from PySide6.QtCore import QObject, QEvent
    _remove_native_frame(widget)
    class _FrameKeeper(QObject):
        def eventFilter(self, obj, event):
            if event.type() in (QEvent.Show, QEvent.WinIdChange):
                _remove_native_frame(obj)
            return False
    widget._frame_keeper = _FrameKeeper(widget)
    widget.installEventFilter(widget._frame_keeper)


def keep_on_screen(self, point=None):
    """창이 화면 밖으로 나가지 않는 위치 (League Akari의 창 위치 보정과 같은 방식)."""
    from PySide6.QtGui import QGuiApplication
    point = QPoint(self.pos() if point is None else point)
    center = point + QPoint(self.width()//2, self.height()//2)
    screen = QGuiApplication.screenAt(center) or self.screen() or QGuiApplication.primaryScreen()
    if screen is None:
        return point
    area = screen.geometry()
    x = area.x() if self.width() >= area.width() else min(max(point.x(), area.x()), area.x()+area.width()-self.width())
    y = area.y() if self.height() >= area.height() else min(max(point.y(), area.y()), area.y()+area.height()-self.height())
    return QPoint(x, y)


def _resize_to_contents(self):
    import display_profile
    editor=getattr(self,'_layout_editor',None)
    if not editor or not editor.editing:
        display_profile.refresh_profile()
        if editor:
            editor.sync_profile()
    import widget as layout
    snapshot = self.snapshot
    enemies = snapshot.get('enemies') or snapshot.get('players') or []
    allies = snapshot.get('allies') or []
    count = (min(5, len(enemies)) + (min(5, len(allies)) if self._show_ally else 0)
             if snapshot.get('connected') and snapshot.get('spell_tracking_enabled',True) else 0)
    from display_profile import ui_scale
    factor = ui_scale()
    self.resize(round((layout.CARD_W + 14)*factor) if count else 1,
                round((14 + count * (layout.CARD_H + layout.GAP) - layout.GAP)*factor) if count else 1)


    region = QRegion(self.rect()) if count else QRegion(QRect(0,0,1,1))
    editor = getattr(self, '_layout_editor', None)
    if editor and editor.editing:
        self.clearMask()
    elif self.mask() != region:
        self.setMask(region)
    from minimap_dock import position
    if editor and (editor.editing or editor.saved is not None or getattr(editor,'relative',None)):
        if not editor.editing:
            self.move(keep_on_screen(self, editor.saved_position() if hasattr(editor,'saved_position') else editor.saved))
        else:
            self.move(keep_on_screen(self))
    else:
        position(self)
        self.move(keep_on_screen(self))


def _set_snapshot(self, snapshot):
    self.snapshot = snapshot
    _resize_to_contents(self)
    self.update()


def _toggle_ally(self):
    _original_toggle_ally(self)
    _resize_to_contents(self)


_cosmic_badge_pixmap = None


def _draw_cosmic_badge(painter, portrait):
    # Use the supplied PNG unchanged, including its existing alpha channel.
    global _cosmic_badge_pixmap
    if _cosmic_badge_pixmap is None:
        from PySide6.QtGui import QPixmap
        root = __import__('paths').resource_root()
        _cosmic_badge_pixmap = QPixmap(str(root/'assets/ui/cosmic_insight.png'))
    if not _cosmic_badge_pixmap.isNull():
        target = QRect(portrait.right()-15,portrait.top()+1,14,14)
        painter.drawPixmap(target,_cosmic_badge_pixmap,_cosmic_badge_pixmap.rect())


def _draw_card(self, painter, x, y, player):
    # Draw only the source icons and active countdowns. No surfaces, borders,
    # separators, names, level labels, READY labels, or inventory rendering.
    champion = player.get('champion_id', '')
    slot = player.get('slot', '')
    champion_rect = QRect(x + 3, y + 2, 34, 34)
    portrait = self._champ_pixmap(champion)
    if portrait is not None:
        # Blitz 초상화처럼 둥글게 자르고 금색 테두리를 두른다.
        painter.save()
        clip = QPainterPath(); clip.addEllipse(QRectF(champion_rect))
        painter.setClipPath(clip)
        painter.drawPixmap(champion_rect.topLeft(), portrait.scaled(
            34, 34, Qt.KeepAspectRatioByExpanding, Qt.SmoothTransformation))
        painter.restore()
        painter.setBrush(Qt.NoBrush); painter.setPen(QPen(QColor('#C8AA6E'), 1.6))
        painter.drawEllipse(QRectF(champion_rect).adjusted(.8, .8, -.8, -.8))
    if player.get('cosmic_insight',False):
        _draw_cosmic_badge(painter,champion_rect)
    self._champ_rects[slot] = champion_rect
    spells = [
        ('D', self._spell_pixmap(player.get('spell_d_id', '')), 'spell_d_remaining'),
        ('F', self._spell_pixmap(player.get('spell_f_id', '')), 'spell_f_remaining'),
    ]
    from ability_rules import r_available
    from feature_settings import settings
    if settings().enabled('enemy_ultimate') and r_available(champion, player.get('level', 1)):
        spells.append(('R', self._champ_ult_pixmap(champion), 'ult_remaining'))
    for column, (kind, icon, key) in enumerate(spells):
        rect = QRect(x + 44 + column * 34, y + 3, 30, 30)
        remaining = float(player.get(key) or 0)
        # 돌고 있는 타이머(채팅 인식 포함)는 클릭 대상에서 빼서 게임으로 클릭이 넘어가게 한다.
        if remaining <= 0:
            self._click_rects.append((slot, kind, rect))
        if icon is not None:
            painter.drawPixmap(rect.topLeft(), icon.scaled(
                30, 30, Qt.KeepAspectRatio, Qt.SmoothTransformation))
        painter.setBrush(Qt.NoBrush); painter.setPen(QPen(QColor('#785A28'), 1))
        painter.drawRect(QRectF(rect).adjusted(.5, .5, -.5, -.5))
        if remaining <= 0:
            continue
        # 쿨타임 중에는 게임 HUD처럼 아이콘을 어둡게 덮고 숫자를 올린다.
        painter.fillRect(QRectF(rect).adjusted(1, 1, -1, -1), QColor(0, 0, 0, 150))
        text = self._fmt_time(remaining).removesuffix('s')
        font = QFont('Segoe UI')
        font.setBold(True)
        for size in range(15, 7, -1):
            font.setPixelSize(size)
            path = QPainterPath()
            path.addText(0, 0, font, text)
            if path.boundingRect().width() <= rect.width() - 2:
                break
        bounds = path.boundingRect()
        path.translate(rect.x() + (rect.width() - bounds.width()) / 2 - bounds.x(),
                       rect.y() + (rect.height() - bounds.height()) / 2 - bounds.y())
        painter.setPen(QPen(QColor(0, 0, 0, 235), 2.2, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
        painter.setBrush(QColor(255, 255, 255))
        painter.drawPath(path)
        painter.fillPath(path, QColor(255, 255, 255))


def _nothing(self, *args, **kwargs):
    return None


def _paint(self, event):
    import widget as layout

    self._click_rects = []
    self._champ_rects = {}
    self._item_rects = []
    painter = QPainter(self)
    try:
        # Clear old pixels without filling the window with an opaque color.
        painter.setCompositionMode(QPainter.CompositionMode_Source)
        painter.fillRect(self.rect(), QColor(0, 0, 0, 0))
        painter.setCompositionMode(QPainter.CompositionMode_SourceOver)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.TextAntialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        from display_profile import ui_scale
        painter.scale(ui_scale(), ui_scale())
        snapshot = self.snapshot
        from feature_settings import settings
        if not settings().enabled('spell_overlay') or not snapshot.get('connected') or not snapshot.get('spell_tracking_enabled',True):
            return
        enemies = sorted(snapshot.get('enemies') or snapshot.get('players') or [],
                         key=lambda player: player.get('slot', ''))
        allies = sorted(snapshot.get('allies') or [], key=lambda player: player.get('slot', ''))
        rows = enemies[:5] + (allies[:5] if self._show_ally else [])
        y = 7
        for player in rows:
            self._draw_card(painter, 7, y, player)
            y += layout.CARD_H + layout.GAP
    finally:
        editor = getattr(self, '_layout_editor', None)
        if editor:
            editor.paint(painter)
        painter.end()
        self._champ_rects = {slot:_scaled_rect(rect) for slot,rect in self._champ_rects.items()}
        self._click_rects = [(slot,kind,_scaled_rect(rect)) for slot,kind,rect in self._click_rects]


def install():
    global _original_toggle_ally, _original_mouse_press
    import widget as layout

    layout.HINT_H = 0
    layout.PANEL = QColor(0, 0, 0, 0)
    layout.BORDER = QColor(0, 0, 0, 0)
    layout.CARD_W = 150
    layout.CARD_H = 38
    layout.GAP = 3
    layout.ITEM_ROW_H = 0
    layout.OverlayWidget._draw_card = _draw_card
    if _original_toggle_ally is None:
        _original_toggle_ally = layout.OverlayWidget.toggle_ally
    layout.OverlayWidget.toggle_ally = _toggle_ally
    layout.OverlayWidget.set_snapshot = _set_snapshot
    layout.OverlayWidget.paintEvent = _paint
    layout.OverlayWidget._draw_hint = _nothing
    layout.OverlayWidget._draw_status_card = _nothing
    layout.OverlayWidget._set_click_through = _clickable
    layout.OverlayWidget.toggle_edit_mode = _always_clickable
    layout.OverlayWidget._show_context_menu = _context_menu
    layout.OverlayWidget._show_champ_menu = _context_menu
    layout.OverlayWidget._show_box_menu = _context_menu
    layout.OverlayWidget.contextMenuEvent = _context_event
    if _original_mouse_press is None:
        _original_mouse_press = layout.OverlayWidget.mousePressEvent
    layout.OverlayWidget.mousePressEvent = _mouse_press


def configure(widget):
    widget.setWindowFlags(widget.windowFlags() | Qt.FramelessWindowHint | Qt.NoDropShadowWindowHint)
    widget.setAttribute(Qt.WA_TranslucentBackground, True)
    widget.setAutoFillBackground(False)
    widget.setAttribute(Qt.WA_TransparentForMouseEvents, False)
    widget.setAttribute(Qt.WA_ShowWithoutActivating, True)
    _clickable(widget)
    keep_frameless(widget)
    widget.setContextMenuPolicy(Qt.NoContextMenu)
    widget.setToolTip('')
    _resize_to_contents(widget)
    from capture_exclusion import install as install_capture_exclusion
    install_capture_exclusion(widget)
    from layout_editor import install as install_layout_editor
    install_layout_editor(widget)
    import sys
    from PySide6.QtWidgets import QApplication
    if sys.platform=='win32' and QApplication.instance().platformName()!='offscreen':
        from mouse_passthrough import MousePassthrough
        widget._mouse_passthrough=MousePassthrough(widget)
