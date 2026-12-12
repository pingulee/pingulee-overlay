import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class CosmicToggleTests(unittest.TestCase):
 def test_portrait_toggle_badge_and_manual_override_survive_refresh(self):
  script='''
import os,sys,pathlib,types,time
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
sys.path.append(str(root/'src'));sys._MEIPASS=str(payload);sys.frozen=True
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import Qt,QEvent,QPointF
from PySide6.QtGui import QMouseEvent
import minimal_ui,high_dpi,widget,cosmic_sync,main
from engine.timer import TimerEngine
app=QApplication([]);minimal_ui.install();high_dpi.install()
w=widget.OverlayWidget();minimal_ui.configure(w);w._save_timer.stop()
e=TimerEngine();e.register('RED_1','Nocturne');p=e.players['RED_1'];p.level=11;p.spell_d_id='SummonerFlash';e.mark_spell('RED_1','D',at=time.time()-20)
base=p.spell_d_cd_at_use
row=dict(slot='RED_1',champion_id='Nocturne',level=11,spell_d_id='SummonerFlash',spell_f_id='SummonerSmite',cosmic_insight=False)
def snapshot():return {'connected':True,'enemies':[dict(row)]}
class Overlay:
 def __init__(self):self.widget=w;self.data_source=types.SimpleNamespace(_engine=e)
 def _apply_snapshot(self,s):cosmic_sync.publish(e,s);w.set_snapshot(s)
overlay=Overlay();cosmic_sync.known={('RED_1','Nocturne'):False}
overlay._apply_snapshot(snapshot());w.show();app.processEvents()
off=w.grab().toImage()
w.request_toggle_cosmic.connect(lambda slot:main.OverlayApp._on_toggle_cosmic(types.SimpleNamespace(_player=e.players.get,widget=w),slot))
def click():
 pt=QPointF(30,30)
 w.mousePressEvent(QMouseEvent(QEvent.MouseButtonPress,pt,pt,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier));app.processEvents()
click();assert p.cosmic_insight;assert p.spell_d_cd_at_use<base
on=w.grab().toImage();on.save(str(root/'build/cosmic-enabled.png'))
assert on!=off
scale=on.devicePixelRatio()
# The badge lives in the upper-right of the portrait; outer pixels stay empty.
assert on.pixelColor(0,0).alpha()==0
assert on.pixelColor(round(5*scale),round(25*scale)).alpha()==0  # 스펠체크 배경 패널 없음
assert on.pixelColor(round(26*scale),round(26*scale)).alpha()>0
assert on.pixelColor(round(35*scale),round(16*scale))!=off.pixelColor(round(35*scale),round(16*scale))
overlay._apply_snapshot(snapshot());app.processEvents();assert p.cosmic_insight and w.snapshot['enemies'][0]['cosmic_insight']
click();assert not p.cosmic_insight;assert abs(p.spell_d_cd_at_use-base)<.001
cosmic_sync.known={('RED_1','Nocturne'):True}
overlay._apply_snapshot(snapshot());app.processEvents();assert not p.cosmic_insight
assert w.grab().toImage()==off
cosmic_sync.observe_match(100,[p]);cosmic_sync.observe_match(1,[p]);assert not cosmic_sync.manual
w.hide();w._tick.stop();w._save_timer.stop()
'''.replace('ROOT',repr(str(ROOT)),1)
  r=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=15)
  self.assertEqual(r.returncode,0,r.stderr)
if __name__=='__main__':unittest.main()
