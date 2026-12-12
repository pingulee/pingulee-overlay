"""로컬 인벤토리와 화면에서 확인된 정보의 마우스 통과 오버레이."""
import ctypes
import math
import os
import pathlib
import threading
import time
from PySide6.QtCore import QObject, QTimer, Signal, Qt, QRectF
from PySide6.QtGui import QPainter,QColor,QPen,QFont,QPainterPath,QPixmap,QLinearGradient
from PySide6.QtWidgets import QWidget,QApplication
from game_context import map_number,scoreboard_gold,own_trinket
from hud_reader import VisibleTimer,boxes


# Blitz 인게임 화면에서 뽑은 색: 파랑 팀 숫자, 빨강 팀 숫자, 금색 테두리, 마름모 안쪽.
BLUE=QColor('#47B6FE');RED=QColor('#E8423E');GOLD=QColor('#C8AA6E');DIAMOND=QColor('#0C2030')
# 탭 점수판 위치 (1080p 기준, 화면 높이에 비례). 실제 4K 게임 녹화에서 측정한 값이다.
BOARD_TOP=236;FIRST_ROW=346.0;ROW_GAP=76.0  # 4K Tab 화면 실측: 초상화 원 중심


def scoreboard_points(width,height,rows=5):
    """점수판 가운데 구분선 위의 줄별 비교 표시 위치."""
    factor=height/1080
    return [(line_x(width,height),(FIRST_ROW+index*ROW_GAP)*factor) for index in range(rows)]


# 게임의 금색 세로줄은 화면 정가운데보다 살짝 왼쪽에 있다(4K 실측: 1080 기준 약 1.3px).
LINE_SHIFT=-1.3


def line_x(width,height):
    return width/2+LINE_SHIFT*height/1080


def draw_marker(painter,x,y,half,difference,left,right,factor=1):
    """Blitz 마름모: 짙은 회색 테두리, 앞선 팀 색으로 물든 안쪽, 같으면 금색 =."""
    from PySide6.QtGui import QPolygonF
    from PySide6.QtCore import QPointF
    diamond=QPolygonF([QPointF(x,y-half),QPointF(x+half,y),QPointF(x,y+half),QPointF(x-half,y)])
    leader=None if difference==0 else (left if difference>0 else right)
    fill=QColor('#172126') if leader is None else (QColor('#14324D') if leader==BLUE else QColor('#43161D'))
    painter.setPen(QPen(QColor('#353B3C'),max(1.5,half*.15),Qt.SolidLine,Qt.SquareCap,Qt.MiterJoin))
    painter.setBrush(fill);painter.drawPolygon(diamond)
    painter.setPen(Qt.NoPen)
    if leader is None:
        painter.setBrush(GOLD)
        for offset in (-.17,.17):
            painter.drawRect(QRectF(x-half*.36,y+offset*half-half*.065,half*.72,half*.13))
        return
    sign=-1 if difference>0 else 1
    painter.setBrush(leader)
    def triangle(cx,size):
        # Blitz 화살표 비율: 마름모 반폭 대비 폭 0.56, 높이 0.70
        painter.drawPolygon(QPolygonF([QPointF(cx+sign*size*.32,y),QPointF(cx-sign*size*.24,y-size*.35),QPointF(cx-sign*size*.24,y+size*.35)]))
    if abs(difference)>=1000:
        # 1000골드 이상 차이: Blitz처럼 삼각형 두 개를 나란히
        size=half*.8
        for shift in (-.15,.15):triangle(x+shift*half+sign*size*.053,size)
    else:
        # 삼각형 무게중심을 마름모 중앙에 둔다(Blitz처럼 가리키는 쪽 여백이 넓어 보이지 않게).
        triangle(x+sign*half*.053,half)


def bold_font(pixels):
    font=QFont('Segoe UI');font.setBold(True);font.setPixelSize(max(7,round(pixels)));return font


def draw_coin(painter,cx,cy,factor):
    """점수판 골드 표시와 같은 겹친 동전 모양."""
    painter.setPen(QPen(QColor('#D6A85A'),1.3*factor));painter.setBrush(Qt.NoBrush)
    painter.drawEllipse(QRectF(cx-6*factor,cy-1*factor,8*factor,5.5*factor))
    painter.setPen(Qt.NoPen);painter.setBrush(QColor('#D6A85A'))
    painter.drawEllipse(QRectF(cx-3*factor,cy-4.5*factor,8.5*factor,6*factor))


