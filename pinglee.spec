# -*- mode: python ; coding: utf-8 -*-
# 빌드: py -3.12 -m PyInstaller --noconfirm pinglee.spec
import pathlib
from PyInstaller.utils.hooks import collect_submodules

ROOT = pathlib.Path(SPECPATH)
# src 안의 모듈은 이름으로 늦게 가져오는 곳이 있어 전부 넣는다.
app_modules = [p.stem for p in (ROOT / 'src').glob('*.py')] + ['engine.' + p.stem for p in (ROOT / 'src/engine').glob('*.py')]
ocr_imports = collect_submodules('winrt') + collect_submodules('mss') + ['PIL.Image']

a = Analysis(
    ['launcher.py'],
    pathex=['src'],
    binaries=[],
    datas=[('assets', 'assets'), ('data', 'data'), ('third_party', 'third_party')],
    hiddenimports=app_modules + ocr_imports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)
# Qt는 Windows에 들어 있는 ICU를 쓴다. 빌드 PC PATH의 다른 ICU가 섞이면 실행이 깨진다.
a.binaries = [entry for entry in a.binaries if not entry[0].lower().startswith(('icuuc', 'icudt'))]
pyz = PYZ(a.pure)

# 한 파일로 묶지 않고 폴더로 만든다 (설치 프로그램이 Program Files에 넣음, 켤 때 풀기 과정이 없어 빠름).
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='pinglee',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=['assets/pingulee.ico'],
    manifest='app.manifest',
)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=True, upx_exclude=[], name='pinglee')
