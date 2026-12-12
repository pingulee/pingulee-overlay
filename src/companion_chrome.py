"""접히는 사이드바와 둥근 테두리를 가진 전적 창 프레임."""
from i18n import tr
from PySide6.QtCore import Qt,QObject,QEvent,QPoint,QRectF,QSettings,QSize
from PySide6.QtGui import QPainter,QPainterPath,QPixmap,QIcon,QPen,QRegion
from theme import QColor
from PySide6.QtWidgets import QWidget, QFrame, QLabel, QPushButton, QHBoxLayout, QVBoxLayout


def fluent_icon(name,size=44):
    """League Akari 사이드바와 같은 Fluent UI 아이콘(MIT)을 SVG에서 선명하게 그린다."""
    from PySide6.QtGui import QImageReader
    from overlay_settings_ui import resource_root
    reader=QImageReader(str(resource_root()/'assets/icons/ui'/(name+'.svg')))
    reader.setScaledSize(QSize(size,size))
    image=reader.read()
    if image.isNull():return None
    import theme
    if theme.is_light():
        # 라이트 테마: 밝은 회색 아이콘을 어두운 회색으로 칠한다.
        image=image.convertToFormat(image.Format.Format_ARGB32_Premultiplied)
        painter=QPainter(image);painter.setCompositionMode(QPainter.CompositionMode_SourceIn);painter.fillRect(image.rect(),QColor('#d4d4d8'));painter.end()
    return QIcon(QPixmap.fromImage(image))


def tinted_icon(name,size,color):
    """SVG 아이콘을 원하는 색으로 칠한 그림."""
    icon=fluent_icon(name,size*2)
    if icon is None:return None
    image=icon.pixmap(QSize(size*2,size*2)).toImage()
    painter=QPainter(image);painter.setCompositionMode(QPainter.CompositionMode_SourceIn);painter.fillRect(image.rect(),QColor(color));painter.end()
    pixmap=QPixmap.fromImage(image);pixmap.setDevicePixelRatio(2);return pixmap


def level_avatar(path,xp):
    """Akari 사이드바 프로필: 20px 아이콘 둘레에 24px 경험치 원(아래 45도 비움)."""
    from companion_window import portrait_pixmap
    scale=3;size=24*scale
    icon=portrait_pixmap(path,20*scale)
    image=QPixmap(size,size);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
    if not icon.isNull():painter.drawPixmap(2*scale,2*scale,icon)
    # Akari(Naive UI 다크): 굵기 4/104 = 24px에서 약 1px, 레일 흰색 12%, 채움 info 색 #70c0e8
    stroke=1.0*scale;rect=QRectF(stroke/2,stroke/2,size-stroke,size-stroke)
    # 아래 가운데(270도)를 중심으로 45도를 비우고, 왼쪽 아래 끝에서 시계 방향으로 채운다.
    start=270-22.5;span=-(360-45)
    painter.setPen(QPen(QColor(255,255,255,31),stroke,Qt.SolidLine,Qt.RoundCap));painter.drawArc(rect,round(start*16),round(span*16))
    fill=max(0.0,min(1.0,float(xp or 0)))
    if fill>0:
        painter.setPen(QPen(QColor('#70c0e8'),stroke,Qt.SolidLine,Qt.RoundCap));painter.drawArc(rect,round(start*16),round(span*fill*16))
    painter.end();image.setDevicePixelRatio(scale)
    return image


HEADER_ICON_COLOR='#c4c6ce'
HEADER_ICON_SIZE=16


class HoverIconButton(QPushButton):
    """마우스를 올리면 아이콘이 왼쪽으로 살짝 기우는 버튼 (애니메이션 설정을 끄면 움직이지 않음)."""
    def __init__(self,*args):
        super().__init__(*args);self._lift=0.0;self._animation=None

    def _animate(self,target):
        import app_settings
        from PySide6.QtCore import QVariantAnimation,QEasingCurve
        if not app_settings.get('animations'):
            self._lift=0.0;self.update();return
        if self._animation is not None:self._animation.stop()
        animation=QVariantAnimation(self);animation.setStartValue(self._lift);animation.setEndValue(float(target))
        animation.setDuration(160);animation.setEasingCurve(QEasingCurve.OutCubic)
        animation.valueChanged.connect(self._set_lift);animation.start();self._animation=animation

    def _set_lift(self,value):
        self._lift=float(value);self.update()

    def enterEvent(self,event):
        super().enterEvent(event);self._animate(1)

    def leaveEvent(self,event):
        super().leaveEvent(event);self._animate(0)

    def paintEvent(self,event):
        from PySide6.QtWidgets import QStyleOptionButton,QStyle
        icon=QIcon(self.icon())  # option.icon은 아래에서 비우므로 따로 복사해 둔다
        option=QStyleOptionButton();self.initStyleOption(option);option.icon=QIcon();option.text=''
        painter=QPainter(self);self.style().drawControl(QStyle.CE_PushButton,option,painter,self)
        if icon.isNull():painter.end();return
        size=self.iconSize()
        width=size.width();height=size.height()
        painter.setRenderHint(QPainter.SmoothPixmapTransform)
        pixmap=icon.pixmap(size,self.devicePixelRatioF())
        painter.setOpacity(.82+.18*self._lift)
        # 가운데를 축으로 왼쪽(반시계)으로 최대 14도 기운다.
        painter.translate(self.width()/2,self.height()/2)
        painter.rotate(-14*self._lift)
        painter.drawPixmap(QRectF(-width/2,-height/2,width,height),pixmap,QRectF(pixmap.rect()));painter.end()


