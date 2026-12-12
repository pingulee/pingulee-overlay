import json
import os
import pathlib
import sys
import tempfile
import threading
import unittest
import urllib.request
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))


class DiscordLoginFlowTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {'LOCALAPPDATA': self.folder.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.folder.cleanup()

    def run_flow(self, body_for_state):
        import discord_auth
        result = {}
        done = threading.Event()

        def on_done(profile, error):
            result.update(profile=profile, error=error)
            done.set()

        flow = discord_auth.LoginFlow(on_done)
        fake_profile = {'id': '1', 'name': '핑구리', 'username': 'pingulee', 'avatar': None}
        with mock.patch('PySide6.QtGui.QDesktopServices.openUrl'), \
                mock.patch.object(discord_auth, 'fetch_profile', return_value=fake_profile):
            flow.start()
            page = urllib.request.urlopen(discord_auth.REDIRECT_URI, timeout=5).read().decode('utf-8')
            self.assertIn("fetch('/token'", page)
            request = urllib.request.Request(f'http://127.0.0.1:{discord_auth.REDIRECT_PORT}/token',
                                             data=json.dumps(body_for_state(flow.state)).encode(),
                                             headers={'Content-Type': 'application/json'})
            urllib.request.urlopen(request, timeout=5)
            self.assertTrue(done.wait(5))
        return discord_auth, result

    def test_token_from_browser_saves_profile(self):
        discord_auth, result = self.run_flow(lambda state: {'token': 'abc', 'state': state})
        self.assertIsNone(result['error'])
        self.assertEqual(discord_auth.load_profile()['name'], '핑구리')
        discord_auth.sign_out()
        self.assertIsNone(discord_auth.load_profile())

    def test_wrong_state_is_rejected(self):
        discord_auth, result = self.run_flow(lambda state: {'token': 'abc', 'state': 'other'})
        self.assertIsNone(result['profile'])
        self.assertEqual(result['error'], 'state mismatch')
        self.assertIsNone(discord_auth.load_profile())

    def test_authorize_url_has_no_secret_and_uses_local_redirect(self):
        import discord_auth
        url = discord_auth.authorize_url('s')
        self.assertIn('response_type=token', url)
        self.assertIn('redirect_uri=http%3A%2F%2F127.0.0.1%3A53134%2Fcallback', url)
        self.assertNotIn('secret', url)


if __name__ == '__main__':
    unittest.main()
