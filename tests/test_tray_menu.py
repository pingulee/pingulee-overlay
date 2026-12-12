import os
import pathlib
import subprocess
import tempfile
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

SCRIPT = r'''
import sys,types,pathlib
root=pathlib.Path(sys.argv[1]);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root)
from PySide6.QtWidgets import QApplication
app=QApplication([])
import app_settings,main
before=app_settings.get('animations')
fake=types.SimpleNamespace()
fake._settings_menu=__import__('PySide6.QtWidgets',fromlist=['QMenu']).QMenu()
fake._account_menu=__import__('PySide6.QtWidgets',fromlist=['QMenu']).QMenu()
fake._settings_panel=lambda:None
fake._sign_out=lambda:None
fake._open_account=lambda sign_in:None
fake.TRAY_SETTINGS=main.OverlayApp.TRAY_SETTINGS
changes=[]
fake._set_app_setting=lambda key,value:changes.append((key,value))
fake._set_choice=lambda key,code:changes.append((key,code))
main.OverlayApp._fill_settings_menu(fake)
actions=[a for a in fake._settings_menu.actions() if a.isCheckable()]
assert len(actions)==6,len(actions)
animations=actions[2];assert animations.isChecked()==bool(before)
animations.toggle();assert changes[-1]==('animations',not before),changes
titles=[a.text() for a in fake._settings_menu.actions()]
assert any(a.menu() for a in fake._settings_menu.actions())
main.OverlayApp._fill_account_menu(fake)
assert fake._account_menu.actions(),'account menu empty'
import discord_auth
discord_auth.save_profile({'id':'1','name':'핑구리','username':'p','avatar':None})
main.OverlayApp._fill_account_menu(fake)
assert len(fake._account_menu.actions())==3,'signed-in menu'
print('ok')
'''


class TrayMenuTest(unittest.TestCase):
    def test_tray_has_app_settings_and_account(self):
        with tempfile.TemporaryDirectory() as folder:
            env = dict(os.environ, QT_QPA_PLATFORM='offscreen', LOCALAPPDATA=folder)
            result = subprocess.run([sys.executable, '-c', SCRIPT, str(ROOT)], capture_output=True, text=True, env=env, timeout=120)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])
        self.assertIn('ok', result.stdout)


if __name__ == '__main__':
    unittest.main()
