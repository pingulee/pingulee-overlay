"""사용자가 선택한 오버레이 표시 설정을 저장한다."""
import json
import os
import pathlib

DEFAULTS = dict(spell_overlay=True, enemy_ultimate=True, ally_ultimate=True,
                item_value=True, trinket=True, augment_tiers=True)
LABELS = dict(spell_overlay='Enemy spell overlay', enemy_ultimate='Enemy ultimate timers',
              ally_ultimate='Ally ultimate timers', item_value='Item value difference',
              trinket='Trinket reminder', augment_tiers='Augment tiers')


class FeatureSettings:
    def __init__(self, path=None):
        self.path = pathlib.Path(path) if path else pathlib.Path(os.environ.get('LOCALAPPDATA', pathlib.Path.home()))/'pinglee'/'features.json'
        self.values = dict(DEFAULTS)
        try:
            data = json.loads(self.path.read_text(encoding='utf-8'))
            self.values.update({key:value for key,value in data.items() if key in DEFAULTS and type(value) is bool})
        except (OSError, ValueError, AttributeError):
            pass

    def enabled(self, key):
        return self.values.get(key, True)

    def set(self, key, value):
        self.set_many({key:value})

    def set_many(self, changes):
        if any(key not in DEFAULTS for key in changes):
            raise KeyError(next(key for key in changes if key not in DEFAULTS))
        updated = dict(self.values, **{key:bool(value) for key,value in changes.items()})
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix('.tmp')
        temporary.write_text(json.dumps(updated, ensure_ascii=False, indent=2), encoding='utf-8')
        temporary.replace(self.path)
        self.values = updated


_settings = None


def settings():
    global _settings
    if _settings is None:
        _settings = FeatureSettings()
    return _settings
