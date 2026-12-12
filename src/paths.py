"""그림·데이터 파일 위치. 실행 파일에서는 PyInstaller 압축 해제 폴더, 개발 중에는 저장소 맨 위 폴더."""
import pathlib
import sys


def resource_root() -> pathlib.Path:
    frozen = getattr(sys, '_MEIPASS', None)
    if frozen:
        return pathlib.Path(frozen)
    return pathlib.Path(__file__).resolve().parents[1]
