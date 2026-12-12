"""Screen OCR worker; frames remain in memory and are never uploaded or logged."""
import re
import ctypes
import threading
import time
from PySide6.QtCore import QObject, Signal, QTimer
from chat_notifications import NotificationGate, compact, red_word, resolve_enemy_name


def game_rect(foreground=False):
    from ctypes import wintypes
    api = ctypes.windll.user32
    api.FindWindowW.restype = ctypes.c_void_p
    api.GetForegroundWindow.restype = ctypes.c_void_p
    hwnd = api.FindWindowW(None, 'League of Legends (TM) Client')
    if not hwnd or (foreground and api.GetForegroundWindow() != hwnd):
        return None
    rect = wintypes.RECT()
    point = wintypes.POINT(0,0)
    if not api.GetClientRect(ctypes.c_void_p(hwnd),ctypes.byref(rect)):
        return None
    api.ClientToScreen(ctypes.c_void_p(hwnd),ctypes.byref(point))
    if rect.right < 640 or rect.bottom < 480:
        return None
    return point.x,point.y,rect.right,rect.bottom


def wait_ocr(operation, timeout=4):
    from winrt.windows.foundation import AsyncStatus
    deadline = time.monotonic()+timeout
    while operation.status == AsyncStatus.STARTED:
        if time.monotonic() >= deadline:
            operation.cancel()
            raise TimeoutError('Local OCR timed out')
        time.sleep(.01)
    return operation.get_results()


def text_foreground(image):
    """채팅 글자색(빨강·청록·금색·회색)만 흰색으로 남긴다. PIL 내장 연산이라 파이썬 반복보다 수백 배 빠르다."""
    from PIL import ImageChops
    r,g,b=image.convert('RGB').split()
    def at_least(channel,value):return channel.point(lambda v:255 if v>=value else 0)
    def below(channel,value):return channel.point(lambda v:255 if v<value else 0)
    def both(*masks):
        result=masks[0]
        for mask in masks[1:]:result=ImageChops.multiply(result,mask)
        return result
    high_gb=ImageChops.lighter(g,b)
    red=both(at_least(r,170),at_least(ImageChops.subtract(r,high_gb),80),below(ImageChops.difference(g,b),36))
    cyan=both(at_least(b,130),at_least(g,100),below(r,140),at_least(ImageChops.subtract(g,r),35))
    gold=both(at_least(r,170),at_least(g,100),below(b,90))
    low=ImageChops.darker(ImageChops.darker(r,g),b);high=ImageChops.lighter(high_gb,r)
    gray=both(at_least(low,110),below(ImageChops.subtract(high,low),35))
    mask=ImageChops.lighter(ImageChops.lighter(red,cyan),ImageChops.lighter(gold,gray))
    return mask.convert('RGB')


def merged_ocr_lines(lines):
    """Rejoin layout fragments only when they occupy the same visual row."""
    from types import SimpleNamespace
    rows=[]
    for line in lines:
        words=list(line.words)
        if not words:
            continue
        top=min(word.bounding_rect.y for word in words)
        bottom=max(word.bounding_rect.y+word.bounding_rect.height for word in words)
        left=min(word.bounding_rect.x for word in words)
        right=max(word.bounding_rect.x+word.bounding_rect.width for word in words)
        rows.append([top,bottom,left,right,words])
    groups=[]
    for top,bottom,left,right,words in sorted(rows,key=lambda row:(row[0],row[2])):
        match=None
        for group in groups:
            overlap=min(bottom,group[1])-max(top,group[0])
            height=min(bottom-top,group[1]-group[0])
            separate=right<=group[2] or left>=group[3]
            if separate and height>0 and overlap>=height*.6:
                match=group
                break
        if match is None:
            groups.append([top,bottom,left,right,words])
        else:
            match[0]=min(match[0],top);match[1]=max(match[1],bottom)
            match[2]=min(match[2],left);match[3]=max(match[3],right)
            match[4].extend(words)
    for top,bottom,left,right,words in sorted(groups,key=lambda group:(group[0],group[2])):
        words=sorted(words,key=lambda word:word.bounding_rect.x)
        yield SimpleNamespace(text=' '.join(word.text for word in words),words=words)


