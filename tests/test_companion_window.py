import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]

class CompanionWindowTest(unittest.TestCase):
 def test_ten_cards_selection_cards_and_copy_button(self):
  script=r"""
import os,sys,pathlib,types,tempfile
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import QObject,Signal,QTimer,QSettings
from unittest.mock import patch
import companion_window
class Feed(QObject):
 updated=Signal(object)
 def __init__(self,overlay):super().__init__()
 def poll(self):pass
companion_window.DashboardFeed=Feed
test_config=tempfile.TemporaryDirectory()
QSettings.setDefaultFormat(QSettings.IniFormat);QSettings.setPath(QSettings.IniFormat,QSettings.UserScope,test_config.name)
app=QApplication([])
overlay=types.SimpleNamespace(widget=types.SimpleNamespace(_layout_editor=types.SimpleNamespace(begin=lambda:None)))
w=companion_window.CompanionWindow(overlay)
# Blitz처럼 위쪽 가로 메뉴: 전적·진행 중인 게임·오버레이·설정
assert not w._chrome.sidebar.isVisible() and w._chrome.sidebar.width()==0
assert [b.text() for b in (w._chrome.history,w._chrome.ongoing,w._chrome.preferences)]==['Match History','Ongoing Game','Settings']
assert not hasattr(w._chrome,'overlay_tab')
assert w._chrome.ongoing.property('active') and not w._chrome.history.property('active')
w.resize(1200,800);w.show();app.processEvents()
controls=w._chrome.titlebar.controls
assert controls.geometry().right()>=w.width()-2 and controls.y()<=1,(controls.geometry(),w.width())
w.hide()
players=[]
for index in range(10):
 players.append(dict(key=str(index),team='ORDER' if index<5 else 'CHAOS',name='플레이어'+str(index)+'#KR1',copy_name='플레이어'+str(index)+'#KR1',champion_id='Evelynn',champion_name='이블린',bot=False,rank='에메랄드 I',matches=[],level=7,scores={},
  position=('TOP','JUNGLE','MIDDLE','BOTTOM','UTILITY')[index%5],hidden=index in (3,4)))
w.update_players({'players':players,'phase':'InProgress','game_data':{'gameMode':'PRACTICETOOL'}})
assert len(w.cards)==10
assert w.cards['3'].name_skeleton.isVisibleTo(w.cards['3']) and not w.cards['3'].name.isVisibleTo(w.cards['3'])
assert w.cards['0'].position.pixmap() is not None and not w.cards['0'].position.pixmap().isNull()
bots=[{**p,'key':'b'+p['key'],'bot':True} for p in players[1:5]]+[{**players[0],'key':'tag','name':'Gragas#BOT','copy_name':'Gragas#BOT'}]
w.update_players({'players':players[:1]+bots,'phase':'InProgress'})
assert list(w.cards)==['0'],list(w.cards)
w.update_players({'players':players,'phase':'InProgress','game_data':{'gameMode':'PRACTICETOOL'}})
from PySide6.QtWidgets import QPushButton,QScrollArea
assert not any('배치' in button.text() for button in w.findChildren(QPushButton))
assert [s for s in w.findChildren(QScrollArea) if s is not w.scroll and not w.history_page.isAncestorOf(s)]==[card.history_scroll for card in w.cards.values()]
assert '명' not in w.caption.text()
matches=[dict(champion_id=28,mode='CLASSIC',kills=i,deaths=1,assists=3,win=True) for i in range(30)]
w.cards['0'].update_player({**players[0],'matches':matches})
assert w.cards['0'].history.count()==30
w.show();app.processEvents()
assert w.cards['0'].history_scroll.verticalScrollBar().maximum()>0
w.cards['0'].history_scroll.verticalScrollBar().setValue(9999)
assert w.cards['0'].history_scroll.verticalScrollBar().value()>0
copies=[]
with patch.object(companion_window.QApplication,'clipboard',return_value=types.SimpleNamespace(setText=copies.append)):
 w.cards['0'].copy_button.click()
assert copies==['플레이어0#KR1'],copies
w.resize(980,600);app.processEvents()
for card in w.cards.values():
 # Akari처럼 좁은 창에서는 카드가 줄바꿈되어 가로로는 넘치지 않고, 세로는 스크롤한다.
 point=card.mapTo(w,card.rect().bottomRight())
 assert point.x()<w.width(),(point.x(),w.width())
assert w.columns()==3,w.columns()  # 980px 창, 사이드바 176: 내용 폭 804 > 240*3.25
w.resize(1360,850);app.processEvents();w.grab().save(str(root/'build/companion-preview.png'))
w.update_players({'players':players[:1],'phase':'InProgress'})
w.resize(1360,850);w.show();app.processEvents()
only=w.cards['0'];row=only.parentWidget().width()
assert only.width()<row/4,(only.width(),row)
w.hide()
w.resize(1700,850)
w.update_players({'players':players[:5],'phase':'ChampSelect'})
assert len(w.cards)==5 and w.heading.text()=='Champ Select'
app.processEvents()
halves=[w.host_layout.itemAt(i).widget() for i in range(w.host_layout.count())]
assert len(halves)==2,len(halves)
assert abs(halves[0].height()-halves[1].height())<=1,(halves[0].height(),halves[1].height())
lobby_player={**players[0],'key':'lobby:1','team':'LOBBY','lobby':True,'level':55,'champion_name':'로비'}
w.update_players({'players':[lobby_player],'phase':'Lobby'})
app.processEvents()
assert w.heading.text()=='Lobby' and len(w.cards)==1
assert w.cards['lobby:1'].level.text()=='55'
assert len([w.host_layout.itemAt(i).widget() for i in range(w.host_layout.count()) if w.host_layout.itemAt(i).widget()])==1
w.grab().save(str(root/'build/lobby-preview.png'))
import tempfile
import feature_settings
from PySide6.QtWidgets import QCheckBox
with tempfile.TemporaryDirectory() as directory:
 feature_settings._settings=feature_settings.FeatureSettings(pathlib.Path(directory)/'features.json')
 w.resize(1300,860);w.open_settings('overlay');app.processEvents()
 dialog=w.settings_panel
 assert not dialog.isHidden() and dialog.page=='overlay'
 assert set(dialog.cards)==set(feature_settings.DEFAULTS)-{'enemy_ultimate','trinket'}
 from settings_panel import CardGrid
 grid=CardGrid([])
 assert (grid.columns_for(600),grid.columns_for(900),grid.columns_for(1400))==(1,2,3)
 from PySide6.QtWidgets import QWidget as _W
 wide=CardGrid([_W() for _ in range(4)]);wide.resize(1400,900);wide.show();app.processEvents()
 assert wide.columns==3,wide.columns
 wide.resize(800,900);app.processEvents();assert wide.columns==2,wide.columns
 wide.close()
 for key,card in dialog.cards.items():
  assert card.button.isChecked()
  card.button.click()
  assert not feature_settings.settings().enabled(key)
  assert not card.button.isChecked() and card.button.text()=='Disabled'
 assert not feature_settings.settings().enabled('enemy_ultimate')
 dialog.cards['item_value'].button.click()
 assert feature_settings.settings().enabled('item_value')
 w.grab().save(str(root/'build/overlay-settings-preview.png'))
 # 앱 설정: 언어를 한국어로 바꾸면 사이드바와 패널이 바로 바뀐다.
 dialog.show_page('app');app.processEvents()
 import app_settings
 combo=dialog.controls['language'];combo.choose([c for c,_ in app_settings.LANGUAGES].index('ko'));app.processEvents();app.processEvents()
 assert app_settings.get('language')=='ko'
 assert w._chrome.preferences.text().strip()=='설정',w._chrome.preferences.text()
 assert w.settings_panel.title.text()=='프로그램 설정',w.settings_panel.title.text()
 w.grab().save(str(root/'build/app-settings-preview.png'))
 # 닫기 버튼만으로 닫힌다.
 w.settings_panel.close_button.click();app.processEvents();assert w.settings_panel.isHidden()
 combo=w.settings_panel.controls['language'];combo.choose(0);app.processEvents();app.processEvents()
 assert app_settings.get('language')=='en'
 assert not feature_settings.FeatureSettings(pathlib.Path(directory)/'features.json').enabled('ally_ultimate')
# 전적 페이지(Blitz 모양): 가짜 데이터로 그려 본다. 실제 클라이언트 조회는 막는다.
w.history_page.loader.start=lambda *a,**k:None
import time
now=time.time()
tiers=['DIAMOND','DIAMOND','EMERALD','EMERALD','EMERALD']
points=[dict(t=int(now-86400*(5-i)),tier=t,division='IV' if t=='DIAMOND' else 'I',lp=[10,40,86,60,86][i],wins=0,losses=0) for i,t in enumerate(tiers)]
def fake_match(i,result,queue):
 return dict(game_id=i,created=int(now-86400*(4+i//2)),duration=1029,queue_id=queue,mode='ARAM' if queue==450 else 'CLASSIC',map_id=12,result=result,
  champion_id=103,level=18,spells=[4,32],items=[3089,3020,0,0,0,0,3364],keystone=8112,sub_style=8300,kills=16,deaths=18,assists=19,
  damage=46816,gold=17250,cs=22,augments=[],spell_icons=[None,None],item_icons=[None]*7,keystone_icon=None,sub_style_icon=None,augment_icons=[])
fake=dict(connected=True,name='핑구리',tag='손풀기',level=200,xp=62,icon=None,solo=dict(tier='EMERALD',division='I',lp=86,wins=141,losses=136),flex=None,
 solo_points=points,matches=[fake_match(0,'loss',450),fake_match(1,'win',420),fake_match(2,'loss',420),fake_match(3,'remake',420)],more=True)
w.resize(1360,900);w.show();app.processEvents()
w.show_page('history');w.history_page.show_data(dict(connected=False),now=now)
for _ in range(6):app.processEvents()
from match_history_page import StartupPane
assert w.history_page.findChildren(StartupPane) and not w.history_page.header.isVisible() and not w.history_page.tabs_host.isVisible()
w.grab().save(str(root/'build/history-startup-preview.png'))
w.history_page.show_data(fake,now=now)
for _ in range(6):app.processEvents()
assert w._chrome.history.property('active') and not w._chrome.titlebar.isVisible()
from match_history_page import MatchCard,DayGroup
assert len(w.history_page.findChildren(MatchCard))==4 and len(w.history_page.findChildren(DayGroup))==2
w.grab().save(str(root/'build/match-history-preview.png'))
w.history_page.show_tab('pool');[app.processEvents() for _ in range(6)];w.grab().save(str(root/'build/champion-pool-preview.png'))
w.history_page.show_tab('lp');[app.processEvents() for _ in range(6)];w.grab().save(str(root/'build/lp-history-preview.png'))
w.history_page.show_tab('overview');w.show_page('ongoing');app.processEvents()
assert w._chrome.titlebar.isVisible()
# 라이트 테마로 바꾸면 배경이 밝아지고, 다시 다크로 돌아온다.
w.show_page('history');[app.processEvents() for _ in range(4)]
w._chrome.change_theme('light');[app.processEvents() for _ in range(6)]
img=w.grab().toImage();bg=img.pixelColor(img.width()//2,img.height()-30)
assert bg.lightness()>180,bg.name()
w.grab().save(str(root/'build/light-history-preview.png'))
w.show_page('ongoing');[app.processEvents() for _ in range(4)];w.grab().save(str(root/'build/light-ongoing-preview.png'))
w._chrome.change_theme('dark');[app.processEvents() for _ in range(4)]
# 머리글 버튼 말풍선: 기본 툴팁 대신 검은 둥근 말풍선
b=w._chrome.notes_button;w._chrome.hover_tips.target=b;w._chrome.hover_tips.tip.show_below(b,b.property('hoverTip'))
app.processEvents();assert w._chrome.hover_tips.tip.isVisible() and b.toolTip()==''
assert not hasattr(w._chrome,'language_button') and not hasattr(w._chrome,'theme_button')
w._chrome.hover_tips.tip.grab().save(str(root/'build/hover-tip.png'));w._chrome.hover_tips.tip.hide()
# 전적 탭: 닉네임#태그 왼쪽에 프로필 아이콘
w._chrome.set_profile(dict(name='핑구리',tag='손풀기',icon=str(root/'assets/pingulee.png'),level=200,xp=.5))
assert w._chrome.history.text()=='핑구리#손풀기' and not w._chrome.history.icon().isNull()
[app.processEvents() for _ in range(3)];w._chrome.header.grab().save(str(root/'build/header-profile-tab.png'))
# 설정은 계정(Discord 로그인) 화면부터 연다.
w.open_settings();[app.processEvents() for _ in range(4)]
assert w.settings_panel.page=='account',w.settings_panel.page
w.grab().save(str(root/'build/settings-account.png'));w.settings_panel.close_panel()
# 설정을 열면 위쪽 메뉴까지 어둡게 덮여 뒤를 누를 수 없다.
w.open_settings('app');[app.processEvents() for _ in range(4)]
panel=w.settings_panel;tab=w._chrome.history
center=tab.mapTo(w,tab.rect().center())
assert panel.geometry().top()<=2 and w.childAt(center) is not tab,(panel.geometry(),w.childAt(center))
w.grab().save(str(root/'build/settings-modal.png'));panel.close_panel();app.processEvents()
assert w.childAt(center) is tab
# 테마 버튼은 메뉴 없이 누를 때마다 바뀐다.
import app_settings
# 설정의 선택 목록: 휠로는 안 바뀌고 클릭해서 고른다.
w.open_settings('app');[app.processEvents() for _ in range(4)]
from settings_panel import Dropdown
theme_box=w.settings_panel.controls['theme'];assert isinstance(theme_box,Dropdown)
theme_box.open_popup();app.processEvents();theme_box.popup.grab().save(str(root/'build/dropdown-popup.png'));theme_box.popup.close()
theme_box.choose(1);[app.processEvents() for _ in range(6)];assert app_settings.get('theme')=='light'
w.settings_panel.controls['theme'].choose(0);[app.processEvents() for _ in range(6)];assert app_settings.get('theme')=='dark'
w.settings_panel.close_panel()
img=w.grab().toImage();assert img.pixelColor(img.width()//2,img.height()-30).lightness()<60
w.hide()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20)
  self.assertEqual(result.returncode,0,result.stderr)