def draw_scoreboard_gold(painter,board,width,height):
    """Blitz와 같은 크기·위치 (1080p 기준 값, 사용자 Blitz 스크린샷에서 측정)."""
    factor=height/1080
    # 색은 진영이 아니라 유불리: 내 팀이 앞서면 파랑, 뒤지면 빨강. 화살표는 앞선 쪽(점수판 왼쪽/오른쪽)을 가리킨다.
    mine_left=board.get('own_side',board.get('left_side'))==board.get('left_side','ORDER')
    left=BLUE if mine_left else RED
    right=RED if mine_left else BLUE
    for (x,y),row in zip(scoreboard_points(width,height,len(board['rows'])),board['rows']):
        if row is None:continue
        marker_y=y-6*factor
        draw_marker(painter,x,marker_y,14.5*factor,row['difference'],left,right,factor)
        if row['difference']:
            draw_difference(painter,x,marker_y+18*factor,abs(row['difference']),left if row['difference']>0 else right,10.5*factor,factor)
    totals=board.get('totals')
    if totals:
        cx=line_x(width,height);cy=BOARD_TOP*factor;diamond=18.5*factor
        rect=QRectF(cx-90*factor,cy-9.5*factor,180*factor,19*factor)
        painter.setPen(QPen(GOLD,1.3*factor));painter.setBrush(QColor(22,38,40,240));painter.drawRect(rect)
        font=bold_font(12.5*factor);painter.setFont(font)
        from PySide6.QtGui import QFontMetricsF
        metrics=QFontMetricsF(font);coin=9*factor;gap=4*factor
        # 마름모 양옆 칸 각각의 정가운데에 [동전 + 숫자] 묶음을 놓는다.
        for start,end,value,color in ((rect.left(),cx-diamond*.75,totals['left'],left),(cx+diamond*.75,rect.right(),totals['right'],right)):
            text=str(value);width_text=metrics.horizontalAdvance(text)
            group=coin+gap+width_text;x0=(start+end)/2-group/2
            draw_coin(painter,x0+coin/2+1.5*factor,cy,factor)
            painter.setPen(color);painter.drawText(QRectF(x0+coin+gap,rect.y(),width_text+2,rect.height()),Qt.AlignVCenter|Qt.AlignLeft,text)
        draw_marker(painter,cx,cy,diamond,totals['difference'],left,right,factor)
        if totals['difference']:
            draw_difference(painter,cx,cy+13*factor,abs(totals['difference']),left if totals['difference']>0 else right,11.5*factor,factor)


def draw_difference(painter,cx,cy,value,color,size,factor):
    """차이 숫자: Blitz처럼 어두운 바탕 위에 가로·세로 가운데 정렬."""
    from PySide6.QtGui import QFontMetricsF
    font=bold_font(size);painter.setFont(font)
    text=str(value);metrics=QFontMetricsF(font)
    w=metrics.horizontalAdvance(text)+6*factor;h=metrics.height()
    box=QRectF(cx-w/2,cy-h/2,w,h)
    painter.setPen(Qt.NoPen);painter.setBrush(QColor(8,16,20,215));painter.drawRoundedRect(box,2*factor,2*factor)
    painter.setPen(color);painter.drawText(box,Qt.AlignCenter,text)


