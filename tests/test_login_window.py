import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

SCRIPT = r'''
import sys,pathlib,json,os
root=pathlib.Path(sys.argv[1]);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root)
from PySide6.QtWidgets import QApplication
app=QApplication([])
import login_window,discord_auth
from companion_chrome import load_fonts
load_fonts()
w=login_window.LoginWindow();w.show();[app.processEvents() for _ in range(4)]
assert w.button.isEnabled()
w.grab().save(str(root/'build/login-window-preview.png'))
w.finish(None,'cancelled');assert w.button.isEnabled() and 'cancelled' in w.status.text()
w.close()
discord_auth.save_profile({'id':'1','name':'핑구리','username':'pingulee','avatar':None})
assert login_window.require_login() is True
print('ok')
'''


class LoginWindowTest(unittest.TestCase):
    def test_login_window_and_skip_when_signed_in(self):
        with tempfile.TemporaryDirectory() as folder:
            env = dict(os.environ, QT_QPA_PLATFORM='offscreen', LOCALAPPDATA=folder)
            result = subprocess.run([sys.executable, '-c', SCRIPT, str(ROOT)], capture_output=True, text=True, env=env, timeout=120)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn('ok', result.stdout)


if __name__ == '__main__':
    unittest.main()
