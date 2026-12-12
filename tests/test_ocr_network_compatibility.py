"""Regression: actual WinRT OCR must work with the network audit policy enabled."""
import pathlib
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

class OcrNetworkCompatibility(unittest.TestCase):
    def test_real_ocr_worker_under_external_network_block(self):
        script = '''
import os,sys,threading,pathlib
root=pathlib.Path(ROOT)
sys.path.insert(0,str(root/'src'))
handles=[]
import network_policy
network_policy.install()
from chat_ocr import wait_ocr
from winrt.windows.media.ocr import OcrEngine
from winrt.windows.globalization import Language
from winrt.windows.graphics.imaging import SoftwareBitmap,BitmapPixelFormat
from winrt.windows.storage.streams import DataWriter
out=[]
def work():
    writer=DataWriter()
    writer.write_bytes(bytes([0,0,0,255])*256*64)
    bitmap=SoftwareBitmap.create_copy_from_buffer(writer.detach_buffer(),BitmapPixelFormat.BGRA8,256,64)
    engine=OcrEngine.try_create_from_language(Language('ko'))
    assert engine is not None
    result=wait_ocr(engine.recognize_async(bitmap))
    out.append(result.text)
    bitmap.close()
    writer.close()
t=threading.Thread(target=work)
t.start()
t.join(8)
assert len(out)==1,out
'''.replace('ROOT',repr(str(ROOT)),1)
        result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=12)
        self.assertEqual(result.returncode,0,result.stderr)

class HeimerdingerOcr(unittest.TestCase):
    def test_long_enemy_name_through_real_ocr_and_dedup(self):
        script = r"""
import os,sys,threading,pathlib,types
root=pathlib.Path(ROOT);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root);sys.frozen=True
handles=[]
import network_policy;network_policy.install()
from PIL import Image,ImageDraw,ImageFont
from chat_ocr import ChatOcr
from chat_notifications import NotificationGate
import mss
image=Image.new('RGB',(3840,2160),(20,50,70))
font=ImageFont.truetype('C:/Windows/Fonts/malgun.ttf',28)
draw=ImageDraw.Draw(image)
x=105
for text,color in [('06:08 ',(190,190,190)),('이블린 (이블린): ',(50,180,230)),('하이머딩거',(255,51,51)),(' 님이 점멸 사용',(255,180,0))]:
    draw.text((x,1610),text,font=font,fill=color)
    x+=draw.textlength(text,font=font)
class Capture:
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def grab(self,region):
        x,y,w,h=(region[k] for k in ('left','top','width','height'))
        im=image.crop((x,y,x+w,y+h))
        return types.SimpleNamespace(size=im.size,rgb=im.tobytes())
mss.mss=Capture
commands=[]
obj=types.SimpleNamespace(gate=NotificationGate(),available=True,report=lambda **v:None,detected=types.SimpleNamespace(emit=lambda *args:commands.append(args)))
players=[dict(slot='RED_4',champion_id='Heimerdinger',level=6,spell_d_id='SummonerFlash',spell_f_id='SummonerTeleport')]
obj.gate.begin_frame(360,players)
ChatOcr.recognize(obj,(0,0,3840,2160),370,players)
ChatOcr.recognize(obj,(0,0,3840,2160),370,players)
assert len(commands)==1,commands
assert commands[0][:2]==('RED_4','D'),commands
""".replace('ROOT',repr(str(ROOT)),1)
        result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=20)
        self.assertEqual(result.returncode,0,result.stderr)
        # Reproduce the observed OCR spelling, through color, time, and R gating.
        sion = script.replace("'하이머딩거'","'사이은'").replace("'Heimerdinger'","'Sion'")
        sion = sion.replace("' 님이 점멸 사용'","' 님이 R - 멈출 수 없는 맹공 사용'")
        sion = sion.replace("'RED_4'","'RED_5'").replace("('RED_5','D')","('RED_5','R')")
        result=subprocess.run([sys.executable,'-c',sion],capture_output=True,text=True,timeout=20)
        self.assertEqual(result.returncode,0,result.stderr)


        for cid,name,ability,kind,spell in (
                ('Tristana','트리스타나','R - 대구경 탄환 사용','R','SummonerFlash'),
                ('Teemo','티모','탈진 사용','D','SummonerExhaust')):
            sample_base=script.replace("'하이머딩거'",repr(name)).replace("'Heimerdinger'",repr(cid))
            sample_base=sample_base.replace("' 님이 점멸 사용'",repr(' 님이 '+ability))
            sample_base=sample_base.replace("('RED_4','D')",repr(('RED_4',kind)))
            sample_base=sample_base.replace("'SummonerFlash'",repr(spell))
            for hd in (False,True):
                sample=sample_base
                if hd:
                    sample=sample.replace('(3840,2160)','(1920,1080)').replace('(0,0,3840,2160)','(0,0,1920,1080)')
                    sample=sample.replace("malgun.ttf',28","malgun.ttf',14").replace('x=105','x=52').replace('(x,1610)','(x,805)')
                result=subprocess.run([sys.executable,'-c',sample],capture_output=True,text=True,timeout=20)
                self.assertEqual(result.returncode,0,result.stderr)


