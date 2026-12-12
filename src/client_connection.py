"""League Akari 사이드바의 클라이언트 연결 메뉴(ClientConnection.vue)와 같은 구성.

연결됨: Connected / 내 계정 카드 / Restart UX, (Play Again), Disconnect, More(Launch UX, Kill UX, Quit Client Process)
끊김:   Launched Clients / 클라이언트 카드(누르면 다시 연결)
없음:   No Available Client / No available client, please start the client
"""
import threading
from PySide6.QtCore import Qt,QSize,QPoint
from PySide6.QtWidgets import QFrame,QLabel,QPushButton,QVBoxLayout,QHBoxLayout,QWidget,QMenu

REGION_NAMES={'KR':'Korea','JP':'Japan','NA':'North America','EUW':'Europe West','EUNE':'Europe Nordic & East',
              'BR':'Brazil','LAN':'Latin America North','LAS':'Latin America South','OCE':'Oceania','TR':'Turkey',
              'RU':'Russia','SG2':'Singapore','TW2':'Taiwan','VN2':'Vietnam','TH2':'Thailand','PH2':'Philippines','PBE':'PBE'}
ENDGAME=('WaitingForStats','PreEndOfGame','EndOfGame')

STYLE='''
QFrame#connectionPopup {background:#1f1f22;border:1px solid #303035;border-radius:8px;}
QLabel#groupTitle {color:rgba(255,255,255,0.8);font-size:14px;font-weight:600;}
QFrame#clientCard {background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.10);border-radius:8px;}
QFrame#clientCard[clickable="true"]:hover {background:rgba(255,255,255,0.10);}
QLabel#clientName {color:#ffffff;font-size:14px;font-weight:700;}
QLabel#clientTag {color:rgba(255,255,255,0.9);font-size:12px;}
QLabel#clientRegion {color:rgba(255,255,255,0.85);font-size:10px;}
QLabel#clientNoData {color:rgba(255,255,255,0.85);font-size:12px;font-style:italic;}
QLabel#noClient {color:rgba(255,255,255,0.6);font-size:12px;}
QPushButton#tinyButton {background:rgba(255,255,255,0.08);color:rgba(255,255,255,0.82);border:0;border-radius:3px;padding:0 6px;font-size:12px;font-weight:400;min-height:22px;max-height:22px;text-align:center;}
QPushButton#tinyButton:hover {background:rgba(255,255,255,0.14);}
QPushButton#tinyButton::menu-indicator {width:0;}
QMenu {background:#26262a;color:#e6e6ea;border:1px solid #34343a;font-size:13px;padding:4px;}
QMenu::item {padding:3px 14px 3px 8px;border-radius:3px;}
QMenu::item:selected {background:rgba(255,255,255,0.10);}
QMenu::separator {height:1px;background:#3a3a40;margin:4px 6px;}
'''


def tiny_button(text,icon_name,handler):
    from companion_chrome import fluent_icon
    button=QPushButton(' '+text);button.setObjectName('tinyButton');button.setCursor(Qt.PointingHandCursor)
    icon=fluent_icon(icon_name,28)
    if icon is not None:button.setIcon(icon);button.setIconSize(QSize(14,14))
    if handler:button.clicked.connect(handler)
    return button


class FlowRow(QWidget):
    """Akari의 flex-wrap: 버튼이 한 줄에 안 들어가면 다음 줄로 넘긴다."""
    def __init__(self,width,gap=4):
        super().__init__();self.limit=width;self.gap=gap;self.items=[]

    def add(self,widget):
        widget.setParent(self);widget.adjustSize();self.items.append(widget);self.arrange()

    def arrange(self):
        x=y=line=0
        for widget in self.items:
            size=widget.sizeHint()
            if x and x+size.width()>self.limit:x=0;y+=line+self.gap;line=0
            widget.setGeometry(x,y,size.width(),size.height());x+=size.width()+self.gap;line=max(line,size.height())
        self.setFixedSize(self.limit,y+line)


