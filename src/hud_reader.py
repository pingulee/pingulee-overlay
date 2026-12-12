"""화면에 실제로 표시된 궁·장신구 숫자만 읽는다."""
import re
import time
from dataclasses import dataclass


def duration(text):
    text=re.sub(r'\s+','',text).replace('：',':')
    if re.fullmatch(r'\d{1,2}:[0-5]\d',text):
        minutes,seconds=map(int,text.split(':'))
        value=minutes*60+seconds
    elif re.fullmatch(r'\d{1,3}',text):
        value=int(text)
    else:
        return None
    return value if 0<value<=600 else None


def green_ready(image):
    image=image.convert('RGB')
    w,h=image.size
    center=image.crop((w*.3,h*.25,w*.7,h*.7))
    pixels=list(center.getdata())
    return bool(pixels) and sum(g>110 and g>r*1.3 and g>b*1.05 for r,g,b in pixels)/len(pixels)>.35


def vivid_icon(image):
    pixels=list(image.convert('RGB').getdata())
    colored=sum(max(r,g,b)>100 and max(r,g,b)-min(r,g,b)>55 for r,g,b in pixels)
    return bool(pixels) and colored/len(pixels)>.28


@dataclass
class VisibleTimer:
    """게임이 보여 준 쿨 숫자로 끝나는 시각을 좁혀 간다.

    게임은 남은 시간을 올림해서 보여 주므로 숫자 N을 본 순간 실제 남은 시간은 N-1 초과 N 이하다.
    읽을 때마다 끝나는 시각의 범위를 겹쳐 좁히고, 그 가운데 값으로 매끄럽게 센다.
    두 번 연속 앞뒤가 맞아야 보여 준다(잘못 읽은 숫자 방지)."""
    value: float | None = None   # 확정된 끝나는 시각(가운데 값)
    seen_at: float = 0
    ready: bool = False
    low: float | None = None
    high: float | None = None
    window_at: float = 0
    confirmed: bool = False

    def observe(self,value,ready,now=None):
        now=time.monotonic() if now is None else now
        if ready:
            self.ready=True;self.value=None;self.seen_at=now;self.low=self.high=None;self.confirmed=False
            return
        if value is None:
            return
        self.ready=False
        low,high=now+value-1,now+value
        if self.low is not None and now-self.window_at<3:
            joined_low,joined_high=max(low,self.low),min(high,self.high)
            if joined_low<=joined_high:
                low,high=joined_low,joined_high;self.confirmed=True
            elif joined_low-joined_high<.75:
                # 캡처 시각 오차로 살짝 어긋난 경우: 맞닿은 곳으로 본다.
                low=high=(joined_low+joined_high)/2;self.confirmed=True
            else:
                self.confirmed=False   # 새로 궁을 썼거나 잘못 읽음: 다시 시작
        else:
            self.confirmed=False
        self.low,self.high,self.window_at=low,high,now
        if self.confirmed:
            self.value=(low+high)/2;self.seen_at=now

    def state(self,now=None):
        now=time.monotonic() if now is None else now
        if now-self.seen_at>3.5:
            return None,None
        if self.ready:
            return 'ready',None
        if self.value is not None and self.confirmed:
            return 'cooldown',max(0,self.value-now)
        return None,None


def boxes(width,height):
    factor=height/1080
    rows=[]
    for index,offset in enumerate((251,179,107,35)):
        cx=width-offset*factor;cy=height-382*factor
        rows.append(('ally'+str(index),(round(cx-13*factor),round(cy-10*factor),round(26*factor),round(21*factor))))
    rows.append(('trinket',(round(width/2+208*factor),round(height-88*factor),round(28*factor),round(27*factor))))
    return rows


def recognize(image,engine):
    from PIL import Image
    from chat_ocr import wait_ocr
    from winrt.windows.graphics.imaging import SoftwareBitmap,BitmapPixelFormat
    from winrt.windows.storage.streams import DataWriter
    source=image.convert('RGB')
    source=source.resize((source.width*4,source.height*4),Image.Resampling.LANCZOS)
    writer=DataWriter();bitmap=None
    try:
        writer.write_bytes(source.convert('RGBA').tobytes('raw','BGRA'))
        bitmap=SoftwareBitmap.create_copy_from_buffer(writer.detach_buffer(),BitmapPixelFormat.BGRA8,source.width,source.height)
        return wait_ocr(engine.recognize_async(bitmap))
    finally:
        if bitmap is not None:bitmap.close()
        writer.close()


def read_hud(rect,read_augments=False,catalog=None,read_allies=True,read_trinket=True):
    import mss
    from PIL import Image
    from client_locale import ocr_engines
    engines=ocr_engines()
    if not engines:return {},[]
    engine=engines[0][1]
    x,y,w,h=rect
    readings={}
    # 다섯 작은 영역만 캡처한다. 게임 시계나 채팅은 읽지 않는다.
    with mss.mss() as capture:
        for name,(left,top,width,height) in boxes(w,h):
            if (name.startswith('ally') and not read_allies) or (name=='trinket' and not read_trinket):continue
            shot=capture.grab(dict(left=x+left,top=y+top,width=width,height=height))
            source=Image.frombytes('RGB',shot.size,shot.rgb)
            if name.startswith('ally') and green_ready(source):
                readings[name]=(None,True)
                continue
            # 중심부만 읽어 우하단 단축키 숫자를 쿨타임으로 오인하지 않는다.
            timer_source=source.crop((round(source.width*.08),round(source.height*.10),round(source.width*.90),round(source.height*.76))) if name=='trinket' else source
            text=recognize(timer_source,engine).text
            value=duration(text)
            readings[name]=(value,name=='trinket' and value is None and not re.search(r'\d',text) and vivid_icon(timer_source))
        matches=[]
        if read_augments and catalog:
            from opgg_stats import normalized
            crop=dict(left=x+round(w*.18),top=y+round(h*.22),width=round(w*.64),height=round(h*.48))
            shot=capture.grab(crop);source=Image.frombytes('RGB',shot.size,shot.rgb)
            # 증강 선택 창에만 큰 영역 인식을 사용한다.
            from chat_ocr import wait_ocr
            from winrt.windows.graphics.imaging import SoftwareBitmap,BitmapPixelFormat
            from winrt.windows.storage.streams import DataWriter
            writer=DataWriter();bitmap=None
            try:
                writer.write_bytes(source.convert('RGBA').tobytes('raw','BGRA'))
                bitmap=SoftwareBitmap.create_copy_from_buffer(writer.detach_buffer(),BitmapPixelFormat.BGRA8,source.width,source.height)
                for _,recognizer in engines:
                    result=wait_ocr(recognizer.recognize_async(bitmap))
                    for line in result.lines:
                        key=normalized(line.text)
                        entry=next((entry for entry in catalog if any(len(normalized(alias))>=3 and key==normalized(alias) for alias in entry.get('aliases',[entry['name']]))),None)
                        if entry:
                            words=list(line.words)
                            if not words:continue
                            left=min(v.bounding_rect.x for v in words);top=min(v.bounding_rect.y for v in words)
                            matches.append(dict(entry=entry,x=(crop['left']-x+left)/w,y=(crop['top']-y+top)/h))
            finally:
                if bitmap is not None:bitmap.close()
                writer.close()
            distinct={normalized(row['entry']['name']):row for row in matches}
            matches=list(distinct.values()) if len(distinct)>=2 else []
    return readings,matches
