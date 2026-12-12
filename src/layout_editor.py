"""Explicit layout editing, persisted separately for each executable profile."""
import sys
from PySide6.QtCore import QObject, QEvent, QPoint, QRect, QSettings, QTimer, QSize
from PySide6.QtWidgets import QPushButton
from PySide6.QtGui import QPainter, QColor, QPen, QCursor, QIcon, QPixmap
from PySide6.QtCore import Qt


def settings_icon(size=32):
    """마우스를 올리면 나오는 버튼의 톱니바퀴(설정) 아이콘. 금색으로 칠한다."""
    from PySide6.QtGui import QImageReader,QImage
    from overlay_settings_ui import resource_root
    reader=QImageReader(str(resource_root()/'assets/icons/ui/settings_28_filled.svg'));reader.setScaledSize(QSize(size,size))
    image=reader.read()
    if image.isNull():return QIcon()
    image=image.convertToFormat(QImage.Format_ARGB32_Premultiplied)
    painter=QPainter(image);painter.setCompositionMode(QPainter.CompositionMode_SourceIn)
    painter.fillRect(image.rect(),QColor('#e0c48c'));painter.end()
    return QIcon(QPixmap.fromImage(image))


class EditHandle(QPushButton):
    def __init__(self,editor):
        super().__init__(editor.widget)
        self.editor=editor
        self.setWindowFlags(Qt.Tool|Qt.FramelessWindowHint|Qt.WindowStaysOnTopHint|Qt.WindowDoesNotAcceptFocus|Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_ShowWithoutActivating,True)
        self.setFixedSize(24,24);self.setCursor(Qt.PointingHandCursor)
        from i18n import tr
        self.setToolTip(tr('Edit position and size'));self.setAccessibleName(tr('Edit position and size'))
        self.setStyleSheet('background:#152c2b;border:1px solid #c8aa6e;border-radius:4px;')
        self.setIcon(settings_icon());self.setIconSize(QSize(16,16))
        self.clicked.connect(editor.begin)
        from capture_exclusion import install
        install(self)
        self.timer=QTimer(self);self.timer.timeout.connect(self.poll);self.timer.start(120)
        self.hide()

    def poll(self):
        editor=self.editor;widget=editor.widget
        from feature_settings import settings
        snapshot=widget.snapshot
        from chat_ocr import game_rect
        if editor.editing or not widget.isVisible() or not snapshot.get('connected') or not snapshot.get('spell_tracking_enabled',True) or not settings().enabled('spell_overlay') or game_rect(True) is None:
            self.hide();return
        area=QRect(widget.mapToGlobal(QPoint(0,0)),widget.size())
        if not area.adjusted(-6,-6,30,6).contains(QCursor.pos()):
            self.hide();return
        target=QPoint(area.right()+4,area.top())
        screen=widget.screen().availableGeometry()
        if target.x()+self.width()>screen.right():target.setX(area.left()-self.width()-4)
        self.move(target);self.show()


