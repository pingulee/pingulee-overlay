"""미리보기 카드로 실제 오버레이 설정을 제어하는 창."""
from PySide6.QtCore import Qt,QRectF,QSize
from PySide6.QtGui import QPixmap,QPainter,QPainterPath,QColor,QFont,QPen
from PySide6.QtWidgets import (QDialog,QWidget,QFrame,QLabel,QPushButton,QVBoxLayout,
    QHBoxLayout,QGridLayout,QScrollArea,QSizePolicy)
from feature_settings import settings
from i18n import tr


CARDS = (
    ('spell_overlay','Enemy Spell & Ultimate Timers','Reads enemy spell and ultimate callouts and shows the remaining cooldown. Summoner\'s Rift only.','spell-timers-live.png'),
    ('augment_tiers','Augment Stats Overlay','Shows OP.GG tiers on the ARAM Mayhem and Arena augment picker. No tier is invented when OP.GG has none.','lol-mayhem-augments-updated3.webp'),
    ('item_value','Item Value Difference','Compares item inventory value per lane and per team on the Tab scoreboard.','lol-itemdifference-minv3.webp'),
    ('ally_ultimate','Ally Ultimate Timers','Shows ally ultimate readiness on their portraits from what is visible on screen. Unknown timers are never guessed.','ultimate-timers-overlay.webp'),
)



CARD_STYLE = '''
  QFrame#overlayCard {background:#1b1e24;border:1px solid #262930;border-radius:16px;}
  QFrame#overlayCard[enabledOverlay="true"] {border-color:#16321f;}
  QWidget#cardBody {background:transparent;}
  QLabel {background:transparent;}
  QLabel#cardTitle {font-size:19px;font-weight:700;color:#e4e5e9;}
  QLabel#cardDescription {font-size:12px;color:#9398a5;}
  QPushButton#activation {background:#262a33;color:#979ba5;border:0;border-radius:9px;font-size:15px;font-weight:700;padding:9px;text-align:center;}
  QPushButton#activation:checked {background:#073612;color:#2be50a;}
  QPushButton#activation:hover {background:#2f3440;}
  QPushButton#activation:checked:hover {background:#0a4b1b;}
'''

def resource_root():
    return __import__('paths').resource_root()