def draw_augment_tier(painter,rect,entry,champion_id='',factor=1):
    """Blitz 미리보기처럼 어두운 패널과 방패 모양 등급 배지를 그린다."""
    painter.setPen(Qt.NoPen);painter.setBrush(QColor(12,13,19,235));painter.drawRoundedRect(rect,4*factor,4*factor)
    painter.setPen(QColor('#EEEFF3'));painter.setFont(QFont('Segoe UI',max(8,round(10*factor)),QFont.Bold))
    label=champion_id.upper() if champion_id else entry.get('name','')
    painter.drawText(rect.adjusted(8*factor,5*factor,-8*factor,-rect.height()+29*factor),Qt.AlignCenter,label)
    tier=entry.get('tier')
    if isinstance(tier,int):
        color=QColor({0:'#FFCE50',1:'#F8BC36',2:'#C5CDE0',3:'#CB9B76',4:'#A18BBF',5:'#8995A5'}.get(tier,'#BCC5D4'))
        center=rect.center().x()+20*factor;top=rect.y()+34*factor;w=22*factor;h=28*factor
        shield=QPainterPath();shield.moveTo(center-w/2,top+3*factor);shield.lineTo(center,top);shield.lineTo(center+w/2,top+3*factor)
        shield.lineTo(center+w/2,top+h*.67);shield.lineTo(center,top+h);shield.lineTo(center-w/2,top+h*.67);shield.closeSubpath()
        gradient=QLinearGradient(center,top,center,top+h);gradient.setColorAt(0,color.lighter(115));gradient.setColorAt(1,color.darker(120))
        painter.setBrush(gradient);painter.setPen(QPen(color.lighter(130),max(1,factor)));painter.drawPath(shield)
        painter.setFont(QFont('Segoe UI',max(9,round(12*factor)),QFont.Bold));painter.setPen(QColor('#221E17'))
        painter.drawText(QRectF(center-w/2,top,w,h*.8),Qt.AlignCenter,{0:'OP',1:'S',2:'A',3:'B',4:'C',5:'D'}.get(tier,str(tier)))
        painter.setPen(QColor('#E5E6EC'));painter.setFont(QFont('Segoe UI',max(9,round(11*factor)),QFont.Bold))
        painter.drawText(QRectF(rect.x()+13*factor,top,rect.width()/2-9*factor,h),Qt.AlignRight|Qt.AlignVCenter,'Tier')
    elif isinstance(entry.get('win_rate'),(int,float)):
        painter.drawText(rect.adjusted(5*factor,30*factor,-5*factor,-5*factor),Qt.AlignCenter,f"{entry['win_rate']:.1f}% WR")


ULT_DIGIT_HEIGHT=8.0   # Blitz 실측: 1080 기준 숫자 높이 8px
ULT_BOX_DROP=10.5      # Blitz: 상자 가운데가 작은 원 가운데보다 1080 기준 10.5px 아래(원 아래쪽과 초상화 테두리에 걸침)
ULT_BOX_HEIGHT=13.0
ULT_BOX_MIN_WIDTH=20.0
ULT_BOX_PAD=4.5


def draw_ult_orb(painter,center,state,remaining,factor):
    """Blitz 궁 타이머: 작은 원 아래쪽에 반투명 검은 둥근 상자를 두고 남은 초를 흰 숫자로 쓴다.
    준비되면 게임의 초록 보석이 그대로 보이므로 아무것도 그리지 않는다."""
    if state=='ready':
        return
    from PySide6.QtGui import QPainterPath,QFontMetricsF
    painter.save()
    seconds=max(1,math.ceil(remaining))
    text=f"{seconds:02d}" if seconds<100 else str(seconds)
    font=QFont('Segoe UI');font.setWeight(QFont.Black)
    font.setPixelSize(100)
    digit=QFontMetricsF(font).tightBoundingRect('0').height() or 72
    font.setPixelSize(max(6,round(100*ULT_DIGIT_HEIGHT*factor/digit)))
    path=QPainterPath();path.addText(0,0,font,text)
    box=path.boundingRect()
    cx,cy=center.x(),center.y()+ULT_BOX_DROP*factor
    width=max(ULT_BOX_MIN_WIDTH*factor,box.width()+2*ULT_BOX_PAD*factor);height=ULT_BOX_HEIGHT*factor
    painter.setRenderHint(QPainter.Antialiasing)
    painter.setPen(Qt.NoPen);painter.setBrush(QColor(0,0,0,165))
    painter.drawRoundedRect(QRectF(cx-width/2,cy-height/2,width,height),3*factor,3*factor)
    path.translate(cx-box.center().x(),cy-box.center().y())
    painter.setBrush(QColor('#FFFFFF'));painter.drawPath(path)
    painter.restore()


