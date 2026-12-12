"""앱 색 테마. 화면 코드는 다크 색으로 쓰고, 라이트일 때 여기서 색을 바꿔 준다.

- 회색 계열은 밝기를 뒤집는다 (어두운 배경 -> 밝은 배경, 흰 글씨 -> 검은 글씨).
- 색이 있는 강조색은 색상은 두고 너무 밝거나 너무 어두운 것만 고친다.
"""
import colorsys
import re

from PySide6.QtGui import QColor as _QColor

_COLOR = re.compile(r'#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*[0-9.]+\s*,\s*[0-9.]+\s*,\s*[0-9.]+\s*(?:,\s*[0-9.]+\s*)?\)')
_RAW = '_theme_raw_css'
_RAW_TEXT = '_theme_raw_text'
_installed = False


def is_light():
    try:
        import app_settings
        return app_settings.get('theme') == 'light'
    except Exception:
        return False


def _map_rgb(r, g, b):
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    if s < 0.25 or l < 0.06:
        # 회색: 밝기 뒤집기. 어두운 쪽은 조금 덜 뒤집어 배경이 너무 하얗지 않게.
        l = 1 - 0.8 * l if l < 0.5 else (1 - l) * 1.2
        l = max(0.07, min(0.98, l))
    elif l < 0.25:
        # 짙은 색 배경(승리·패배 카드 바탕 등) -> 옅은 색 바탕
        l = 0.92 - l * 0.4
    elif l > 0.7:
        # 옅은 강조 글씨는 흰 바탕에서 안 보이므로 진하게
        l = 0.42
    elif l > 0.55:
        l -= 0.1
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return round(r * 255), round(g * 255), round(b * 255)


def map_rgba(r, g, b, a=255):
    if not is_light():
        return r, g, b, a
    if a < 255 and (r, g, b) == (0, 0, 0):
        return r, g, b, a          # 그림자·어둡게 덮기는 그대로
    if a < 255 and (r, g, b) == (255, 255, 255):
        return 0, 0, 0, a          # 흰 반투명(글씨·선) -> 검은 반투명
    return (*_map_rgb(r, g, b), a)


def _replace(match):
    text = match.group(0)
    if text.startswith('#'):
        hex_text = text[1:]
        if len(hex_text) == 3:
            hex_text = ''.join(c * 2 for c in hex_text)
        r, g, b = (int(hex_text[i:i + 2], 16) for i in (0, 2, 4))
        r, g, b, _ = map_rgba(r, g, b)
        return '#%02x%02x%02x' % (r, g, b)
    numbers = [float(x) for x in re.findall(r'[0-9.]+', text)]
    alpha = numbers[3] if len(numbers) > 3 else 1.0
    a255 = round(alpha * 255) if alpha <= 1 else round(alpha)
    r, g, b, _ = map_rgba(int(numbers[0]), int(numbers[1]), int(numbers[2]), a255)
    if len(numbers) > 3:
        return 'rgba(%d,%d,%d,%s)' % (r, g, b, numbers[3] if numbers[3] != int(numbers[3]) else int(numbers[3]))
    return 'rgb(%d,%d,%d)' % (r, g, b)


def css(text):
    """스타일시트 안의 색을 지금 테마에 맞게 바꾼다."""
    if not text or not is_light():
        return text
    return _COLOR.sub(_replace, text)


def QColor(*args):
    """그림 그릴 때 쓰는 색. PySide6 QColor와 같은 인자를 받고 테마 색으로 돌려준다."""
    color = _QColor(*args)
    if not color.isValid() or not is_light():
        return color
    r, g, b, a = map_rgba(color.red(), color.green(), color.blue(), color.alpha())
    return _QColor(r, g, b, a)


def install():
    """모든 위젯의 setStyleSheet가 테마 색을 쓰게 한다. 원래 글은 위젯 속성에 남겨 테마를 바꿀 때 다시 쓴다."""
    global _installed
    if _installed:
        return
    from PySide6.QtWidgets import QWidget
    original = QWidget.setStyleSheet

    def set_style_sheet(widget, text):
        if type(widget).__module__ == 'layout_editor':
            return original(widget, text)
        widget.setProperty(_RAW, text)
        original(widget, css(text))

    QWidget._theme_original_set_style_sheet = original
    QWidget.setStyleSheet = set_style_sheet
    # 글씨 안에 색을 적은 서식 글(<span style="color:...">)도 같은 방식으로 바꾼다.
    from PySide6.QtWidgets import QLabel
    original_text = QLabel.setText

    def set_text(label, text):
        if 'color' in text:
            label.setProperty(_RAW_TEXT, text)
            text = css(text)
        elif label.property(_RAW_TEXT) is not None:
            label.setProperty(_RAW_TEXT, None)
        original_text(label, text)

    QLabel._theme_original_set_text = original_text
    QLabel.setText = set_text
    _installed = True


def refresh():
    """테마를 바꾼 뒤 열려 있는 모든 위젯 색을 다시 칠한다."""
    from PySide6.QtWidgets import QApplication, QWidget, QLabel
    original = getattr(QWidget, '_theme_original_set_style_sheet', QWidget.setStyleSheet)
    for widget in QApplication.allWidgets():
        raw = widget.property(_RAW)
        if raw is not None:
            original(widget, css(raw))
        text = widget.property(_RAW_TEXT)
        if text is not None and hasattr(QLabel, '_theme_original_set_text'):
            QLabel._theme_original_set_text(widget, css(text))
        widget.update()
