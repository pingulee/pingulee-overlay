import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'src'))
from ability_rules import r_available, estimated_rank, icon_name, champion_data


class AbilityRules(unittest.TestCase):
    def test_nonstandard_icon_names(self):
        self.assertEqual(icon_name('Nocturne'), 'NocturneParanoia.png')
        self.assertEqual(icon_name('Twitch'), 'TwitchFullAutomatic.png')

    def test_every_packaged_champion_has_its_actual_r_icon(self):
        for champion in champion_data():
            self.assertTrue((ROOT / 'assets/icons/ults' / icon_name(champion)).is_file(), champion)

    def test_normal_r_starts_at_six_and_early_r_starts_at_one(self):
        self.assertFalse(r_available('Lissandra', 5))
        self.assertTrue(r_available('Lissandra', 6))
        self.assertEqual(estimated_rank('Lissandra', 5), 0)
        self.assertEqual(estimated_rank('Lissandra', 16), 3)
        for champion in ('Udyr', 'Elise', 'Jayce', 'Nidalee', 'Karma'):
            self.assertFalse(r_available(champion, 1), champion)
            self.assertGreater(estimated_rank(champion, 1), 0, champion)

    def test_repeat_and_transform_ultimates_are_excluded_at_every_level(self):
        from ability_rules import EXCLUDED_ULTIMATES
        for champion in EXCLUDED_ULTIMATES:
            for level in (1,6,11,18):
                self.assertFalse(r_available(champion,level),(champion,level))
        for champion in ('Sion','Tristana','Nocturne','Twitch','Swain','Nasus'):
            self.assertTrue(r_available(champion,6),champion)


if __name__ == '__main__':
    unittest.main()
