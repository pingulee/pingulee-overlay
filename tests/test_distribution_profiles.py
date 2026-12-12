import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]

class DistributionTests(unittest.TestCase):
 def test_locke_profiles_click_targets_and_right_click(self):
  script=r"""
import os,sys,pathlib,tempfile
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload);sys.frozen=True
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import Qt,QEvent,QPointF
from PySide6.QtGui import QMouseEvent
from engine.data_store import DataStore
from engine.timer import TimerEngine
import widget,minimal_ui,high_dpi,chat_ocr
chat_ocr.game_rect=lambda *args:(0,0,1920,1080)
app=QApplication([]);minimal_ui.install();high_dpi.install()
from PySide6.QtCore import QSettings
settings_dir=tempfile.TemporaryDirectory()
QSettings.setDefaultFormat(QSettings.IniFormat)
QSettings.setPath(QSettings.IniFormat,QSettings.UserScope,settings_dir.name)
store=DataStore();assert store.champions['Locke']['ult']['cooldown']==[120,100,80]
e=TimerEngine();e.register('RED_1','Locke');e.players['RED_1'].level=11;e.mark_ult('RED_1')
assert e.players['RED_1'].ult_cd_at_use>0
for profile,width in [('pingulee_4k',164),('pingulee_hd',123),('pingulee_hd_cn',123)]:
 sys.executable=profile+'.exe'
 w=widget.OverlayWidget();minimal_ui.configure(w);w._save_timer.stop()
 row=dict(slot='RED_1',champion_id='Locke',level=11,spell_d_id='SummonerFlash',spell_f_id='SummonerDot',spell_d_remaining=200,ult_remaining=90)
 w.set_snapshot(dict(connected=True,enemies=[row]));w.show();app.processEvents()
 assert w.width()==width,(profile,w.width())
 assert w._champ_pixmap('Locke') is not None
 assert w._champ_ult_pixmap('Locke') is not None
 pix=w.grab();pix.save(str(root/'build'/('preview-'+profile+'.png')))
 rect=w._champ_rects['RED_1'];point=QPointF(rect.center())
 assert w.mask().contains(rect.center())
 calls=[];w._show_context_menu=lambda *args:calls.append('menu');w._show_champ_menu=w._show_context_menu
 w.mousePressEvent(QMouseEvent(QEvent.MouseButtonPress,point,point,Qt.RightButton,Qt.RightButton,Qt.NoModifier))
 assert not calls
 w.request_toggle_cosmic.connect(lambda slot:calls.append(slot))
 w.mousePressEvent(QMouseEvent(QEvent.MouseButtonPress,point,point,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier))
 assert calls==['RED_1'],calls
 marks=[];w.request_mark.connect(lambda slot,kind:marks.append((slot,kind)))
 for slot,kind,box in w._click_rects:
  assert w.mask().contains(box.center())
  pt=QPointF(box.center())
  w.mousePressEvent(QMouseEvent(QEvent.MouseButtonPress,pt,pt,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier))
 assert marks==[('RED_1','F')],marks  # 돌고 있는 D·R은 클릭 대상이 아니다
 ratio=w.devicePixelRatioF()
 assert w.x()>=0 and w.y()>=0
 assert (w.x()+w.width())*ratio<1920-1080*.285
 assert (w.y()+w.height())*ratio<=1080
 w.hide();w._tick.stop();w._save_timer.stop()
""".replace('ROOT',repr(str(ROOT)),1)
  import os
  for scale in ('1','1.25','1.5'):
   with self.subTest(dpi_scale=scale):
    env=dict(os.environ,QT_SCALE_FACTOR=scale)
    result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20,env=env)
    self.assertEqual(result.returncode,0,result.stderr)