def ult_center(box,height):
    """게임의 작은 검은 원 가운데 (4K 실측: 읽기 박스 가운데보다 1px 오른쪽, 화면 아래에서 386px)."""
    from PySide6.QtCore import QPointF
    factor=height/1080
    x,y,w,h=box
    return QPointF(x+w/2+1*factor,height-386*factor)


class FeatureWindow(QWidget):
    def __init__(self,controller):
        super().__init__()
        self.controller=controller
        self.setWindowFlags(Qt.FramelessWindowHint|Qt.WindowStaysOnTopHint|Qt.Tool|
                            Qt.WindowTransparentForInput|Qt.WindowDoesNotAcceptFocus|Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground,True)
        self.setAttribute(Qt.WA_ShowWithoutActivating,True)
        from minimal_ui import keep_frameless
        keep_frameless(self)
        from capture_exclusion import install
        install(self)
        # 궁 쿨 숫자가 바뀌는 순간을 놓치지 않도록 0.1초마다 그 부분만 다시 그린다.
        self.ult_tick=QTimer(self);self.ult_tick.timeout.connect(self.refresh_ults);self.ult_tick.start(100)

    def refresh_ults(self):
        if not self.isVisible():return
        timers=getattr(self.controller,'timers',{}) or {}
        if not any(timers.get('ally'+str(i)) is not None and timers['ally'+str(i)].state()[0]=='cooldown' for i in range(4)):return
        factor=self.height()/1080
        self.update(round(self.width()-280*factor),round(self.height()-410*factor),round(280*factor),round(60*factor))

    def paintEvent(self,event):
        from feature_settings import settings
        preferences=settings()
        controller=self.controller
        painter=QPainter(self)
        painter.setCompositionMode(QPainter.CompositionMode_Source)
        painter.fillRect(self.rect(),QColor(0,0,0,0))
        painter.setCompositionMode(QPainter.CompositionMode_SourceOver)
        painter.setRenderHint(QPainter.Antialiasing)
        factor=self.height()/1080
        painter.setFont(QFont('Segoe UI',max(8,round(9*factor))))
        if preferences.enabled('item_value') and controller.tab_down and controller.scoreboard and not getattr(controller,'gold_window',None):
            draw_scoreboard_gold(painter,controller.scoreboard,self.width(),self.height())
            painter.setFont(QFont('Segoe UI',max(8,round(9*factor))))
        coordinates=dict(boxes(self.width(),self.height()))
        for index,player in enumerate(controller.allies[:4] if preferences.enabled('ally_ultimate') else []):
            from ability_rules import r_available
            if not r_available(player.champion_id,player.level):
                continue
            state,remaining=controller.timers['ally'+str(index)].state()
            if state is None:
                continue
            draw_ult_orb(painter,ult_center(coordinates['ally'+str(index)],self.height()),state,remaining,factor)
        for match in (controller.augment_matches if preferences.enabled('augment_tiers') else []):
            entry=match['entry']
            if not isinstance(entry.get('tier'),int) and not isinstance(entry.get('win_rate'),(int,float)):continue
            x=match['x']*self.width();y=match['y']*self.height()-72*factor
            draw_augment_tier(painter,QRectF(x,y,176*factor,68*factor),entry,getattr(controller,'own_champion',''),factor)
        painter.end()


