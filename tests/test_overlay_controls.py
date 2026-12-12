import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]

class OverlayControls(unittest.TestCase):
 def test_switches_control_rendered_overlay_pixels(self):
  script=r"""
import os,sys,pathlib,tempfile,types,time
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import Qt
import feature_settings
from hud_reader import VisibleTimer,boxes
from feature_overlay import FeatureWindow
import widget,minimal_ui
app=QApplication([]);minimal_ui.install()
with tempfile.TemporaryDirectory() as directory:
 feature_settings._settings=feature_settings.FeatureSettings(pathlib.Path(directory)/'features.json')
 preferences=feature_settings.settings()
 timer=VisibleTimer();timer.observe(42,False);timer.observe(42,False)
 controller=types.SimpleNamespace(tab_down=True,scoreboard={'left_side':'ORDER','rows':[{'difference':200,'left':500,'right':300}],'totals':None},allies=[types.SimpleNamespace(champion_id='Ahri',level=11)],timers={'ally0':timer},trinket_ready=True,augment_matches=[{'x':.5,'y':.5,'entry':{'tier':1,'name':'시험'}}])
 window=FeatureWindow(controller);window.resize(1920,1080)
 image=window.grab().toImage()
 points={'ally_ultimate':(1669,698),'augment_tiers':(962,470),'item_value':(960,341)}
 for key,point in points.items():
  # 궁 쿨은 숫자만 그리므로 점 하나 대신 원 주변을 살핀다.
  near=[(point[0]+dx,point[1]+dy) for dx in range(-12,13,2) for dy in range(-12,13,2)] if key=='ally_ultimate' else [point]
  assert any(image.pixelColor(*p).alpha()>0 for p in near),(key,point)
  preferences.set(key,False)
  hidden=window.grab().toImage()
  assert all(hidden.pixelColor(*p).alpha()==0 for p in near),(key,point)
  preferences.set(key,True)
 w=widget.OverlayWidget();w.setAttribute(Qt.WA_TranslucentBackground,True)
 row=dict(slot='RED_1',champion_id='Ahri',level=11,spell_d_id='SummonerFlash',spell_f_id='SummonerDot')
 w.set_snapshot(dict(connected=True,spell_tracking_enabled=True,enemies=[row]))
 w.grab();assert any(kind=='R' for slot,kind,box in w._click_rects)
 preferences.set('enemy_ultimate',False);w.grab()
 assert not any(kind=='R' for slot,kind,box in w._click_rects)
 assert {kind for slot,kind,box in w._click_rects}=={'D','F'}
 preferences.set('spell_overlay',False);image=w.grab().toImage()
 assert not w._click_rects
 assert image.pixelColor(image.width()//2,image.height()//2).alpha()==0
 w.hide();w._tick.stop();w._save_timer.stop();window.hide()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20)
  self.assertEqual(result.returncode,0,result.stderr)
