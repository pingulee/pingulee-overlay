"""Render icons from original assets at the current window's pixel density."""
from PySide6.QtCore import Qt
from PySide6.QtGui import QPixmap


class DensityPixmap(QPixmap):
    def __init__(self, original, logical_size, ratio):
        self._original = original
        self._ratio = ratio
        pixels = max(1, round(logical_size * ratio))
        super().__init__(original.scaled(pixels, pixels, Qt.KeepAspectRatio,
                                        Qt.SmoothTransformation))
        self.setDevicePixelRatio(ratio)

    def scaled(self, width, height, aspect=Qt.KeepAspectRatio,
               transformation=Qt.SmoothTransformation):
        # The overlay painter asks for logical sizes a second time. Always
        # resample the original, never the already reduced preview pixmap.
        result = self._original.scaled(max(1, round(width * self._ratio)),
                                       max(1, round(height * self._ratio)),
                                       aspect, transformation)
        result.setDevicePixelRatio(self._ratio)
        return result


def _icon(self, directory, identifier, logical_size, suffix='.png'):
    if not identifier:
        return None
    ratio = float(self.devicePixelRatioF())
    path = directory / f'{identifier}{suffix}'
    if not hasattr(self, '_density_icons'):
        self._density_icons = {}
        self._original_icons = {}
    key = (str(path), logical_size, ratio)
    if key not in self._density_icons:
        if str(path) not in self._original_icons:
            original = QPixmap(str(path))
            if original.isNull():
                return None
            # Riot's raster assets contain a baked dark rim; do not draw it.
            inset = max(1, min(original.width(), original.height()) // 32)
            original = original.copy(inset, inset, original.width() - 2 * inset,
                                     original.height() - 2 * inset)
            self._original_icons[str(path)] = original
        self._density_icons[key] = DensityPixmap(self._original_icons[str(path)],
                                                logical_size, ratio)
    return self._density_icons[key]


def _champ(self, champion):
    import widget
    return _icon(self, widget.ICONS_CHAMP, champion, 40)


def _spell(self, spell):
    import widget
    from spell_rules import canonical_spell_id
    return _icon(self, widget.ICONS_SPELL, canonical_spell_id(spell), 24)


def _item(self, item):
    import widget
    return _icon(self, widget.ICONS_ITEM, item, 24)


def _ultimate(self, champion):
    import widget
    from ability_rules import icon_name
    return _icon(self, widget.ICONS_ULT, icon_name(champion), 24, '') if champion else None


def install():
    """예전 호출과의 호환용. 아이콘 함수는 widget 모듈이 직접 붙인다."""
    import widget  # noqa: F401
