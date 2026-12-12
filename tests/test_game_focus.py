import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]


class GameFocusTest(unittest.TestCase):
 def test_overlay_windows_hide_when_game_is_not_in_front(self):
  script=r"""
import os,sys,pathlib,types
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
os.environ['QT_QPA_PLATFORM']='offscreen'
sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication,QWidget
app=QApplication([])
import game_focus
main=QWidget();extra=QWidget();closed=QWidget()
main.show();extra.show()
overlay=types.SimpleNamespace(widget=main,feature_controller=types.SimpleNamespace(window=extra,gold_window=closed))
gate=game_focus.GameFocusGate(overlay);gate.timer.stop()
calls=[];front={'game':False}
gate.api=types.SimpleNamespace(FindWindowW=lambda a,b:77 if front['game'] else 0,IsIconic=lambda h:False,
 ShowWindow=lambda hwnd,mode:calls.append((hwnd,mode)),GetWindowRect=lambda hwnd,box:0)
gate.poll()
assert sorted(calls)==sorted([(int(main.winId()),0),(int(extra.winId()),0)]),calls
assert main._game_hidden
calls.clear();gate.poll();assert calls==[],calls
front['game']=True;gate.poll()
assert sorted(calls)==sorted([(int(main.winId()),4),(int(extra.winId()),4)]),calls
assert not main._game_hidden
# 게임 밖이어도 위치 편집 중이면 보인다.
calls.clear();front['game']=False;main._layout_editor=types.SimpleNamespace(editing=True);gate.poll()
assert calls==[] and not main._game_hidden,calls
# 게임 창이 새로 생기면 다시 띄우기를 예약하고, 다시 띄워도 Qt 표시 상태는 유지된다.
main._layout_editor=None;front['game']=True;gate.game=None
from unittest.mock import patch
with patch.object(game_focus.QTimer,'singleShot') as later:
 gate.watch_game()
 assert [c.args[0] for c in later.call_args_list]==[300,2000,6000],later.call_args_list
 gate.watch_game();assert later.call_count==3
gate.refresh();assert main.isVisible() and extra.isVisible()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=30)
  self.assertEqual(result.returncode,0,result.stderr)