class ClientCard(QFrame):
    def __init__(self,avatar,name,tag,detail,on_click=None):
        super().__init__();self.setObjectName('clientCard');self.setFixedWidth(222)
        self.on_click=on_click
        self.setProperty('clickable','true' if on_click else 'false')
        if on_click:self.setCursor(Qt.PointingHandCursor)
        self.box=QVBoxLayout(self);self.box.setContentsMargins(12,8,12,8);self.box.setSpacing(0)
        top=QHBoxLayout();top.setSpacing(8)
        picture=QLabel();picture.setFixedSize(36,36)
        if avatar is not None and not avatar.isNull():picture.setPixmap(avatar)
        else:picture.setStyleSheet('background:rgba(255,255,255,0.08);border-radius:18px;')
        top.addWidget(picture)
        text=QVBoxLayout();text.setSpacing(2)
        if name:
            line=QHBoxLayout();line.setSpacing(4)
            label=QLabel(name);label.setObjectName('clientName');line.addWidget(label)
            if tag:
                small=QLabel('#'+tag);small.setObjectName('clientTag');line.addWidget(small)
            line.addStretch(1);text.addLayout(line)
        else:
            empty=QLabel('No Data');empty.setObjectName('clientNoData');text.addWidget(empty)
        region=QLabel(detail);region.setObjectName('clientRegion');text.addWidget(region)
        top.addLayout(text,1);self.box.addLayout(top)

    def mousePressEvent(self,event):
        if self.on_click and event.button()==Qt.LeftButton:self.on_click()
        super().mousePressEvent(event)


class ConnectionPopup(QFrame):
    """프로필 줄을 누르면 오른쪽에 뜨는 연결 메뉴."""
    def __init__(self,window,client,connection):
        super().__init__(window,Qt.Popup|Qt.FramelessWindowHint|Qt.NoDropShadowWindowHint)
        self.setObjectName('connectionPopup');self.setStyleSheet(STYLE);self.setAttribute(Qt.WA_DeleteOnClose)
        self.window=window;self.client=client;self.connection=connection or {}
        box=QVBoxLayout(self);box.setContentsMargins(14,12,14,12);box.setSpacing(16)
        state=self.connection.get('state')
        if state=='connected':
            box.addLayout(self.group('Connected',self.connected_card()))
        elif self.connection.get('pid'):
            title='Launched Clients'
            card=ClientCard(None,'','','PID: '+str(self.connection['pid']),on_click=self.reconnect)
            box.addLayout(self.group(title,card))
        else:
            label=QLabel('No available client, please start the client');label.setObjectName('noClient');label.setWordWrap(True);label.setFixedWidth(222)
            box.addLayout(self.group('No Available Client',label))

    def group(self,title,widget):
        layout=QVBoxLayout();layout.setSpacing(8)
        heading=QLabel(title);heading.setObjectName('groupTitle');layout.addWidget(heading)
        layout.addWidget(widget);return layout

    def connected_card(self):
        me=self.connection.get('me') or {}
        avatar=None
        if me.get('icon'):
            from companion_window import portrait_pixmap
            avatar=portrait_pixmap(me['icon'],36)
        region=str(self.connection.get('region') or '')
        card=ClientCard(avatar,me.get('name') or '',me.get('tag') or '',REGION_NAMES.get(region.upper(),region))
        buttons=FlowRow(198)
        buttons.add(tiny_button('Restart UX','arrow_clockwise_16_filled',lambda:self.run('restart_ux')))
        if self.connection.get('phase') in ENDGAME:
            buttons.add(tiny_button('Play Again','arrow_clockwise_16_filled',lambda:self.run('play_again')))
        buttons.add(tiny_button('Disconnect','plug_disconnected_20_filled',self.disconnect))
        more=tiny_button('More','more_horizontal_16_filled',None)
        menu=QMenu(more);menu.setStyleSheet(STYLE)
        from companion_chrome import fluent_icon
        for text,icon,action in (('Launch UX','rocket_20_filled','launch_ux'),('Kill UX','dismiss_16_filled','kill_ux'),(None,None,None),
                                 ('Quit Client Process','dismiss_16_filled','quit_client')):
            if text is None:menu.addSeparator();continue
            item=menu.addAction(text);picture=fluent_icon(icon,28)
            if picture is not None:item.setIcon(picture)
            item.triggered.connect(lambda checked=False,a=action:self.run(a))
        more.clicked.connect(lambda:menu.exec(more.mapToGlobal(QPoint(0,0))-QPoint(0,menu.sizeHint().height())))
        buttons.add(more)
        card.box.addSpacing(8);card.box.addWidget(buttons)
        return card

    def run(self,action):
        """클라이언트 요청은 화면이 멈추지 않게 따로 보낸다."""
        threading.Thread(target=lambda:self.client.action(action),daemon=True).start()
        self.close()

    def disconnect(self):
        self.client.disconnect();self.close()
        if hasattr(self.window,'connection_changed'):self.window.connection_changed()

    def reconnect(self):
        self.client.connect();self.close()
        if hasattr(self.window,'connection_changed'):self.window.connection_changed()

    def show_beside(self,anchor):
        self.adjustSize()
        bottom_left=anchor.mapToGlobal(QPoint(anchor.width()+8,anchor.height()))
        self.move(bottom_left.x(),bottom_left.y()-self.height());self.show()
