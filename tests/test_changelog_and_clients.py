import datetime
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))


class ClientInstallTest(unittest.TestCase):
    def test_tencent_and_riot_clients_in_akari_order(self):
        import client_install
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            (root / 'TCLS').mkdir()
            (root / 'TCLS' / 'client.exe').write_bytes(b'')
            (root / 'WeGameLauncher').mkdir()
            (root / 'WeGameLauncher' / 'launcher.exe').write_bytes(b'')
            riot = root / 'RiotClientServices.exe'
            riot.write_bytes(b'')
            with mock.patch.object(client_install, 'tencent_league_root', return_value=root), \
                    mock.patch.object(client_install, 'riot_client_path', return_value=str(riot)):
                kinds = [kind for kind, _, _ in client_install.installed_clients()]
            self.assertEqual(kinds, ['tcls', 'wegame', 'riot'])
            with mock.patch.object(client_install, 'tencent_league_root', return_value=None), \
                    mock.patch.object(client_install, 'riot_client_path', return_value=None):
                self.assertEqual(client_install.installed_clients(), [])


class ChangelogDataTest(unittest.TestCase):
    def test_bundled_changelog_is_valid(self):
        data = json.loads((ROOT / 'data' / 'changelog.json').read_text(encoding='utf-8'))
        versions = data['versions']
        self.assertTrue(versions)
        for entry in versions:
            datetime.date.fromisoformat(entry['date'])
            for section in entry['sections']:
                for code in ('ko', 'en', 'zh'):
                    self.assertIn(code, section['title'])
                    for group in section['groups']:
                        self.assertIn(code, group['title'])
                        self.assertTrue(group['items'][code])

    def test_relative_dates(self):
        import changelog_panel
        today = datetime.date(2026, 12, 12)
        with mock.patch.object(changelog_panel, 'tr', side_effect=lambda text, **v: text.format(**v)):
            self.assertEqual(changelog_panel.relative_date('2026-12-12', today), 'Today')
            self.assertEqual(changelog_panel.relative_date('2026-12-02', today), 'Last week')
            self.assertEqual(changelog_panel.relative_date('2026-11-20', today), '3 weeks ago')
            self.assertEqual(changelog_panel.relative_date('2026-09-01', today), '3 months ago')


PANEL = r'''
import sys,pathlib
root=pathlib.Path(sys.argv[1]);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root)
from PySide6.QtWidgets import QApplication,QWidget
app=QApplication([])
from companion_chrome import load_fonts
load_fonts()
host=QWidget();host.resize(1200,800);host.setStyleSheet('background:#141416;font-family:"Inter","Malgun Gothic";font-size:11px;');host.show()
import changelog_panel
panel=changelog_panel.ChangelogPanel(host);panel.open()
[app.processEvents() for _ in range(5)]
assert panel.isVisible() and panel.version_buttons
host.grab().save(str(root/'build/changelog-preview.png'))
print('ok')
'''


class ChangelogPanelTest(unittest.TestCase):
    def test_panel_opens(self):
        env = dict(os.environ, QT_QPA_PLATFORM='offscreen')
        result = subprocess.run([sys.executable, '-c', PANEL, str(ROOT)], capture_output=True, text=True, env=env, timeout=120)
        self.assertEqual(result.returncode, 0, result.stderr[-2000:])


if __name__ == '__main__':
    unittest.main()