def chinese_target(words, enemies, names, image):
    """Match an enemy notification and validate the target glyphs' red color."""
    from types import SimpleNamespace
    from chat_notifications import notification_tail
    text=''.join(compact(word.text) for word in words)
    candidates=[]
    for player in enemies:
        name=compact(names.get(player['champion_id'],''))
        if not name:
            continue
        for match in re.finditer(re.escape(name),text):
            target=text[match.start():]
            if notification_tail(target,name) is not None:
                candidates.append((match.start(),match.end(),name,target))
    if not candidates:
        # Correct one CJK edit or a split radical immediately before a usage marker, and
        # only when exactly one name in the current enemy roster matches.
        from chat_notifications import cjk_name_key,one_cjk_edit
        for marker in re.finditer(r'已使用|已经使用|已陋用|已使(?=[RrＲｒ])|使用了|施放了',text):
            observed_match=re.search(r'[\u3400-\u9fff0Oo·•.．]+$',text[:marker.start()])
            if observed_match is None:
                continue
            possible={}
            for player in enemies:
                name=compact(names.get(player['champion_id'],''))
                key=cjk_name_key(name)
                if len(key)<2:
                    continue
                # A missing sender delimiter can join the blue sender to the
                # red target. Search suffixes, but test color on that suffix only.
                first=max(observed_match.start(),marker.start()-len(key)-3)
                for start in range(first,marker.start()-1):
                    observed=cjk_name_key(text[start:marker.start()])
                    if len(observed)<2 or not one_cjk_edit(key,observed):
                        continue
                    score=0 if key==observed else 1
                    candidate=(start,marker.start(),name,name+text[marker.start():])
                    if name not in possible or score<possible[name][0]:
                        possible[name]=(score,candidate)
            if possible:
                best=min(score for score,candidate in possible.values())
                closest=[candidate for score,candidate in possible.values() if score==best]
                if len(closest)==1:
                    candidates.extend(closest)
    for start,end,name,target in candidates:
        offset=0
        for word in words:
            length=len(compact(word.text))
            begin=max(start,offset)
            finish=min(end,offset+length)
            if begin<finish and length:
                rect=word.bounding_rect
                part=SimpleNamespace(x=rect.x+rect.width*(begin-offset)/length,
                    y=rect.y,width=rect.width*(finish-begin)/length,height=rect.height)
                if red_word(image,part):
                    return target,{name}
            offset+=length
    return '',set()


def korean_target(words, enemies, names, image):
    """Find the honorific after a red enemy name, even inside a sender word."""
    from types import SimpleNamespace
    text=''.join(compact(word.text) for word in words)
    for marker in re.finditer('님이|님티',text):
        matches=[]
        for player in enemies:
            expected=compact(names.get(player['champion_id'],''))
            if not expected:
                continue
            # A Latin 0H/OH OCR split occupies one extra character per 애.
            # Resolve the whole observed name before deciding its red bounds.
            for length_extra in range(3):
                start=marker.start()-len(expected)-length_extra
                if start<0:
                    continue
                observed=text[start:marker.start()]
                resolved=resolve_enemy_name(observed,enemies,names)
                if resolved!=expected:
                    continue
                offset=0
                for word in words:
                    length=len(compact(word.text))
                    begin=max(start,offset);finish=min(marker.start(),offset+length)
                    if begin<finish and length:
                        rect=word.bounding_rect
                        part=SimpleNamespace(x=rect.x+rect.width*(begin-offset)/length,
                            y=rect.y,width=rect.width*(finish-begin)/length,height=rect.height)
                        if red_word(image,part):
                            matches.append(expected)
                            break
                    offset+=length
        if len(set(matches))==1:
            name=matches[0]
            return name+text[marker.start():],{name}
    return '',set()