class Preview(QWidget):
    def __init__(self,key,image,parent=None):
        super().__init__(parent)
        self.key=key
        self.pixmap=QPixmap(str(resource_root()/'assets/overlay-previews'/image)) if image else QPixmap()
        self.setMinimumHeight(130)
        self.setSizePolicy(QSizePolicy.Expanding,QSizePolicy.Preferred)

    def sizeHint(self):
        return QSize(400,240)

    def paintEvent(self,event):
        painter=QPainter(self);painter.setRenderHint(QPainter.Antialiasing)
        clip=QPainterPath();clip.addRoundedRect(QRectF(self.rect()),16,16)
        painter.setClipPath(clip);painter.fillRect(self.rect(),QColor('#0d2022'))
        if not self.pixmap.isNull():
            fitted=self.pixmap.scaled(self.size(),Qt.KeepAspectRatioByExpanding,Qt.SmoothTransformation)
            painter.drawPixmap((self.width()-fitted.width())//2,(self.height()-fitted.height())//2,fitted)
        else:
            # 스펠 타이머는 실제 앱의 원본 아이콘으로 별도 미리보기를 그린다.
            factor=min(self.width()/400,self.height()/240)
            painter.translate((self.width()-400*factor)/2,(self.height()-240*factor)/2)
            painter.scale(factor,factor)
            painter.fillRect(QRectF(0,0,400,240),QColor('#102c2c'))
            painter.setPen(QPen(QColor('#284344'),1))
            for x in range(-240,500,38):painter.drawLine(x,240,x+240,0)
            root=resource_root()/'assets/icons'
            for index,champion in enumerate(('Evelynn','Ahri','Caitlyn')):
                y=29+index*62
                painter.fillRect(QRectF(86,y-4,228,54),QColor('#092020'))
                painter.setPen(QPen(QColor('#c8aa6e'),1));painter.drawRect(QRectF(86,y-4,228,54))
                icon=QPixmap(str(root/'champions'/(champion+'.png')))
                if not icon.isNull():painter.drawPixmap(93,y,icon.scaled(44,44,Qt.IgnoreAspectRatio,Qt.SmoothTransformation))
                sources=(root/'ults'/(champion+'R.png'),) if self.key=='enemy_ultimate' else (root/'spells/SummonerFlash.png',root/'spells/SummonerDot.png',root/'ults'/(champion+'R.png'))
                for column,source in enumerate(sources):
                    icon=QPixmap(str(source));x=152+column*52
                    if not icon.isNull():painter.drawPixmap(x,y,icon.scaled(44,44,Qt.IgnoreAspectRatio,Qt.SmoothTransformation))
                    painter.setFont(QFont('Malgun Gothic',13,QFont.Bold));painter.setPen(QPen(QColor('#000000'),4))
                    text='1:24' if self.key=='enemy_ultimate' else '3:42' if column==0 else '1:56' if column==1 else '1:24'
                    path=QPainterPath();path.addText(x-2,y+30,painter.font(),text)
                    painter.drawPath(path);painter.fillPath(path,QColor('#ffffff'))
        painter.end()


class OverlayCard(QFrame):
    def __init__(self,owner,key,title,description,image):
        super().__init__()
        self.owner=owner;self.key=key;self.setObjectName('overlayCard')
        self.setSizePolicy(QSizePolicy.Expanding,QSizePolicy.Preferred)
        layout=QVBoxLayout(self);layout.setContentsMargins(0,0,0,0);layout.setSpacing(0)
        self.preview=Preview(key,image);layout.addWidget(self.preview)
        body=QWidget();body.setObjectName('cardBody');box=QVBoxLayout(body);box.setContentsMargins(16,16,16,16);box.setSpacing(10)
        heading=QLabel(tr(title));heading.setObjectName('cardTitle');heading.setWordWrap(True);box.addWidget(heading)
        label=QLabel(tr(description));label.setObjectName('cardDescription');label.setWordWrap(True);label.setMinimumHeight(65);box.addWidget(label)
        self.button=QPushButton();self.button.setObjectName('activation');self.button.setCheckable(True)
        self.button.setCursor(Qt.PointingHandCursor);self.button.setMinimumHeight(44);self.button.setAccessibleName(tr(title))
        self.button.toggled.connect(self.toggle);box.addWidget(self.button)
        layout.addWidget(body);self.refresh()

    def refresh(self):
        enabled=settings().enabled(self.key)
        partial=self.key=='spell_overlay' and enabled and not settings().enabled('enemy_ultimate')
        if self.key=='spell_overlay':enabled=enabled and settings().enabled('enemy_ultimate')
        self.button.blockSignals(True);self.button.setChecked(enabled);self.button.blockSignals(False)
        self.button.setText(tr('Partially enabled') if partial else tr('Enabled') if enabled else tr('Disabled'))
        self.button.setAccessibleDescription(tr('Enabled') if enabled else tr('Disabled'))
        self.setProperty('enabledOverlay',enabled)
        self.style().unpolish(self);self.style().polish(self)

    def toggle(self,value):
        self.owner.window.change_setting(self.key,value,self.button)
        for card in self.owner.cards.values():card.refresh()


class OverlaySettingsDialog(QDialog):
    def __init__(self,window):
        super().__init__(window)
        self.window=window;self.cards={};self.setWindowTitle('pingulee · Overlay')
        screen=window.screen().availableGeometry()
        self.resize(min(1120,screen.width()-50),min(820,screen.height()-70));self.setMinimumSize(760,540)
        self.setStyleSheet('''
          QDialog,QWidget {background:#0e1015;color:#e8e8ec;font-family:"Segoe UI","Malgun Gothic";font-size:12px;}
          QLabel {background:transparent;}
          QFrame#settingsSidebar {background:#16191f;border-right:1px solid #282b34;}
          QLabel#settingsBrand {font-family:"Comfortaa";font-size:20px;font-weight:700;}
          QLabel#sectionLabel {color:#c9a85e;font-size:12px;font-weight:600;}
          QLabel#settingsHeading {font-size:18px;font-weight:700;color:#aeb1bc;}
          QLabel#settingsNote {font-size:10px;color:#777e8b;}
          QPushButton#selectedSection {background:#353942;border:0;border-radius:8px;color:#e9e9ee;text-align:left;padding:12px;font-size:15px;}
          QFrame#overlayCard {background:#16191f;border:1px solid #20232b;border-radius:16px;}
          QFrame#overlayCard[enabledOverlay="true"] {border-color:#16321f;}
          QWidget#cardBody {background:transparent;}
          QLabel#cardTitle {font-size:19px;font-weight:700;color:#e4e5e9;}
          QLabel#cardDescription {font-size:12px;color:#9398a5;}
          QPushButton#activation {background:#20232c;color:#979ba5;border:0;border-radius:9px;font-size:15px;font-weight:700;padding:9px;text-align:center;}
          QPushButton#activation:checked {background:#073612;color:#2be50a;}
          QPushButton#activation:hover {background:#2c303a;}
          QPushButton#activation:checked:hover {background:#0a4b1b;}
          QScrollArea {border:0;}
          QScrollBar:vertical {background:#11141a;width:7px;margin:0;}
          QScrollBar::handle:vertical {background:#414650;min-height:35px;border-radius:3px;}
          QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical {height:0;}
          QScrollBar::add-page:vertical,QScrollBar::sub-page:vertical {background:transparent;}
        ''')
        layout=QHBoxLayout(self);layout.setContentsMargins(0,0,0,0);layout.setSpacing(0)
        sidebar=QFrame();sidebar.setObjectName('settingsSidebar');sidebar.setFixedWidth(200)
        side=QVBoxLayout(sidebar);side.setContentsMargins(20,28,20,22);side.setSpacing(12)
        brand=QLabel('pingulee');brand.setObjectName('settingsBrand');side.addWidget(brand)
        side.addSpacing(40)
        selected=QPushButton('Overlay');selected.setObjectName('selectedSection');side.addWidget(selected)
        side.addStretch(1)
        note=QLabel('Changes are saved automatically');note.setObjectName('settingsNote');note.setWordWrap(True);side.addWidget(note)
        layout.addWidget(sidebar)
        right=QWidget();body=QVBoxLayout(right);body.setContentsMargins(0,0,0,0);body.setSpacing(0)
        header=QWidget();header.setFixedHeight(66);top=QHBoxLayout(header);top.setContentsMargins(28,12,20,12)
        title=QLabel('Overlay');title.setObjectName('settingsHeading');top.addWidget(title,1)
        # 닫기는 창 제목 줄의 X 하나만 쓴다.
        body.addWidget(header)
        scroll=QScrollArea();scroll.setWidgetResizable(True);scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        host=QWidget();grid=QGridLayout(host);grid.setContentsMargins(28,16,28,28);grid.setSpacing(18)
        for index,(key,title,description,image) in enumerate(CARDS):
            card=OverlayCard(self,key,title,description,image);self.cards[key]=card;grid.addWidget(card,index//2,index%2)
        grid.setColumnStretch(0,1);grid.setColumnStretch(1,1)
        scroll.setWidget(host);body.addWidget(scroll,1);layout.addWidget(right,1)
        from window_memory import remember
        remember(self,'overlay_settings')
