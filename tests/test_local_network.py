import marshal
import os
import pathlib
import subprocess
import sys
import types
import unittest
from unittest.mock import Mock, patch

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
from engine.live_client import LiveClientAdapter
import network_policy
import version


def code_objects(code):
    yield code
    for value in code.co_consts:
        if isinstance(value, types.CodeType):
            yield from code_objects(value)


class LocalNetworkingTests(unittest.TestCase):
    def test_environment_and_constructor_cannot_change_destination(self):
        with patch.dict(os.environ, {'LCA_BASE': 'https://remote.invalid',
                                     'HTTPS_PROXY': 'http://remote.invalid:8080'}):
            client = LiveClientAdapter(base='https://remote.invalid')
        self.assertEqual(client.base_url, 'https://127.0.0.1:2999/liveclientdata')
        self.assertFalse(client._session.trust_env)
        self.assertEqual(client._session.proxies, {})

    def test_fetch_fixed_url_no_redirects_preserves_parser(self):
        client = LiveClientAdapter()
        data = {'gameData': {'gameTime': 123}, 'allPlayers': []}
        client._session.get = Mock(return_value=Mock(status_code=200, json=lambda: data))
        self.assertEqual(client.fetch().game_time, 123)
        client._session.get.assert_called_once_with(
            'https://127.0.0.1:2999/liveclientdata/allgamedata',
            timeout=0.6, allow_redirects=False)

    def test_practice_dummy_error_entry_is_removed_before_parser(self):
        client = LiveClientAdapter()
        champion = {'rawChampionName': 'game_character_displayname_Gragas'}
        dummy = {'rawChampionName': '', 'championName': '',
                 'summonerSpells': {'error': 'Unable to find player'},
                 'items': {'error': 'Unable to find player'}}
        data = {'allPlayers': [champion, dummy], 'gameData': {'gameTime': 100}}
        client._session.get = Mock(return_value=Mock(status_code=200, json=lambda: data))
        parsed = types.SimpleNamespace(game_time=100, players=[])
        client._parse = Mock(return_value=parsed)
        self.assertIs(client.fetch(), parsed)
        self.assertEqual(client._parse.call_args.args[0]['allPlayers'], [champion])
        self.assertEqual(len(data['allPlayers']), 2)

    def test_redirect_response_is_not_followed_or_parsed(self):
        client = LiveClientAdapter()
        response = Mock(status_code=302)
        client._session.get = Mock(return_value=response)
        self.assertIsNone(client.fetch())
        response.json.assert_not_called()
        self.assertFalse(client.available())

    def test_update_metadata_has_no_remote_link(self):
        self.assertFalse(version.check_update()['has_update'])
        self.assertNotIn('download_url', version.check_update())

    def test_policy_allows_only_loopback_game_port(self):
        network_policy._audit('socket.connect', (None, ('127.0.0.1', 2999)))
        network_policy._audit('socket.getaddrinfo', ('127.0.0.1', 2999, 0, 1, 0))
        for address in [('192.0.2.1', 443), ('127.0.0.1', 8080), ('::1', 2999)]:
            with self.assertRaises(PermissionError):
                network_policy._audit('socket.connect', (None, address))
        for event, args in [('socket.getaddrinfo', ('remote.invalid', 443)),
                            ('socket.sendto', (None, b'test', ('192.0.2.1', 53))),
                            ('webbrowser.open', ('https://remote.invalid',))]:
            with self.assertRaises(PermissionError):
                network_policy._audit(event, args)

    def test_installed_policy_blocks_socket_before_external_connect(self):
        script = """
import sys, socket
sys.path.insert(0, sys.argv[1])
from network_policy import install
install()
for operation in [lambda: socket.getaddrinfo('remote.invalid', 443),
                  lambda: socket.socket().connect(('192.0.2.1', 443))]:
    try:
        operation()
    except PermissionError:
        pass
    else:
        raise AssertionError('external operation was allowed')
"""
        result = subprocess.run([sys.executable, '-c', script, str(ROOT / 'src')],
                                capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_riot_match_history_server_allowed_only_inside_sgp_block(self):
        import network_policy
        with self.assertRaises(PermissionError):
            network_policy._audit('socket.getaddrinfo', ('apne1-red.pp.sgp.pvp.net', 443))
        with network_policy.sgp_connection():
            network_policy._audit('socket.getaddrinfo', ('apne1-red.pp.sgp.pvp.net', 443))
            with self.assertRaises(PermissionError):
                network_policy._audit('socket.getaddrinfo', ('evil.example.com', 443))

    def test_sources_have_no_license_or_old_product_server(self):
        # 라이선스 확인, heartbeat, 예전 제품 서버 주소가 소스에 남아 있으면 안 된다.
        for path in (ROOT / 'src').rglob('*.py'):
            text = path.read_text(encoding='utf-8').lower()
            for word in ('allthatai', 'heartbeat', 'license_token'):
                self.assertNotIn(word, text, f'{path.name}: {word}')

if __name__ == '__main__':
    unittest.main()