def window_glyph(name):
    """창 버튼도 머리글 아이콘과 같은 Lucide 아이콘 묶음(같은 선 굵기·크기·색)."""
    pixmap=tinted_icon({'minimize':'lucide_minus','maximize':'lucide_square','close':'lucide_x'}[name],HEADER_ICON_SIZE,HEADER_ICON_COLOR)
    return QIcon(pixmap) if pixmap is not None else QIcon()


def symbol(name):
    if name in ('minimize','maximize','close'):return window_glyph(name)
    if name in ('game','settings'):
        icon=fluent_icon({'game':'games_24_filled','settings':'settings_28_filled'}[name])
        if icon is not None:return icon
    image=QPixmap(20,20);image.fill(Qt.transparent)
    painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
    painter.setPen(QPen(QColor('#c4c6ce'),1.5));painter.setBrush(Qt.NoBrush)
    if name=='game':
        painter.drawRoundedRect(QRectF(2,6,16,10),4,4)
        painter.drawLine(5,11,10,11);painter.drawLine(7,9,7,13)
        painter.drawEllipse(QRectF(13,9,1,1));painter.drawEllipse(QRectF(15,12,1,1))
    elif name=='settings':
        painter.drawEllipse(QRectF(5,5,10,10));painter.drawEllipse(QRectF(8,8,4,4))
        for a,b in (((10,1),(10,5)),((10,15),(10,19)),((1,10),(5,10)),((15,10),(19,10)),((3,3),(6,6)),((14,14),(17,17)),((3,17),(6,14)),((14,6),(17,3))):painter.drawLine(QPoint(*a),QPoint(*b))
    elif name=='minimize':painter.drawLine(5,10,15,10)
    elif name=='maximize':painter.drawRect(QRectF(5,5,10,10))
    elif name=='close':painter.drawLine(5,5,15,15);painter.drawLine(15,5,5,15)
    painter.end();return QIcon(image)


FONT_FAMILY='"Pretendard","Malgun Gothic"'