class ChineseHdOcr(unittest.TestCase):
    def test_chinese_hd_spell_notifications_through_native_ocr(self):
        script = r"""
import os,sys,pathlib,types
root=pathlib.Path(ROOT);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root);sys.frozen=True
sys.executable='pingulee_hd_cn.exe'
handles=[]
import network_policy;network_policy.install()
from PIL import Image,ImageDraw,ImageFont
from chat_ocr import ChatOcr
from chat_notifications import NotificationGate
import client_locale,mss
for cid,name,label,spell in [('Ashe','艾希','闪现','SummonerFlash'),('Udyr','乌迪尔','闪现','SummonerFlash'),('Anivia','艾妮维亚','閃現','SummonerFlash')]:
 client_locale.live_names={cid:name}
 image=Image.new('RGB',(1920,1080),(20,50,70));draw=ImageDraw.Draw(image)
 font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',14);x=52
 for text,color in [('06:08 ',(190,190,190)),('sender：',(50,180,230)),(name,(255,51,51)),(' 已使用 '+label,(255,180,0))]:
  draw.text((x,805),text,font=font,fill=color);x+=draw.textlength(text,font=font)
 class Capture:
  def __enter__(self):return self
  def __exit__(self,*args):pass
  def grab(self,region):
   x,y,w,h=(region[k] for k in ('left','top','width','height'))
   im=image.crop((x,y,x+w,y+h));return types.SimpleNamespace(size=im.size,rgb=im.tobytes())
 mss.mss=Capture;commands=[]
 obj=types.SimpleNamespace(gate=NotificationGate(),available=True,report=lambda **v:None,detected=types.SimpleNamespace(emit=lambda *args:commands.append(args)))
 players=[dict(slot='RED_1',champion_id=cid,level=6,spell_d_id=spell)]
 obj.gate.begin_frame(360,players)
 ChatOcr.recognize(obj,(0,0,1920,1080),370,players)
 assert len(commands)==1 and commands[0][:2]==('RED_1','D'),(cid,commands)
""".replace('ROOT',repr(str(ROOT)),1)
        result=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stderr)
        korean=script.replace("sys.executable='pingulee_hd_cn.exe'","sys.executable='pingulee_hd.exe'")
        korean=korean.replace("'msyh.ttc'","'malgun.ttf'").replace('Fonts/msyh.ttc','Fonts/malgun.ttf')
        korean=korean.replace("('Ashe','艾希','闪现'","('Ashe','애쉬','점멸'").replace("('Udyr','乌迪尔','闪现'","('Udyr','우디르','점멸'")
        korean=korean.replace("('Anivia','艾妮维亚','閃現'","('Heimerdinger','하이머딩거','점멸'")
        korean=korean.replace("' 已使用 '+label","' 님이 '+label+' 사용'")
        result=subprocess.run([sys.executable,'-c',korean],capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stderr)


if __name__=='__main__':unittest.main()
