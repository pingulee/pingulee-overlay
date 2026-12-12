"""Champion-specific R availability, icon names and level-based rank estimates."""
import json
from functools import lru_cache

EARLY_R = frozenset(('Udyr', 'Elise', 'Jayce', 'Nidalee', 'Karma'))

# Repeated, ammunition, toggle, form-switch or resource-gated ultimates do not
# give the requested single 'ultimate unavailable' window after each cast.
EXCLUDED_ULTIMATES = frozenset((
    'Teemo', 'Karma', 'Kassadin', 'Udyr', 'Elise', 'Jayce', 'Nidalee',
    'Anivia', 'Quinn', 'Corki', 'KogMaw', 'Samira', 'Belveth', 'Shyvana',
))


def r_available(champion, level):
    return champion not in EXCLUDED_ULTIMATES and int(level or 1) >= (1 if champion in EARLY_R else 6)


def estimated_rank(champion, level):
    level = max(1, int(level or 1))
    normal = sum(level >= threshold for threshold in (6, 11, 16))
    if champion == 'Jayce':
        return 1
    if champion == 'Udyr':
        return 6 if level >= 16 else min(5, (level + 1) // 2)
    return normal + 1 if champion in EARLY_R else normal


@lru_cache(maxsize=1)
def champion_data():
    from paths import resource_root
    path = resource_root() / 'data/champions.json'
    return json.loads(path.read_text(encoding='utf-8'))


def icon_name(champion):
    return champion_data().get(champion, {}).get('ult', {}).get('icon', f'{champion}R.png')


def install_engine():
    from engine.timer import PlayerState
    PlayerState.ult_rank = property(lambda player: estimated_rank(player.champion_id, player.level))