def load_fonts():
    """Blitz·Akari처럼 한글·영문을 한 글꼴(Pretendard)로. 로고 글자만 Comfortaa."""
    import os,pathlib
    from PySide6.QtGui import QFontDatabase
    from overlay_settings_ui import resource_root
    for path in (resource_root()/'assets/fonts/Pretendard-Regular.ttf',resource_root()/'assets/fonts/Pretendard-SemiBold.ttf',resource_root()/'assets/fonts/Pretendard-Bold.ttf',resource_root()/'assets/fonts/Comfortaa-Regular.ttf',resource_root()/'assets/fonts/Comfortaa-Bold.ttf',pathlib.Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts/malgun.ttf',pathlib.Path(os.environ.get('WINDIR','C:/Windows'))/'Fonts/malgunbd.ttf'):
        if path.is_file():QFontDatabase.addApplicationFont(str(path))


class TitleBar(QWidget):
    def __init__(self,window,holder=None):
        super().__init__();self.window=window;self.holder=holder;self.setFixedHeight(40)
        line=QHBoxLayout(self);line.setContentsMargins(24,8,0,0);line.setSpacing(2)
        # Akari: 제목 앞에 현재 모드의 지도 아이콘 18px, 오른쪽 여백 4px
        self.map_icon=QLabel();self.map_icon.setFixedSize(22,18);self.map_icon.hide();self.map_icon_path=None;line.addWidget(self.map_icon)
        self.title=QLabel('');self.title.setObjectName('windowCaption');line.addWidget(self.title,1)
        # 창 버튼은 내용 여백과 상관없이 창 오른쪽 위 끝에 붙인다.
        self.controls=QWidget(window);self.controls.setObjectName('windowControls')
        buttons=QHBoxLayout(self.controls);buttons.setContentsMargins(0,0,0,0);buttons.setSpacing(0)
        for name,label,callback in (('minimize',tr('Minimize'),window.showMinimized),('maximize',tr('Maximize'),self.maximize),('close',tr('Close'),window.close)):
            button=QPushButton();button.setObjectName('closeControl' if name=='close' else 'windowControl');button.setIcon(symbol(name));button.setIconSize(QSize(HEADER_ICON_SIZE,HEADER_ICON_SIZE));button.setFixedSize(46,36)
            button.setAccessibleName(label);button.setToolTip(label);button.clicked.connect(callback);buttons.addWidget(button)
        self.controls.adjustSize();self.place_controls()

    def set_map_icon(self,path):
        if path==self.map_icon_path:return
        self.map_icon_path=path
        pixmap=QPixmap()
        if path:
            from PySide6.QtGui import QImageReader
            reader=QImageReader(path);ratio=max(1.0,self.devicePixelRatioF());reader.setScaledSize(QSize(round(18*ratio),round(18*ratio)))
            image=reader.read()
            if not image.isNull():pixmap=QPixmap.fromImage(image);pixmap.setDevicePixelRatio(ratio)
        if pixmap.isNull():self.map_icon.clear();self.map_icon.hide();return
        canvas=QPixmap(round(22*pixmap.devicePixelRatio()),round(18*pixmap.devicePixelRatio()));canvas.fill(Qt.transparent);canvas.setDevicePixelRatio(pixmap.devicePixelRatio())
        painter=QPainter(canvas);painter.setRenderHint(QPainter.SmoothPixmapTransform);painter.drawPixmap(0,0,pixmap);painter.end()
        self.map_icon.setPixmap(canvas);self.map_icon.show()

    def place_controls(self):
        inset=0 if self.window.isMaximized() else 1
        self.controls.move(self.window.width()-self.controls.width()-inset,inset);self.controls.raise_();self.controls.show()

    def setVisible(self,visible):
        # 제목 줄을 숨겨도 창 버튼(창에 직접 붙어 있음)은 그대로 둔다.
        super().setVisible(visible)

    def maximize(self):
        if self.window.isMaximized():self.window.showNormal()
        else:self.window.showMaximized()



class LogoText(QWidget):
    """Akari 로고 글씨(Comfortaa 14px 굵게)를 직접 그린다. 버튼 글씨로 그리면 굵기가 제대로 안 나온다."""
    def __init__(self,parent,text,size=14):
        super().__init__(parent);self.text=text;self.size=size;self.setAttribute(Qt.WA_TransparentForMouseEvents)

    def paintEvent(self,event):
        from PySide6.QtGui import QFont
        painter=QPainter(self);painter.setRenderHint(QPainter.TextAntialiasing)
        from PySide6.QtGui import QFontMetricsF
        from PySide6.QtCore import QPointF
        painter.setRenderHint(QPainter.Antialiasing)
        font=QFont('Comfortaa');font.setPixelSize(self.size);font.setWeight(QFont.Bold)
        # Akari(브라우저)의 굵게 그리기처럼 글자 외곽을 0.5px 두껍게 한다.
        metrics=QFontMetricsF(font);baseline=(self.height()+metrics.ascent()-metrics.descent())/2
        path=QPainterPath();path.addText(QPointF(0,baseline),font,self.text)
        painter.setPen(QPen(QColor('#ffffff'),.5,Qt.SolidLine,Qt.RoundCap,Qt.RoundJoin));painter.setBrush(QColor('#ffffff'))
        painter.drawPath(path);painter.end()


class ExpandLine(QWidget):
    def __init__(self,parent,on_click):
        super().__init__(parent);self.on_click=on_click;self.hover=False;self.alpha=0.0
        self.setCursor(Qt.SizeHorCursor);self.setAttribute(Qt.WA_Hover,True);self.setToolTip(tr('Collapse / Expand sidebar'))
        from PySide6.QtCore import QVariantAnimation
        self.fade=QVariantAnimation(self);self.fade.setDuration(400)
        self.fade.valueChanged.connect(self.set_alpha)

    def set_alpha(self,value):self.alpha=float(value);self.update()

    def fade_to(self,target):
        import app_settings
        if not app_settings.get('animations'):
            self.fade.stop();self.set_alpha(target);return
        self.fade.stop();self.fade.setStartValue(self.alpha);self.fade.setEndValue(float(target))
        self.fade.setDuration(int(400*abs(target-self.alpha)) or 1);self.fade.start()

    def enterEvent(self,event):self.hover=True;self.fade_to(1.0)
    def leaveEvent(self,event):self.hover=False;self.fade_to(0.0)

    def mousePressEvent(self,event):
        if event.button()==Qt.LeftButton:self.on_click()

    def paintEvent(self,event):
        if self.alpha<=0:return
        color=QColor('#8b5cf6');color.setAlphaF(self.alpha)
        painter=QPainter(self);painter.fillRect(QRectF(self.width()/2-1,0,2,self.height()),color);painter.end()




class HoverTip(QWidget):
    """버튼에 마우스를 올리면 바로 아래에 뜨는 검은 둥근 말풍선 (흰 글씨)."""
    def __init__(self):
        super().__init__(None,Qt.ToolTip|Qt.FramelessWindowHint|Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground,True);self.setAttribute(Qt.WA_ShowWithoutActivating,True)
        self.setAttribute(Qt.WA_TransparentForMouseEvents,True)
        self.text=''
        from PySide6.QtGui import QFont
        self.font_=QFont(self.font());self.font_.setPixelSize(13);self.font_.setWeight(QFont.DemiBold)

    def show_below(self,button,text):
        from PySide6.QtGui import QFontMetrics
        self.text=text;metrics=QFontMetrics(self.font_)
        self.resize(metrics.horizontalAdvance(text)+24,metrics.height()+14)
        below=button.mapToGlobal(QPoint(button.width()//2,button.height()+6))
        self.move(below.x()-self.width()//2,below.y());self.show();self.raise_();self.update()

    def paintEvent(self,event):
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        painter.setPen(Qt.NoPen);painter.setBrush(QColor(0,0,0,235))
        painter.drawRoundedRect(QRectF(self.rect()),7,7)
        painter.setPen(QColor('#ffffff'));painter.setFont(self.font_)
        painter.drawText(self.rect(),Qt.AlignCenter,self.text);painter.end()


class HoverTipFilter(QObject):
    """버튼 위에 0.3초 머물면 말풍선을 띄우고, 벗어나거나 누르면 숨긴다. 글은 버튼의 'hoverTip' 속성."""
    def __init__(self,parent):
        super().__init__(parent);self.tip=HoverTip();self.target=None
        from PySide6.QtCore import QTimer
        self.timer=QTimer(self);self.timer.setSingleShot(True);self.timer.setInterval(300);self.timer.timeout.connect(self.show_tip)

    def show_tip(self):
        if self.target is not None and self.target.underMouse() and self.target.property('hoverTip'):
            self.tip.show_below(self.target,self.target.property('hoverTip'))

    def eventFilter(self,obj,event):
        kind=event.type()
        if kind==QEvent.Enter:self.target=obj;self.timer.start()
        elif kind in (QEvent.Leave,QEvent.MouseButtonPress,QEvent.Hide):self.timer.stop();self.tip.hide()
        return False


ACCENT='#8b5cf6'


class _BorderOverlay(QWidget):
    """창 테두리만 그리는 투명 덮개. 자식 위젯들 위에 올라가 모서리의 둥근 테두리가 가려지지 않게 한다."""
    def __init__(self,parent):
        super().__init__(parent)
        self.setAttribute(Qt.WA_TransparentForMouseEvents,True)
        self.setAttribute(Qt.WA_NoSystemBackground,True)
        self.setAttribute(Qt.WA_TranslucentBackground,True)

    def paintEvent(self,event):
        if self.window().isMaximized():return
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        rect=QRectF(self.rect()).adjusted(1,1,-1,-1)
        path=QPainterPath();path.addRoundedRect(rect,ShellFrame.RADIUS,ShellFrame.RADIUS)
        painter.setPen(QPen(QColor(255,255,255,40),2));painter.drawPath(path);painter.end()


class ShellFrame(QFrame):
    """창 바탕을 칠하고, 둥근 모양으로 창을 잘라낸다(마스크). 테두리는 자식들 위의 덮개가 그린다."""
    RADIUS=12

    def __init__(self,*args):
        super().__init__(*args)
        self._border=_BorderOverlay(self)

    def _apply_mask(self):
        from PySide6.QtGui import QRegion,QPainterPath as _PP
        from PySide6.QtCore import QRectF as _RF
        if self.window().isMaximized():
            self.clearMask()
        else:
            path=_PP();path.addRoundedRect(_RF(self.rect()),self.RADIUS,self.RADIUS)
            self.setMask(QRegion(path.toFillPolygon().toPolygon()))

    def resizeEvent(self,event):
        super().resizeEvent(event)
        self._border.setGeometry(self.rect());self._border.raise_()
        self._apply_mask()

    def paintEvent(self,event):
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        rect=QRectF(self.rect())
        painter.fillRect(rect,QColor('#141416'))
        # 위쪽 머리글 바탕
        header=getattr(self,'header',None)
        if header is not None and header.isVisible():
            painter.fillRect(QRectF(0,0,self.width(),header.geometry().bottom()+1),QColor('#101012'))
        painter.end()


def disable_native_corners(window):
    """Windows 11이 프레임 없는 창에 따로 그리는 둥근 모서리·테두리를 끈다 (우리 테두리와 겹쳐 이상하게 보임)."""
    import sys
    if sys.platform!='win32':return
    try:
        import ctypes
        hwnd=int(window.winId());dwm=ctypes.windll.dwmapi
        value=ctypes.c_int(1)  # DWMWCP_DONOTROUND
        dwm.DwmSetWindowAttribute(hwnd,33,ctypes.byref(value),ctypes.sizeof(value))
        color=ctypes.c_uint(0xFFFFFFFE)  # DWMWA_COLOR_NONE
        dwm.DwmSetWindowAttribute(hwnd,34,ctypes.byref(color),ctypes.sizeof(color))
    except Exception:
        pass


class GlowTab(QPushButton):
    """가로 탭 한 칸. 지금 보는 탭은 흰 글씨, 아래 보라 줄, 줄에서 위로 퍼지는 보라 빛."""
    def __init__(self,text='',object_name='topTab',inset=0):
        super().__init__(text);self.setObjectName(object_name);self.setCursor(Qt.PointingHandCursor);self.setProperty('active',False)
        self.inset=inset  # 스타일시트 오른쪽 여백(줄·빛을 글자 폭에만 그리기 위해)

    BAR_WIDTH=24.0
    BAR_HEIGHT=4.0

    def set_active(self,active):
        self.setProperty('active',bool(active));self.style().unpolish(self);self.style().polish(self);self.update()

    def paintEvent(self,event):
        super().paintEvent(event)
        if not self.property('active'):return
        from PySide6.QtGui import QRadialGradient
        width=self.width()-self.inset;height=self.height()
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        # 줄 바로 위에만 납작한 타원으로 짧게 번지는 빛. 가장자리는 완전히 투명해 사각형이 보이지 않는다.
        # 줄은 글자 가운데에 짧게
        line=min(width-8.0,self.BAR_WIDTH)  # Blitz처럼 글자 길이와 상관없이 항상 같은 길이
        left=(width-line)/2
        reach=min(12.0,height*0.4);half=line/2
        painter.save();painter.translate(width/2,height);painter.scale(1,reach/half)
        glow=QRadialGradient(0,0,half)
        color=QColor(ACCENT);color.setAlpha(120);glow.setColorAt(0,color)
        color.setAlpha(40);glow.setColorAt(.6,color)
        color.setAlpha(0);glow.setColorAt(1,color)
        painter.fillRect(QRectF(-half,-half,line,half),glow);painter.restore()
        # 아래에서 솟아오른 탭 표시: 위 모서리만 둥글고 아래는 바닥에 붙는다 (아래로 넘친 부분은 위젯 밖이라 잘림)
        bar=QPainterPath();bar.addRoundedRect(QRectF(left,height-self.BAR_HEIGHT,line,self.BAR_HEIGHT*2),2,2)
        painter.fillPath(bar,QColor(ACCENT));painter.end()


class NavTab(GlowTab):
    """Blitz 위쪽 가로 메뉴 한 칸."""
    def __init__(self,callback):
        super().__init__();self.clicked.connect(callback)


class WindowChrome(QObject):
    """Blitz처럼 위쪽 두 줄: 1줄 로고·버전·언어·GitHub·테마·창 버튼, 2줄 내 프로필과 가로 메뉴."""
    def __init__(self,window):
        super().__init__(window);self.window=window
        self.settings=QSettings(QSettings.defaultFormat(),QSettings.UserScope,'pingulee','dashboard')
        self.collapsed=False
        window.setWindowFlags(Qt.Window|Qt.FramelessWindowHint)
        window.setAttribute(Qt.WA_TranslucentBackground,True)
        central=window.takeCentralWidget()
        shell=ShellFrame();shell.setObjectName('appShell')
        wrapper=QVBoxLayout(shell);wrapper.setContentsMargins(2,2,2,2);wrapper.setSpacing(0)
        self.header=self.build_header();wrapper.addWidget(self.header);shell.header=self.header
        line=QFrame();line.setObjectName('headerLine');wrapper.addWidget(line)
        wrapper.addWidget(central)
        window.setCentralWidget(shell)
        # 예전 왼쪽 사이드바는 쓰지 않는다.
        sidebar=central.layout().itemAt(0).widget();self.sidebar=sidebar;sidebar.setFixedWidth(0);sidebar.hide()
        content=central.layout().itemAt(1).widget()
        # 진행 중인 게임 제목(지도 그림 + 모드 이름)은 본문 맨 위 한 줄로 둔다.
        self.titlebar=TitleBar(window,self.controls_holder);content.layout().insertWidget(0,self.titlebar)
        window.setStyleSheet(window.styleSheet()+'''
          QFrame#appShell {background:transparent;border:0;}
          QWidget#topHeader {background:transparent;}
          QWidget#topHeader QWidget {background:transparent;}
          QFrame#headerLine {background:#232327;max-height:1px;min-height:1px;border:0;}
          QLabel#windowCaption {font-size:14px;font-weight:700;color:#ffffff;}
          QLabel#versionText {color:rgba(255,255,255,0.5);font-size:11px;font-weight:600;}
          QWidget#windowControls {background:transparent;}
          QPushButton#windowControl,QPushButton#closeControl {padding:0;background:transparent;border:0;border-radius:0;text-align:center;}
          QPushButton#windowControl:hover {background:#2e2f36;}
          QPushButton#closeControl:hover {background:#c42b1c;border-top-right-radius:12px;}
          QPushButton#accountChip {background:transparent;border:0;border-radius:6px;padding:0;text-align:left;}
          QPushButton#accountChip:hover {background:rgba(255,255,255,0.08);}
          QLabel#accountChipName {background:transparent;color:#c4c6ce;font-size:13px;font-weight:600;}
          QPushButton#headerIcon {padding:0;background:transparent;border:0;border-radius:6px;text-align:center;}
          QPushButton#headerIcon:hover {background:#26272d;}
          QPushButton#topTab {background:transparent;border:0;border-radius:0;padding:0 14px;color:rgba(255,255,255,0.7);font-size:14px;font-weight:500;text-align:center;min-height:40px;max-height:40px;}
          QPushButton#topTab:hover {color:#ffffff;background:transparent;}
          QPushButton#topTab[active="true"] {color:#ffffff;}
          QPushButton#topTab:disabled {color:rgba(255,255,255,0.28);}
          QWidget#profileRow {background:transparent;border-radius:6px;}
          QWidget#profileRow:hover {background:#1d1e23;}
          QLabel#accountName {font-size:13px;color:#ffffff;}
          QMenu {background:#1f1f24;color:#e8e8ec;border:1px solid #33343b;border-radius:8px;padding:4px;}
          QMenu::item {padding:6px 22px 6px 22px;border-radius:5px;}
          QMenu::item:selected {background:#2c2d34;}
          QMenu::item:disabled {color:rgba(255,255,255,0.35);}
        ''')
        self.connection=None;self.set_connection(None)
        self.apply_labels();self.set_active('ongoing')
        shell.installEventFilter(self);window.installEventFilter(self)

    # ---------- 위쪽 머리글 ----------
    def build_header(self):
        from overlay_settings_ui import resource_root
        header=QWidget();header.setObjectName('topHeader')
        rows=QVBoxLayout(header);rows.setContentsMargins(0,0,0,0);rows.setSpacing(0)
        # 1줄: 로고·버전 … 언어·GitHub·테마 (창 버튼 자리는 비워 둔다)
        first=QWidget();first.setFixedHeight(40)
        top=QHBoxLayout(first);top.setContentsMargins(14,0,0,0);top.setSpacing(8)
        self.logo=QLabel();self.logo.setFixedSize(26,26)
        image=QPixmap(str(resource_root()/'assets/pingulee.png'))
        if not image.isNull():
            image=image.scaled(52,52,Qt.KeepAspectRatio,Qt.SmoothTransformation);image.setDevicePixelRatio(2);self.logo.setPixmap(image)
        top.addWidget(self.logo)
        holder=QWidget();holder.setFixedSize(84,40);self.logo_text=LogoText(holder,'pingulee',18);self.logo_text.setGeometry(0,0,84,40);top.addWidget(holder)
        try:
            from version import LOCAL_VERSION
            version='v'+LOCAL_VERSION.split('-')[0]
        except Exception:
            version=''
        self.version=QLabel(version);self.version.setObjectName('versionText');top.addWidget(self.version)
        top.addStretch(1)
        self.account_chip=QPushButton();self.account_chip.setObjectName('accountChip');self.account_chip.setCursor(Qt.PointingHandCursor)
        self.account_chip.setFixedHeight(32);self.account_chip.clicked.connect(lambda:self.window.open_settings('account'))
        chip=QHBoxLayout(self.account_chip);chip.setContentsMargins(6,0,10,0);chip.setSpacing(6)
        self.account_avatar=QLabel();self.account_avatar.setFixedSize(20,20);self.account_avatar.setAlignment(Qt.AlignCenter);self.account_avatar.setAttribute(Qt.WA_TransparentForMouseEvents,True)
        self.account_label=QLabel();self.account_label.setObjectName('accountChipName');self.account_label.setAttribute(Qt.WA_TransparentForMouseEvents,True)
        chip.addWidget(self.account_avatar,0,Qt.AlignVCenter);chip.addWidget(self.account_label,0,Qt.AlignVCenter);top.addWidget(self.account_chip)
        if not hasattr(self,'hover_tips'):self.hover_tips=HoverTipFilter(self)
        self.account_chip.installEventFilter(self.hover_tips)
        top.addSpacing(4)
        self.notes_button=self.header_button('lucide_file-text',self.open_patch_notes);top.addWidget(self.notes_button)
        top.addSpacing(8)
        self.controls_holder=QWidget();self.controls_holder.setFixedSize(46*3,40);top.addWidget(self.controls_holder)
        rows.addWidget(first)
        # 2줄: 전적 · 진행 중인 게임 · 설정 (오버레이 설정은 설정 패널 안에)
        second=QWidget();second.setFixedHeight(42)
        nav=QHBoxLayout(second);nav.setContentsMargins(10,0,14,0);nav.setSpacing(0)
        self.profile=QWidget();self.profile.setObjectName('profileRow');self.profile.setFixedHeight(32);self.profile.setAttribute(Qt.WA_StyledBackground,True)
        row=QHBoxLayout(self.profile);row.setContentsMargins(6,0,10,0);row.setSpacing(6)
        self.avatar=QLabel();self.avatar.setFixedSize(24,24);self.avatar.setAlignment(Qt.AlignCenter);row.addWidget(self.avatar)
        self.account=QLabel('');self.account.setObjectName('accountName');self.account.setTextFormat(Qt.RichText);row.addWidget(self.account)
        self.profile.setCursor(Qt.PointingHandCursor);self.profile.installEventFilter(self)
        # 예전 연결 상태(프로필/Not Connected) 표시는 쓰지 않는다. 다른 코드가 참조하므로 위젯만 숨겨 둔다.
        self.profile.hide();nav.addSpacing(4)
        self.history=NavTab(lambda:self.window.show_page('history'));nav.addWidget(self.history)
        self.ongoing=NavTab(lambda:self.window.show_page('ongoing'));nav.addWidget(self.ongoing)
        self.ongoing.setEnabled(False)  # 진행 중인 게임이 잡히기 전에는 Akari처럼 비활성화
        self.preferences=NavTab(lambda:self.window.open_settings('app'));nav.addWidget(self.preferences)
        nav.addStretch(1)
        rows.addWidget(second)
        return header

    def header_button(self,icon_name,callback):
        button=HoverIconButton();button.setObjectName('headerIcon');button.setFixedSize(32,32);button.setCursor(Qt.PointingHandCursor)
        pixmap=tinted_icon(icon_name,HEADER_ICON_SIZE,HEADER_ICON_COLOR)
        if pixmap is not None:button.setIcon(QIcon(pixmap));button.setIconSize(QSize(HEADER_ICON_SIZE,HEADER_ICON_SIZE))
        if not hasattr(self,'hover_tips'):self.hover_tips=HoverTipFilter(self)
        button.installEventFilter(self.hover_tips)
        button.clicked.connect(callback);return button

    def refresh_account(self):
        """Discord에 로그인했으면 아바타와 이름, 아니면 펭귄과 '로그인'."""
        import discord_auth
        profile=discord_auth.load_profile()
        if not (profile and profile.get('avatar')):
            # 로그인 전은 Blitz처럼 회색 사람 아이콘 + '로그인' (아바타 없는 계정은 Discord 기본 아바타)
            if profile:
                self.account_avatar.setPixmap(discord_auth.default_avatar(20))
            else:
                pixmap=tinted_icon('lucide_circle-user-round',HEADER_ICON_SIZE,HEADER_ICON_COLOR)
                self.account_avatar.setPixmap(pixmap if pixmap is not None else QPixmap())
            self.finish_account_chip(profile);return
        path=profile['avatar']
        source=QPixmap(path);size=20;ratio=2
        canvas=QPixmap(size*ratio,size*ratio);canvas.fill(Qt.transparent);canvas.setDevicePixelRatio(ratio)
        painter=QPainter(canvas);painter.setRenderHint(QPainter.Antialiasing);painter.setRenderHint(QPainter.SmoothPixmapTransform)
        clip=QPainterPath();clip.addEllipse(QRectF(0,0,size,size));painter.fillPath(clip,QColor('#2a2d35'));painter.setClipPath(clip)
        if not source.isNull():
            inset=0 if profile and profile.get('avatar') else 3
            painter.drawPixmap(QRectF(inset,inset,size-2*inset,size-2*inset),source,QRectF(source.rect()))
        painter.end();self.account_avatar.setPixmap(canvas)
        self.finish_account_chip(profile)

    def finish_account_chip(self,profile):
        self.account_label.setText(profile['name'] if profile else tr('Sign in'))
        self.account_label.adjustSize()
        self.account_chip.setFixedWidth(6+20+6+self.account_label.sizeHint().width()+12)
        self.account_chip.setProperty('hoverTip',tr('Account - Settings') if profile else tr('Sign in with Discord'))

    def open_patch_notes(self):
        """링크를 열지 않고 Blitz처럼 창 안에 패치노트를 띄운다."""
        panel=getattr(self,'changelog_panel',None)
        if panel is None:
            from changelog_panel import ChangelogPanel
            panel=self.changelog_panel=ChangelogPanel(self.window.centralWidget())
        panel.open()

    def change_theme(self,code):
        import app_settings,theme
        if code==app_settings.get('theme'):return
        app_settings.set('theme',code)
        theme.refresh();self.refresh_icons();self.apply_labels()
        if hasattr(self.window,'apply_theme'):self.window.apply_theme()

    def refresh_icons(self):
        """아이콘은 그릴 때 색이 정해지므로 테마가 바뀌면 다시 만든다."""
        for button,name in ((self.notes_button,'lucide_file-text'),):
            pixmap=tinted_icon(name,HEADER_ICON_SIZE,HEADER_ICON_COLOR)
            if pixmap is not None:button.setIcon(QIcon(pixmap))
        self.refresh_account()
        for button,name in zip(self.titlebar.controls.findChildren(QPushButton),('minimize','maximize','close')):button.setIcon(symbol(name))
        if self.connection is not None:
            self.avatar_key=None;self.set_connection(self.connection)

    # ---------- 프로필 ----------
    def open_connection(self):
        from client_connection import ConnectionPopup
        feed=getattr(self.window,'feed',None)
        if feed is None:return
        ConnectionPopup(self.window,feed.client,self.connection).show_beside(self.profile)

    def set_connection(self,connection):
        """연결되면 내 프로필, 아니면 플러그 아이콘과 Not Connected."""
        self.connection=connection
        if (connection or {}).get('state')=='connected':
            self.set_profile((connection or {}).get('me'));return
        self.account_name=None;self.history.setIcon(QIcon());self.history_icon_path=None
        self.account_html='<span style="color:rgba(255,255,255,0.6)">'+tr('Not Connected')+'</span>'
        self.profile.setToolTip(tr('Not Connected'));self.icon_path=None;self.avatar_key=None
        icon=fluent_icon('plug_disconnected_20_filled',60)
        if icon is not None:self.avatar.setPixmap(icon.pixmap(QSize(16,16)))
        self.apply_labels()

    def set_profile(self,me):
        name=(me or {}).get('name')
        if not name:return
        tag=(me or {}).get('tag')
        self.account_name=name+('#'+tag if tag else '')
        from html import escape
        self.account_html='<b>'+escape(name)+'</b>'+('<span style="color:rgba(255,255,255,0.6)">#'+escape(tag)+'</span>' if tag else '')
        self.profile.setToolTip(name+('#'+tag if tag else ''))
        icon=(me or {}).get('icon')
        level=(me or {}).get('level');xp=(me or {}).get('xp') or 0
        if level:self.profile.setToolTip(self.profile.toolTip()+'\nLv. '+str(level))
        key=(icon,round(xp,3))
        if icon and key!=getattr(self,'avatar_key',None):
            pixmap=level_avatar(icon,xp)
            if not pixmap.isNull():self.avatar.setPixmap(pixmap);self.icon_path=icon;self.avatar_key=key
        # 전적 탭 글자 왼쪽에 내 롤 프로필 아이콘 (둥글게)
        if icon and icon!=getattr(self,'history_icon_path',None):
            from companion_window import portrait_pixmap
            round_icon=portrait_pixmap(icon,40)
            if not round_icon.isNull():
                round_icon.setDevicePixelRatio(2);self.history.setIcon(QIcon(round_icon));self.history.setIconSize(QSize(20,20))
                self.history_icon_path=icon
        self.apply_labels()

    # ---------- 메뉴 ----------
    def set_active(self,page):
        self.history.set_active(page=='history');self.ongoing.set_active(page=='ongoing')

    def set_ongoing_available(self,available):
        """진행 중인 게임이 있을 때만 '진행 중인 게임' 탭을 켠다 (Akari와 같음)."""
        self.ongoing.setEnabled(bool(available))

    def apply_sidebar(self):self.apply_labels()
    def place_expand_line(self):pass

    def apply_labels(self):
        if getattr(self,'account_html','').startswith('<span style="color:rgba(255,255,255,0.6)">'):
            self.account_html='<span style="color:rgba(255,255,255,0.6)">'+tr('Not Connected')+'</span>'
            self.profile.setToolTip(tr('Not Connected'))
        for button,text in ((self.history,'Match History'),(self.ongoing,'Ongoing Game'),(self.preferences,'Settings')):
            button.setText(tr(text));button.setAccessibleName(tr(text))
        # 전적 탭에는 연결된 내 롤 닉네임#태그를 쓴다 (연결 전에는 '전적').
        name=getattr(self,'account_name',None)
        if name:self.history.setText(name);self.history.setToolTip(tr('Match History'))
        # 기본 툴팁 대신 검은 둥근 말풍선(HoverTip)을 쓴다.
        self.refresh_account()
        for button,text in ((self.notes_button,tr('Patch notes')),):
            button.setToolTip('');button.setProperty('hoverTip',text);button.setAccessibleName(text)
        self.account.setText(getattr(self,'account_html',''))

    # ---------- 창 동작 ----------
    def hit_test(self,message):
        """프레임 없는 창에 Windows 기본 제목 줄·크기 조절 동작을 붙인다 (끌기, 화면 가장자리 맞춤, 두 번 클릭 최대화)."""
        import ctypes,ctypes.wintypes as wintypes
        msg=wintypes.MSG.from_address(int(message))
        if msg.message!=0x0084:return None
        x=ctypes.c_short(msg.lParam&0xFFFF).value;y=ctypes.c_short((msg.lParam>>16)&0xFFFF).value
        point=wintypes.POINT(x,y);ctypes.windll.user32.ScreenToClient(wintypes.HWND(msg.hWnd),ctypes.byref(point))
        ratio=self.window.devicePixelRatioF() or 1
        px,py=point.x/ratio,point.y/ratio;w,h=self.window.width(),self.window.height()
        if not self.window.isMaximized():
            edge=6;left,right,top,bottom=px<edge,px>=w-edge,py<edge,py>=h-edge
            for hit,code in (((top and left),13),((top and right),14),((bottom and left),16),((bottom and right),17),(left,10),(right,11),(top,12),(bottom,15)):
                if hit:return code
        # 머리글의 빈 곳은 창 끌기, 버튼·탭·프로필 위는 그대로 누르기
        if py<self.header.height()+1:
            target=self.window.childAt(int(px),int(py))
            while target is not None and target is not self.header:
                if isinstance(target,QPushButton) or target is self.profile or target is self.titlebar.controls:return None
                # 설정 패널이 머리글 위에 떠 있으면 그 안은 그대로 누를 수 있어야 한다.
                if target.objectName()=='settingsPanel':return None
                target=target.parentWidget()
            return 2
        return None

    def eventFilter(self,obj,event):
        if obj is getattr(self,'profile',None):
            if event.type()==QEvent.MouseButtonRelease and event.button()==Qt.LeftButton:
                self.open_connection();return True
            return False
        if obj is self.window and event.type() in (QEvent.Resize,QEvent.Show,QEvent.WindowStateChange):
            self.titlebar.place_controls()
            path=QPainterPath();path.addRoundedRect(QRectF(self.window.rect()),0 if self.window.isMaximized() else 14,0 if self.window.isMaximized() else 14)
            self.window.setMask(QRegion(path.toFillPolygon().toPolygon()))
        if event.type()==QEvent.MouseButtonPress and event.button()==Qt.LeftButton:
            point=self.window.mapFromGlobal(event.globalPosition().toPoint());edges=Qt.Edge(0)
            if point.x()<6:edges|=Qt.LeftEdge
            if point.x()>=self.window.width()-6:edges|=Qt.RightEdge
            if point.y()<6:edges|=Qt.TopEdge
            if point.y()>=self.window.height()-6:edges|=Qt.BottomEdge
            if edges and self.window.windowHandle() and not self.window.isMaximized():
                self.window.windowHandle().startSystemResize(edges);return True
        return False
