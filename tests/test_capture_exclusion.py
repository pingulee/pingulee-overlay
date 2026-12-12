import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]

class CaptureExclusionTest(unittest.TestCase):
 def test_native_affinity_is_applied_and_survives_handle_recreation(self):
  if sys.platform!='win32' or sys.getwindowsversion().build<19041:
   self.skipTest('Native capture exclusion requires Windows 10 2004+')
  script=r"""
import os,sys,pathlib,ctypes
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication,QWidget
from PySide6.QtCore import Qt
from capture_exclusion import install,WDA_EXCLUDEFROMCAPTURE,windows_build
from unittest.mock import patch
assert windows_build()>=19041
app=QApplication([])
w=QWidget();w.setWindowFlags(Qt.FramelessWindowHint|Qt.WindowStaysOnTopHint)
w.setAttribute(Qt.WA_TranslucentBackground);w.resize(1,1)
protector=install(w);w.show();app.processEvents()
assert protector.enabled,protector.error
with patch('sys.getwindowsversion',side_effect=AssertionError('compatibility version must not be used')):
 protector.apply()
 assert protector.enabled,protector.error
api=ctypes.WinDLL('user32',use_last_error=True)
api.GetWindowDisplayAffinity.argtypes=[ctypes.c_void_p,ctypes.POINTER(ctypes.c_uint)]
value=ctypes.c_uint()
assert api.GetWindowDisplayAffinity(int(w.winId()),ctypes.byref(value))
assert value.value==WDA_EXCLUDEFROMCAPTURE,value.value
w.setWindowFlag(Qt.WindowDoesNotAcceptFocus,True);w.show();app.processEvents();app.processEvents()
assert protector.enabled,protector.error
assert api.GetWindowDisplayAffinity(int(w.winId()),ctypes.byref(value))
assert value.value==WDA_EXCLUDEFROMCAPTURE,value.value
# A capture setting reset is repaired by periodic verification.
api.SetWindowDisplayAffinity.argtypes=[ctypes.c_void_p,ctypes.c_uint]
assert api.SetWindowDisplayAffinity(int(w.winId()),0)
protector.verify()
assert api.GetWindowDisplayAffinity(int(w.winId()),ctypes.byref(value))
assert value.value==WDA_EXCLUDEFROMCAPTURE
with patch('capture_exclusion.windows_build',return_value=18363):
 protector.apply()
 assert not protector.enabled
 assert protector.last_diagnostic['supported'] is False
 # 오래된 Windows 10: 검은 칸으로라도 가린다.
 assert protector.mode==0x01,protector.mode
 assert protector.last_diagnostic['mode']=='black box'
# 오버레이에서 뜬 메뉴도 캡처에서 빠진다.
from PySide6.QtWidgets import QMenu
menu=QMenu(w);menu.addAction('x');menu.popup(w.mapToGlobal(w.rect().center()));app.processEvents()
assert api.GetWindowDisplayAffinity(int(menu.winId()),ctypes.byref(value)) and value.value==WDA_EXCLUDEFROMCAPTURE,value.value
menu.close()
protector.apply()
assert protector.enabled
w.hide();w.close()
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=15)
  self.assertEqual(result.returncode,0,result.stderr)
