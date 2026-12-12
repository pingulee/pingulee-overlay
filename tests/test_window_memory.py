import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]


class WindowMemoryTest(unittest.TestCase):
 def test_position_and_size_survive_reopen(self):
  script=r"""
import os,sys,pathlib,tempfile
root=pathlib.Path(ROOT);payload=root;sys.path.insert(0,str(root/'src'))
sys._MEIPASS=str(payload)
handles=[]
from PySide6.QtWidgets import QApplication,QWidget
from PySide6.QtCore import QSettings
d=tempfile.mkdtemp();QSettings.setDefaultFormat(QSettings.IniFormat);QSettings.setPath(QSettings.IniFormat,QSettings.UserScope,d)
app=QApplication([])
from window_memory import remember
screen=app.primaryScreen().availableGeometry()
w=QWidget();w.resize(500,400);remember(w,'test');w.show();app.processEvents()
w.setGeometry(screen.x()+120,screen.y()+90,700,520);app.processEvents();w.close();app.processEvents()
saved=w.geometry()
again=QWidget();again.resize(300,200);remember(again,'test');again.show();app.processEvents()
assert again.size()==saved.size(),(again.size(),saved.size())
assert abs(again.geometry().x()-saved.x())<=2 and abs(again.geometry().y()-saved.y())<=2,(again.geometry(),saved)
again.close()
# 최대화 상태도 기억한다.
m=QWidget();remember(m,'max');m.showMaximized();app.processEvents();m.close();app.processEvents()
n=QWidget();remember(n,'max');assert n.isMaximized() or bool(n.windowState())
""".replace('ROOT',repr(str(ROOT)),1)
  result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=30)
  self.assertEqual(result.returncode,0,result.stderr)