class GoldWindow(QWidget):
    """탭 점수판 가운데 줄만 덮는 작은 창.
    게임 중에는 계속 띄워 두고, Tab에 따라 미리 그려 둔 그림을 붙이거나 비우기만 해서 바로 반응한다."""
    def __init__(self,controller):
        super().__init__()
        self.controller=controller;self.full=(1920,1080);self.offset=(0,0)
        self.active=False;self.cache_key=None;self.cache=None
        self.setWindowFlags(Qt.FramelessWindowHint|Qt.WindowStaysOnTopHint|Qt.Tool|
                            Qt.WindowTransparentForInput|Qt.WindowDoesNotAcceptFocus|Qt.NoDropShadowWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground,True)
        self.setAttribute(Qt.WA_ShowWithoutActivating,True)
        from minimal_ui import keep_frameless
        keep_frameless(self)
        from capture_exclusion import install
        install(self)
        self.hwnd=None;self.cloaked=None
        self.cloak(True)

    def cloak(self,hidden):
        """DWM 가림막으로 즉시 숨기거나 보인다. 창은 계속 떠 있고 그림도 그대로라 다시 그릴 필요가 없다.
        Tab 감시 스레드에서도 바로 부를 수 있어 화면 처리로 바쁠 때도 늦지 않는다."""
        hwnd=self.hwnd
        if hwnd is None:
            try:hwnd=self.hwnd=int(self.winId())
            except RuntimeError:return
        if hidden==self.cloaked:return
        value=ctypes.c_int(1 if hidden else 0)
        try:ctypes.windll.dwmapi.DwmSetWindowAttribute(ctypes.c_void_p(hwnd),13,ctypes.byref(value),4)
        except (AttributeError,OSError):pass
        self.cloaked=hidden

    def showEvent(self,event):
        super().showEvent(event)
        hwnd=int(self.winId())
        if hwnd!=self.hwnd:
            self.hwnd=hwnd;hidden=self.cloaked;self.cloaked=None;self.cloak(True if hidden is None else hidden)

    def place(self,game):
        """game: 게임 화면 영역(논리 좌표). 점수판 가운데 기둥만 차지하도록 맞춘다."""
        x,y,w,h=game.x(),game.y(),game.width(),game.height();factor=h/1080
        left=w/2-150*factor;top=(BOARD_TOP-30)*factor;bottom=(FIRST_ROW+4*ROW_GAP+40)*factor
        self.full=(w,h);self.origin=(x,y)
        geometry=(round(x+left),round(y+top),round(300*factor),round(bottom-top))
        if self.geometry().getRect()!=geometry:self.setGeometry(*geometry)

    def picture(self):
        """점수판이 바뀔 때만 다시 그리고, 평소에는 미리 그려 둔 그림을 쓴다."""
        board=self.controller.scoreboard
        if not board:return None
        ratio=self.devicePixelRatioF()
        # 창 위치는 정수로 반올림되므로, 실제 창 위치 기준으로 그려 금색 세로줄과 어긋나지 않게 한다.
        offset=(self.x()-getattr(self,'origin',(0,0))[0],self.y()-getattr(self,'origin',(0,0))[1])
        key=(repr(board),self.size().toTuple(),ratio,self.full,offset)
        if key!=self.cache_key:
            image=QPixmap(round(self.width()*ratio),round(self.height()*ratio));image.setDevicePixelRatio(ratio)
            image.fill(Qt.transparent)
            painter=QPainter(image);painter.setRenderHint(QPainter.Antialiasing)
            painter.translate(-offset[0],-offset[1])
            draw_scoreboard_gold(painter,board,*self.full);painter.end()
            self.cache,self.cache_key=image,key
        return self.cache

    def set_active(self,active):
        if active!=self.active:
            self.active=active;self.repaint()

    def refresh_picture(self):
        """점수판이 바뀌었으면 가려져 있는 동안 미리 다시 그려, Tab을 누르는 순간 최신 그림이 보이게 한다."""
        board=self.controller.scoreboard
        if self.active and repr(board)!=getattr(self,'painted_board',None):
            self.painted_board=repr(board);self.repaint()

    def paintEvent(self,event):
        painter=QPainter(self)
        painter.setCompositionMode(QPainter.CompositionMode_Source)
        painter.fillRect(self.rect(),QColor(0,0,0,0))
        if self.active:
            image=self.picture()
            if image is not None:
                painter.setCompositionMode(QPainter.CompositionMode_SourceOver)
                painter.drawPixmap(0,0,image)
        painter.end()


class TabWatcher(QObject):
    """Tab 키를 별도 스레드에서 5ms마다 확인해, 화면 처리 중에도 키 변화를 놓치지 않는다."""
    changed=Signal(bool)

    def __init__(self,parent):
        super().__init__(parent)
        self.running=True
        threading.Thread(target=self.run,daemon=True).start()

    def run(self):
        state=False
        api=ctypes.windll.user32
        read=api.GetAsyncKeyState
        api.GetForegroundWindow.restype=ctypes.c_void_p
        api.FindWindowW.restype=ctypes.c_void_p
        while self.running:
            # 롤 창이 맨 앞일 때만 반응한다. Alt를 같이 눌러도 사라지지 않는다.
            down=bool(read(0x09)&0x8000)
            if down!=state and down:
                down=api.GetForegroundWindow()==api.FindWindowW(None,'League of Legends (TM) Client')
            if down!=state:
                state=down
                gold=getattr(self.parent(),'gold_window',None)
                if gold is not None:gold.cloak(not (down and gold.active))
                self.changed.emit(down)
            time.sleep(.004)


