"""pinglee 실행 진입점. 개발 중에는 src 폴더를, 실행 파일에서는 압축 해제 폴더를 모듈 경로로 쓴다."""
import pathlib
import sys
import traceback

_here = pathlib.Path(__file__).resolve().parent
if not getattr(sys, 'frozen', False):
    sys.path.insert(0, str(_here / 'src'))
from network_policy import install
install()


def data_folder():
    """기록을 남길 곳. Program Files의 exe 옆은 쓰기가 막혀 있으므로 %LOCALAPPDATA%\\pinglee 를 쓴다."""
    import os
    folder = pathlib.Path(os.environ.get('LOCALAPPDATA', pathlib.Path.home())) / 'pinglee'
    folder.mkdir(parents=True, exist_ok=True)
    return folder

try:
    if '--ocr-check' in sys.argv:
        import json
        from winrt.windows.media.ocr import OcrEngine
        from winrt.windows.globalization import Language
        from winrt.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat
        from winrt.windows.storage.streams import DataWriter
        import mss
        from PIL import Image
        import threading
        from chat_ocr import wait_ocr
        result = {}
        def recognize_sample():
            writer = DataWriter()
            writer.write_bytes(bytes([0,0,0,255])*256*64)
            bitmap = SoftwareBitmap.create_copy_from_buffer(writer.detach_buffer(),BitmapPixelFormat.BGRA8,256,64)
            from client_locale import ocr_engine
            engine = ocr_engine()
            if engine is None:
                raise RuntimeError('Required OCR language is not installed')
            recognized = wait_ocr(engine.recognize_async(bitmap))
            bitmap.close()
            writer.close()
            with mss.mss() as capture:
                capture.grab(dict(left=0,top=0,width=16,height=16))
            result['worker_ok'] = True
        def test_worker():
            try: recognize_sample()
            except Exception as error: result['error'] = repr(error)
        worker = threading.Thread(target=test_worker)
        worker.start()
        worker.join(10)
        status = {'worker':result,'languages': [x.language_tag for x in OcrEngine.available_recognizer_languages],
                  'korean': OcrEngine.try_create_from_language(Language('ko')) is not None,
                  'chinese': any(x.language_tag.lower().startswith('zh') for x in OcrEngine.available_recognizer_languages)}
        (data_folder()/'ocr_check.json').write_text(json.dumps(status),encoding='utf-8')
        raise SystemExit(0)
    import main
    raise SystemExit(main.main())
except Exception:
    log = data_folder() / 'overlay_error.log'
    log.write_text(traceback.format_exc(), encoding='utf-8')
    raise