class LayoutEditor(QObject):
    def __init__(self, widget):
        super().__init__(widget)
        self.widget = widget
        self.editing = False
        self.drag = None
        self.profile = None
        self.sync_profile()
        from i18n import tr
        self.button = QPushButton(tr('Save'), widget)
        self.button.setStyleSheet('background:#202735;color:white;border:1px solid #77cfff;padding:4px')
        self.button.clicked.connect(self.save)
        self.button.hide()
        self.button.setCursor(Qt.ArrowCursor)
        widget.installEventFilter(self)
        from PySide6.QtWidgets import QApplication
        self.app = QApplication.instance()
        self.hotkey = None
        self.handle = None
        if sys.platform == 'win32' and self.app.platformName() != 'offscreen':
            self.handle = EditHandle(self)
            self.app.aboutToQuit.connect(self.handle.close)

    def sync_profile(self):
        import display_profile
        profile=display_profile.settings_profile()
        if self.editing or self.profile==profile:
            return
        self.profile=profile
        self.settings=QSettings(QSettings.defaultFormat(),QSettings.UserScope,'pingulee',profile)
        if profile.startswith('pinglee_') and not self.settings.allKeys():
            legacy=QSettings(QSettings.defaultFormat(),QSettings.UserScope,
                             'pingulee','pingulee_'+display_profile.active_profile())
            for key in ('layout/position','layout/scale'):
                if legacy.contains(key):
                    self.settings.setValue(key,legacy.value(key))
            self.settings.sync()
        self.saved=self.settings.value('layout/position')
        # 4K·HD가 같은 위치를 쓰도록 화면 비율 위치를 공용으로 저장한다.
        self.common=QSettings(QSettings.defaultFormat(),QSettings.UserScope,'pingulee','pinglee_layout')
        self.relative=self.common.value('layout/relative')
        try:
            self.scale=min(3.,max(.4,float(self.common.value('layout/scale',self.settings.value('layout/scale',1.)))))
        except (TypeError,ValueError):
            self.scale=1.
        display_profile.layout_scale=self.scale

    def begin(self):
        if self.editing:
            return
        from chat_ocr import game_rect
        from feature_settings import settings
        snapshot=self.widget.snapshot
        if not snapshot.get('connected') or not snapshot.get('spell_tracking_enabled',True) or not settings().enabled('spell_overlay') or game_rect(True) is None:
            return
        if self.handle:self.handle.hide()
        self.editing = True
        self.widget.setMouseTracking(True)
        self.widget.setCursor(Qt.SizeAllCursor)
        self.widget.clearMask()
        self.widget.setMinimumSize(100, 80)
        self.button.show()
        self.refresh()
        self.widget.show()
        self.widget.raise_()
        self.widget.update()

    def saved_position(self):
        """저장한 자리: 화면 비율 위치가 있으면 지금 화면 크기에 맞춰 계산한다."""
        from PySide6.QtCore import QPoint
        import display_profile
        try:
            fx,fy=(float(v) for v in self.relative)
            x,y,w,h=display_profile.reference_rect()
            return QPoint(round(x+fx*w),round(y+fy*h))
        except (TypeError,ValueError):
            return self.saved

    def save(self):
        import display_profile
        self.saved = self.widget.pos()
        x,y,w,h=display_profile.reference_rect()
        self.relative=[(self.saved.x()-x)/w,(self.saved.y()-y)/h]
        self.common.setValue('layout/relative',self.relative)
        self.common.setValue('layout/scale',self.scale)
        self.common.sync()
        self.settings.setValue('layout/position', self.saved)
        self.settings.setValue('layout/scale', self.scale)
        self.settings.sync()
        self.editing = False
        self.drag = None
        self.widget.setMouseTracking(False)
        self.widget.unsetCursor()
        self.button.hide()
        self.widget.setMinimumSize(1, 1)
        self.refresh()

    def refresh(self):
        from minimal_ui import _resize_to_contents
        _resize_to_contents(self.widget)
        self.button.adjustSize()
        self.button.move(max(0, self.widget.width()-self.button.width()-5), 4)
        self.widget.update()

    def cursor_at(self, point):
        resizing = point.x() >= self.widget.width()-22 and point.y() >= self.widget.height()-22
        self.widget.setCursor(Qt.SizeFDiagCursor if resizing else Qt.SizeAllCursor)
        return resizing

    def eventFilter(self, obj, event):
        kind = event.type()
        if kind == QEvent.MouseButtonPress and self.editing:
            if event.button() == Qt.LeftButton:
                point = event.position().toPoint()
                resizing = self.cursor_at(point)
                self.drag = (resizing, event.globalPosition().toPoint(), self.widget.pos(), self.scale)
            return True
        if kind == QEvent.MouseMove:
            if self.editing and not self.drag:
                self.cursor_at(event.position().toPoint())
            if self.editing and self.drag:
                resize, start, origin, scale = self.drag
                delta = event.globalPosition().toPoint()-start
                if resize:
                    import display_profile
                    self.scale = min(3., max(.4, scale + delta.x()/164))
                    display_profile.layout_scale = self.scale
                    self.refresh()
                else:
                    from minimal_ui import keep_on_screen
                    self.widget.move(keep_on_screen(self.widget,origin+delta))
            return True
        if kind == QEvent.MouseButtonRelease:
            self.drag = None
            if self.editing:
                self.cursor_at(event.position().toPoint())
            return True
        if self.editing and kind in (QEvent.MouseButtonDblClick, QEvent.Wheel, QEvent.ContextMenu):
            return True
        return False

    def paint(self, painter):
        if not self.editing:
            return
        painter.save()
        painter.resetTransform()
        painter.fillRect(self.widget.rect(), QColor(20, 30, 45, 90))
        painter.setPen(QPen(QColor('#77cfff'), 2))
        painter.drawRect(self.widget.rect().adjusted(1,1,-2,-2))
        w, h = self.widget.width(), self.widget.height()
        painter.drawLine(w-18,h-3,w-3,h-18)
        painter.drawLine(w-10,h-3,w-3,h-10)
        painter.restore()


def install(widget):
    widget._layout_editor = LayoutEditor(widget)
    widget._layout_editor.refresh()