class FeatureController(QObject):
    screen_result=Signal(object)
    stats_result=Signal(object)

    def __init__(self,overlay):
        super().__init__(overlay.widget)
        self.overlay=overlay
        self.window=FeatureWindow(self)
        self.gold_window=GoldWindow(self)
        self.timers={name:VisibleTimer() for name in ('ally0','ally1','ally2','ally3','trinket')}
        self.scoreboard=None;self.allies=[];self.catalog=[];self.augment_matches=[]
        self.tab_down=False;self.trinket_ready=False
        self.raw={};self.busy=False;self.stats_busy=False;self.stats_key=None;self.last_ocr=0;self.stats_retry_at=0
        self.last_match_time=None;self.epoch=0;self.last_matches_at=0
        self.trinket_ready_frames=0
        self.read_plan=None
        self.screen_result.connect(self.apply_screen)
        self.stats_result.connect(self.apply_stats)
        self.timer=QTimer(self);self.timer.timeout.connect(self.poll);self.timer.start(250)
        # Blitz처럼 Tab을 떼는 즉시 골드 비교를 지우도록 키 상태만 따로 빠르게 본다.
        self.tab_watcher=TabWatcher(self);self.tab_watcher.changed.connect(self.on_tab,Qt.QueuedConnection)
        QApplication.instance().aboutToQuit.connect(self.window.close)
        QApplication.instance().aboutToQuit.connect(self.gold_window.close)
        QApplication.instance().aboutToQuit.connect(lambda:setattr(self.tab_watcher,'running',False))

    def on_tab(self,down):
        self.tab_down=down
        self.show_gold()

    def show_gold(self):
        # 그림은 Tab과 상관없이 늘 준비해 두고, 보이기/숨기기는 가림막으로만 한다.
        from feature_settings import settings
        self.gold_window.set_active(bool(self.scoreboard and settings().enabled('item_value')))
        self.gold_window.refresh_picture()
        self.gold_window.cloak(not (self.tab_down and self.gold_window.active))

    def poll(self):
        from chat_ocr import game_rect
        raw=getattr(self.overlay.data_source._lca,'_feature_raw',{})
        snapshot=self.overlay.widget.snapshot
        rect=game_rect(True)
        if not snapshot.get('connected') or rect is None:
            self.window.hide();self.gold_window.hide();return
        game_time=(raw.get('gameData') or {}).get('gameTime')
        if self.last_match_time is not None and game_time is not None and game_time<self.last_match_time-5:
            self.epoch+=1;self.timers={name:VisibleTimer() for name in self.timers};self.augment_matches=[]
        self.last_match_time=game_time;self.raw=raw
        self.scoreboard=scoreboard_gold(raw)
        parsed=getattr(self.overlay.data_source._lca,'_feature_snapshot',None)
        self.allies=[p for p in parsed.players if p.team_side==parsed.my_team_side and not p.is_self] if parsed else []
        self.prepare_stats(raw,parsed)
        x,y,w,h=rect
        screen=self.overlay.widget.screen()
        for candidate in QApplication.screens():
            scale=candidate.devicePixelRatio();bounds=candidate.geometry()
            if bounds.x()*scale<=x+w/2<(bounds.x()+bounds.width())*scale and bounds.y()*scale<=y+h/2<(bounds.y()+bounds.height())*scale:
                screen=candidate;break
        ratio=screen.devicePixelRatio();origin=screen.geometry().topLeft()
        self.window.setGeometry(round(origin.x()+(x-origin.x()*ratio)/ratio),round(origin.y()+(y-origin.y()*ratio)/ratio),round(w/ratio),round(h/ratio))
        if time.monotonic()-self.last_matches_at>2.5:self.augment_matches=[]
        self.window.show();self.window.update()
        self.gold_window.place(self.window.geometry())
        if not self.gold_window.isVisible():self.gold_window.show()
        self.show_gold()
        from feature_settings import settings
        options=settings()
        plan=(options.enabled('ally_ultimate'),options.enabled('trinket'),options.enabled('augment_tiers'))
        if plan!=self.read_plan:
            if not plan[0]:
                for name in ('ally0','ally1','ally2','ally3'):self.timers[name]=VisibleTimer()
            if not plan[1]:self.trinket_ready=False;self.trinket_ready_frames=0
            if not plan[2]:self.augment_matches=[]
            self.read_plan=plan
        if any(plan) and not self.busy and time.monotonic()-self.last_ocr>=1:
            self.busy=True;self.last_ocr=time.monotonic()
            token=self.epoch;augments=map_number(raw) in (12,30) or str((raw.get('gameData') or {}).get('gameMode')).upper()=='CHERRY'
            threading.Thread(target=self.read_screen,args=(rect,token,augments and plan[2],list(self.catalog),plan[0],plan[1]),daemon=True).start()

    def prepare_stats(self,raw,parsed):
        map_id=map_number(raw)
        mode='aram-mayhem' if map_id==12 else ('arena' if map_id==30 or (raw.get('gameData') or {}).get('gameMode')=='CHERRY' else None)
        from feature_settings import settings
        if not settings().enabled('augment_tiers') or not mode or not parsed:return
        own=next((p for p in parsed.players if p.is_self),None)
        if own is None:return
        self.own_champion=own.champion_id
        key=(mode,own.champion_id)
        if self.stats_key==key or self.stats_busy or time.monotonic()<self.stats_retry_at:return
        self.stats_key=key;self.stats_busy=True;self.catalog=[]
        def fetch():
            try:
                from opgg_stats import AugmentCache,merge_aliases
                from ability_rules import champion_data
                champion_id=int(champion_data().get(own.champion_id,{}).get('key',0))
                cache=AugmentCache(pathlib.Path(os.environ.get('LOCALAPPDATA',pathlib.Path.home()))/'pinglee'/'augments')
                slug={'MonkeyKing':'wukong'}.get(own.champion_id,own.champion_id.lower())
                value=cache.load(mode,slug,champion_id)
                from client_locale import ocr_engines
                if any(tag.lower().startswith('zh') for tag,_ in ocr_engines()):
                    translations=[]
                    for locale in ('zh-cn','zh-tw'):
                        try:translations.append(cache.load(mode,slug,champion_id,locale))
                        except Exception:pass
                    value=merge_aliases(value,translations)
                self.stats_result.emit((key,value,None))
            except Exception as error:
                self.stats_result.emit((key,None,type(error).__name__))
        threading.Thread(target=fetch,daemon=True).start()

    def apply_stats(self,result):
        key,value,error=result
        self.stats_busy=False
        if key!=self.stats_key:return
        self.catalog=value.get('augments',[]) if value else []
        self.stats_error=error
        if error:self.stats_key=None;self.stats_retry_at=time.monotonic()+60

    def read_screen(self,rect,token,augments,catalog,read_allies=True,read_trinket=True):
        try:
            from hud_reader import read_hud
            # 글자 읽기에 시간이 걸리므로, 숫자는 화면을 찍은 시각 기준으로 센다.
            captured=time.monotonic()
            readings,matches=read_hud(rect,augments,catalog,read_allies,read_trinket)
            self.screen_result.emit((token,readings,matches,None,captured))
        except Exception as error:
            self.screen_result.emit((token,{},[],type(error).__name__,time.monotonic()))

    def apply_screen(self,result):
        token,readings,matches,error,captured=result
        self.busy=False
        if token!=self.epoch:return
        for name,(value,ready) in readings.items():
            self.timers[name].observe(value,ready,captured)
        trinket=own_trinket(self.raw)
        self.trinket_ready_frames=self.trinket_ready_frames+1 if trinket and trinket.get('canUse') and readings.get('trinket')==(None,True) else 0
        self.trinket_ready=self.trinket_ready_frames>=2
        self.augment_matches=matches
        if matches:self.last_matches_at=time.monotonic()
        self.screen_error=error