class ChatOcr(QObject):
    detected = Signal(str,str,float)
    missing_ocr = Signal()

    def __init__(self, overlay):
        super().__init__(overlay.widget)
        self.overlay = overlay
        self.gate = NotificationGate()
        self.busy = False
        self.retry_after = 0
        self.last_status_write = 0
        self.status = {}
        self.available = True
        self.detected.connect(self.apply)
        self.missing_ocr.connect(self.show_missing_ocr)
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.poll)
        self.timer.start(500)

    def show_missing_ocr(self):
        self.overlay.tray.showMessage('pingulee - OCR required',
            'Install Korean / Chinese OCR using Install_OCR.cmd, then restart pingulee.')

    def report(self, **values):
        self.status.update(values)
        if time.monotonic()-self.last_status_write < 2:
            return
        self.last_status_write = time.monotonic()
        try:
            import json,sys,pathlib
            folder = pathlib.Path(sys.executable).parent if getattr(sys,'frozen',False) else pathlib.Path.cwd()
            (folder/'ocr_status.json').write_text(json.dumps(self.status),encoding='utf-8')
        except OSError:
            pass

    def apply(self, slot, kind, age):
        # Revalidate against the current enemy snapshot, never allies.
        snapshot = self.overlay.widget.snapshot
        if not snapshot.get('spell_tracking_enabled', True):
            return
        if not snapshot.get('connected') or not any(p.get('slot') == slot for p in snapshot.get('enemies', [])):
            return
        engine = self.overlay.data_source._engine
        player = engine.players.get(slot)
        if player is None:
            return
        at = time.time()-age
        if kind == 'R':
            from ability_rules import r_available
            if not r_available(player.champion_id,player.level):
                return
            previous = player.ult_used_at
        elif kind in ('D','F'):
            previous = getattr(player, 'spell_'+kind.lower()+'_used_at', None)
        else:
            return
        if previous is None or previous < at-2:
            if kind == 'R':
                engine.mark_ult(slot,at=at)
            else:
                engine.mark_spell(slot,kind,at=at)
            self.report(applied=True,last_applied_game_time=snapshot.get('game_time'),
                        last_applied_champion=player.champion_id,last_applied_kind=kind)

    def poll(self):
        if self.busy or not self.available or time.monotonic() < self.retry_after:
            return
        snapshot = self.overlay.widget.snapshot
        if not snapshot.get('spell_tracking_enabled', True):
            self.gate.started = None
            self.gate.seen.clear()
            self.report(state='inactive_game_mode')
            return
        enemies = [dict(p) for p in snapshot.get('enemies', [])]
        if not snapshot.get('connected') or not enemies:
            self.report(state='waiting_for_game')
            return
        now = float(snapshot.get('game_time',0))
        self.gate.begin_frame(now,enemies)
        rect = game_rect(True)
        if rect is None:
            self.report(state='game_not_foreground')
            return
        self.busy = True
        threading.Thread(target=self.work,args=(rect,now,enemies),daemon=True).start()

    def work(self, rect, now, enemies):
        try:
            self.recognize(rect,now,enemies)
        except Exception as error:
            # Retry transient capture/recognizer failures instead of disabling forever.
            import logging
            logging.getLogger(__name__).exception('Local screen OCR unavailable')
            self.retry_after = time.monotonic()+2
            self.report(state='retrying',error=type(error).__name__+': '+str(error))
        finally:
            self.busy = False

    def recognize(self, rect, now, enemies):
        import mss
        from PIL import Image,ImageOps
        from winrt.windows.media.ocr import OcrEngine
        from winrt.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat
        from winrt.windows.storage.streams import DataWriter
        from client_locale import ocr_engines, select_ocr_language
        engines = ocr_engines()
        if not engines:
            self.available = False
            self.report(state='missing_ocr_language')
            self.missing_ocr.emit()
            return
        self.report(state='recognizing',error=None,game_time=now,ocr_languages=[tag for tag,_ in engines])
        captured_at = time.time()
        x,y,w,h = rect
        # Chat is below the left half; scale with the game's physical resolution.
        region = dict(left=x,top=y+int(h*(1320/2160)),width=int(w*(1170/3840)),height=int(h*(370/2160)))
        with mss.mss() as capture:
            shot = capture.grab(region)
            image = Image.frombytes('RGB',shot.size,shot.rgb)
        # Cap dimensions to the Windows OCR limit while preserving native 4K text.
        limit = OcrEngine.max_image_dimension
        if max(image.size) > limit:
            image.thumbnail((limit,limit))
        from client_locale import is_chinese
        self.frame_checks = []
        for language,ocr in engines:
            select_ocr_language(language)
            variants=('color','contrast','mask') if is_chinese() else ('color','mask')
            for variant in variants:
                filtered=variant=='mask'
                source = image
                if (is_chinese() or image.width < 900) and not filtered:
                    scale = min(4.4 if variant=='contrast' else 3.0,limit/max(image.size))
                    source = image.resize((round(image.width*scale),round(image.height*scale)),Image.Resampling.LANCZOS)
                if filtered:
                    scale = min(2.0,limit/max(image.size))
                    source = image.resize((round(image.width*scale),round(image.height*scale)))
                reading = text_foreground(image).resize(source.size,Image.Resampling.NEAREST) if filtered else source
                if variant=='contrast':
                    reading=ImageOps.invert(ImageOps.autocontrast(reading.convert('L'))).convert('RGB')
                writer = DataWriter()
                writer.write_bytes(reading.convert('RGBA').tobytes('raw','BGRA'))
                bitmap = SoftwareBitmap.create_copy_from_buffer(writer.detach_buffer(),
                    BitmapPixelFormat.BGRA8,reading.width,reading.height)
                try:
                    result = wait_ocr(ocr.recognize_async(bitmap))
                    ChatOcr.read_result(self,result,source,ocr,now,enemies,captured_at)
                finally:
                    bitmap.close()
                    writer.close()
    def read_result(self,result,image,ocr,now,enemies,captured_at):
        from winrt.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat
        from winrt.windows.storage.streams import DataWriter
        self.report(state='running',lines=len(result.lines))
        from client_locale import champion_names, champion_name_sets, is_chinese
        names = champion_names()
        candidates = clocks = accepted = 0
        for line in merged_ocr_lines(result.lines):
            names = champion_names()
            # Inspect only the target after the sender's colon, not sender color.
            words = list(line.words)
            if is_chinese():
                corrected_text,red='',set()
                for candidate_names in champion_name_sets():
                    corrected_text,red=chinese_target(words,enemies,candidate_names,image)
                    if red:
                        names=candidate_names
                        break
            else:
                corrected_text,red=korean_target(words,enemies,names,image)
            if not red:
                continue
            candidates += 1
            # Colored sender text confuses timestamp OCR. Read the neutral gray
            # timestamp separately, keeping minutes instead of guessing them.
            height = max(word.bounding_rect.height for word in words)
            top = min(word.bounding_rect.y for word in words)
            left = max(0,round(min(word.bounding_rect.x for word in words))-2)
            if is_chinese():
                from statistics import median
                # Ignore spurious practice-toolbar fragments before the chat
                # timestamp; use the default chat inset and the text baseline.
                top=median(word.bounding_rect.y for word in words)
                height=median(word.bounding_rect.height for word in words)
                left=max(0,round(image.width*(105/1170))-3)
            clock = image.crop((left,max(0,round(top)-3),
                                min(image.width,round(left+height*6)),
                                min(image.height,round(top+height)+3))).convert('RGB')
            clock.putdata([(255,255,255) if min(pixel)>110 and max(pixel)-min(pixel)<35
                           else (0,0,0) for pixel in clock.getdata()])
            clock = clock.resize((clock.width*3,clock.height*3))
            clock_writer = DataWriter()
            clock_writer.write_bytes(clock.convert('RGBA').tobytes('raw','BGRA'))
            clock_bitmap = SoftwareBitmap.create_copy_from_buffer(clock_writer.detach_buffer(),
                BitmapPixelFormat.BGRA8,clock.width,clock.height)
            clock_result = wait_ocr(ocr.recognize_async(clock_bitmap))
            from chat_notifications import select_clock
            stamp = select_clock(line.text,clock_result.text,now)
            clock_bitmap.close()
            clock_writer.close()
            if stamp is None:
                continue
            clocks += 1
            self.report(candidates=candidates,valid_clocks=clocks,notification_age=now-(int(stamp.split(':')[0])*60+int(stamp.split(':')[1])))
            text = stamp+' '+corrected_text
            command = self.gate.accept(text,red,now,enemies,names)
            checks = getattr(self,'frame_checks',[])
            checks.append(dict(champions=[p['champion_id'] for p in enemies
                if compact(names.get(p['champion_id'],'')) in red],clock=stamp,
                age=round(now-(int(stamp.split(':')[0])*60+int(stamp.split(':')[1])),2),
                command=list(command[:2]) if command else None,
                reason=getattr(self.gate,'last_reason',None),
                levels={p['champion_id']:p.get('level') for p in enemies
                    if compact(names.get(p['champion_id'],'')) in red}))
            self.frame_checks=checks[-12:]
            self.report(target_checks=self.frame_checks)
            if command:
                accepted += 1
                slot,kind,age = command
                self.detected.emit(slot,kind,age+time.time()-captured_at)
        self.report(candidates=candidates,valid_clocks=clocks,accepted=accepted)

