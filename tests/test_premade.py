import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'src'))
from companion_model import premade_groups, sgp_rows


def game(gid, team_a, team_b):
    participants = [{'puuid': p, 'teamId': 100, 'win': True} for p in team_a]
    participants += [{'puuid': p, 'teamId': 200, 'win': False} for p in team_b]
    return {'json': {'gameId': gid, 'queueId': 420, 'participants': participants}}


class PremadeTests(unittest.TestCase):
    def test_sgp_rows_keep_teammates(self):
        rows = sgp_rows({'games': [game(1, ['a', 'b', 'x'], ['c'])]}, 'a')
        self.assertEqual(rows[0]['game_id'], 1)
        self.assertEqual(sorted(rows[0]['mates']), ['b', 'x'])

    def test_three_games_together_make_a_duo(self):
        games = [game(i, ['a', 'b'], ['z']) for i in range(3)] + [game(9, ['a', 'c'], ['z'])]
        players = {k: {'puuid': k, 'matches': sgp_rows({'games': games}, k)} for k in 'abc'}
        players['d'] = {'puuid': 'd', 'matches': []}
        groups = premade_groups({'ORDER': ['a', 'b', 'c', 'd']}, players)
        self.assertEqual(groups, [('ORDER', ['a', 'b'])])

    def test_same_game_seen_from_both_players_counts_once(self):
        games = [game(i, ['a', 'b'], ['z']) for i in range(2)]
        players = {k: {'puuid': k, 'matches': sgp_rows({'games': games}, k)} for k in 'ab'}
        self.assertEqual(premade_groups({'ORDER': ['a', 'b']}, players), [])

    def test_overlapping_pairs_merge_into_one_group(self):
        games = [game(i, ['a', 'b', 'c'], ['z']) for i in range(3)]
        players = {k: {'puuid': k, 'matches': sgp_rows({'games': games}, k)} for k in 'abc'}
        self.assertEqual(premade_groups({'CHAOS': ['c', 'a', 'b']}, players), [('CHAOS', ['c', 'a', 'b'])])


if __name__ == '__main__':
    unittest.main()
