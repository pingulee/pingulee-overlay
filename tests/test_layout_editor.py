import pathlib, subprocess, sys, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]

class LayoutEditorTests(unittest.TestCase):
 def test_edit_blocks_clicks_and_save_restores_layout(self):
  script = r"""
import os,sys,pathlib,tempfile
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import Qt,QEvent,QPointF,QPoint,QSettings
from PySide6.QtGui import QMouseEvent
import widget,minimal_ui,chat_ocr
chat_ocr.game_rect=lambda *args:(0,0,3840,2160)
app=QApplication([]);minimal_ui.install()
with tempfile.TemporaryDirectory() as directory:
 QSettings.setDefaultFormat(QSettings.IniFormat)
 QSettings.setPath(QSettings.IniFormat,QSettings.UserScope,directory)
 w=widget.OverlayWidget();minimal_ui.configure(w)
 row=dict(slot='RED_1',champion_id='Locke',level=11,spell_d_id='SummonerFlash',spell_f_id='SummonerDot')
 snapshot=dict(connected=True,enemies=[row])
 w.set_snapshot(snapshot);w.show();app.processEvents()
 calls=[];w.request_toggle_cosmic.connect(lambda *args:calls.append(args));w.request_mark.connect(lambda *args:calls.append(args))
 editor=w._layout_editor
 assert editor.hotkey is None
 original=chat_ocr.game_rect;chat_ocr.game_rect=lambda *args:None
 editor.begin();assert not editor.editing
 chat_ocr.game_rect=original;editor.begin();app.processEvents()
 assert w.mask().isEmpty()
 for box in [w._champ_rects['RED_1']]+[box for slot,kind,box in w._click_rects]:
  pt=QPointF(box.center())
  app.sendEvent(w,QMouseEvent(QEvent.MouseButtonPress,pt,pt,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier))
 assert not calls,calls
 # Drag the resize grip and verify scaled bounds/hit targets.
 pt=QPointF(w.width()-2,w.height()-2)
 app.sendEvent(w,QMouseEvent(QEvent.MouseButtonPress,pt,pt,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier))
 app.sendEvent(w,QMouseEvent(QEvent.MouseMove,pt+QPointF(82,0),pt+QPointF(82,0),Qt.NoButton,Qt.LeftButton,Qt.NoModifier))
 assert editor.scale==1.5,editor.scale
 w.move(400,500);editor.button.click();app.processEvents()
 assert not editor.editing and not editor.button.isVisible()
 w.set_snapshot(snapshot);assert w.pos()==QPoint(400,500)
 assert w.width()==246,w.width()
 assert w.mask().contains(w._champ_rects['RED_1'].center())
 pt=QPointF(w._champ_rects['RED_1'].center())
 app.sendEvent(w,QMouseEvent(QEvent.MouseButtonPress,pt,pt,Qt.LeftButton,Qt.LeftButton,Qt.NoModifier))
 assert len(calls)==1,calls
 other=widget.OverlayWidget();minimal_ui.configure(other);other.set_snapshot(snapshot)
 assert other.pos()==QPoint(400,500) and other.width()==246
 for item in (w,other):
  item.hide();item._tick.stop();item._save_timer.stop()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20)
  self.assertEqual(result.returncode,0,result.stderr)

 def test_auto_resolution_keeps_separate_saved_layouts(self):
  script=r"""
import os,sys,pathlib,tempfile
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload);sys.executable='pinglee.exe'
handles=[]
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import QSettings,QPoint
import widget,minimal_ui,chat_ocr,display_profile
resolution=[3840,2160]
chat_ocr.game_rect=lambda *args:(0,0,*resolution)
app=QApplication([]);minimal_ui.install()
with tempfile.TemporaryDirectory() as directory:
 QSettings.setDefaultFormat(QSettings.IniFormat)
 QSettings.setPath(QSettings.IniFormat,QSettings.UserScope,directory)
 legacy=QSettings(QSettings.IniFormat,QSettings.UserScope,'pingulee','pingulee_4k')
 legacy.setValue('layout/position',QPoint(400,500));legacy.setValue('layout/scale',1.2);legacy.sync()
 w=widget.OverlayWidget();minimal_ui.configure(w)
 snapshot=dict(connected=True,enemies=[dict(slot='RED_1',champion_id='Sion',level=11)])
 w.set_snapshot(snapshot);editor=w._layout_editor
 # 예전 저장값은 그대로 읽고, 크기는 화면 높이에 비례한다(4K 2160 = 1080의 2배).
 assert editor.profile=='pinglee_4k' and editor.saved==QPoint(400,500)
 assert abs(display_profile.ui_scale()-2.4)<.001
 resolution[:]=[1920,1080];w.set_snapshot(snapshot)
 assert editor.profile=='pinglee_hd'
 w.move(192,270);editor.save()
 assert abs(display_profile.ui_scale()-editor.scale)<.001
 # 저장하면 화면 비율 위치가 공용으로 남아 4K에서도 같은 자리에 온다.
 resolution[:]=[3840,2160];w.set_snapshot(snapshot)
 assert editor.saved_position()==QPoint(384,540),editor.saved_position()
 assert w.pos()==QPoint(384,540),w.pos()
 assert abs(display_profile.ui_scale()-2*editor.scale)<.001
 w.close();w._tick.stop();w._save_timer.stop()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20)
  self.assertEqual(result.returncode,0,result.stderr)
