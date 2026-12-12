import os,sys,unittest
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
_payload=Path(__file__).resolve().parents[1]/'src'
sys.path.append(str(_payload))
_dll_handles=[]
from chat_notifications import NotificationGate
from client_locale import observe_live_names,champion_names

class ChineseNotifications(unittest.TestCase):
 def setUp(self):
  self.players=[dict(slot='RED_1',champion_id='Anivia',level=6,spell_d_id='SummonerFlash',spell_f_id='SummonerTeleport')]
  self.names={'Anivia':'艾妮维亚'}
 def accept(self,text,red=None,now=272):
  gate=NotificationGate();gate.begin_frame(260,self.players)
  return gate.accept(text,{'艾妮维亚'} if red is None else red,now,self.players,self.names)
 def test_simplified_traditional_and_sender_colons(self):
  for text in ['04:30 艾妮维亚已使用闪现','04:30 pingulee（伊芙琳）：艾妮维亚 已使用 閃現',
               '04:30 pingulee:艾妮维亚已经使用了闪现']:
   self.assertEqual(self.accept(text),('RED_1','D',2))
  self.assertEqual(self.accept('04:30 艾妮维亚已使用传送'),('RED_1','F',2))
 def test_ultimate_and_old_allied_ready_and_unavailable_are_rejected(self):
  self.assertIsNone(self.accept('04:30 艾妮维亚R - 冰川风暴'))
  with patch('sys.executable','pingulee_hd_cn.exe'):
   self.assertIsNone(self.accept('04:30 艾妮维亚已使用冰川风暴'))
  for text in ['04:30 艾妮维亚R - 冷却时间30秒','04:30 艾妮维亚R准备就绪',
               '04:30 艾妮维亚 闪现','04:20 艾妮维亚已使用闪现']:
   self.assertIsNone(self.accept(text))
  self.assertIsNone(self.accept('04:30 艾妮维亚已使用闪现',set()))
  self.players[0]['level']=4
  self.assertIsNone(self.accept('04:30 艾妮维亚R'))
 def test_client_names_override_regional_aliases(self):
  observe_live_names([SimpleNamespace(champion_id='Anivia')],[{'championName':'艾妮维亚'}])
  with patch('sys.executable','pingulee_hd_cn.exe'):
   self.assertEqual(champion_names()['Anivia'],'艾妮维亚')

 def test_red_target_can_be_separated_from_merged_sender_word(self):
  from PIL import Image,ImageDraw
  from chat_ocr import chinese_target
  text='04:30sender:艾妮维亚已使用闪现'
  width=len(text)*12
  image=Image.new('RGB',(width,20),(0,0,0))
  start=text.index('艾妮维亚')*12
  ImageDraw.Draw(image).rectangle((start,0,start+4*12-1,19),fill=(255,51,51))
  rect=SimpleNamespace(x=0,y=0,width=width,height=20)
  word=SimpleNamespace(text=text,bounding_rect=rect)
  target,red=chinese_target([word],self.players,self.names,image)
  self.assertEqual(target,'艾妮维亚已使用闪现');self.assertEqual(red,{'艾妮维亚'})
  ImageDraw.Draw(image).rectangle((start,0,start+4*12-1,19),fill=(20,180,255))
  self.assertEqual(chinese_target([word],self.players,self.names,image),('',set()))

 def test_chinese_fullwidth_clock_and_complete_line_prefix(self):
  from chat_notifications import normalize_clock,clock_from_line
  self.assertEqual(normalize_clock('１８：４１'),'18:41')
  self.assertEqual(normalize_clock('0.1:0.1'),'01:01')
  self.assertEqual(normalize_clock('00：4．1'),'00:41')
  self.assertIsNone(normalize_clock('00:4'))
  self.assertEqual(clock_from_line('18 ： 4 1 sender: 乌尔加特已使用闪现'),'18:41')
  self.assertIsNone(clock_from_line('18:4 sender'))
  self.assertIsNone(clock_from_line('sender 18:41'))

 def test_entire_chinese_catalog_spell_and_ultimate_routing(self):
  import json
  from client_locale import chinese_details
  from ability_rules import r_available
  labels=[('闪现','SummonerFlash'),('閃現','SummonerFlash'),
          ('传送','SummonerTeleport'),('傳送','SummonerTeleport'),
          ('引燃','SummonerDot'),('點燃','SummonerDot'),
          ('虚弱','SummonerExhaust'),('虛弱','SummonerExhaust'),
          ('治疗','SummonerHeal'),('治癒術','SummonerHeal'),
          ('疾跑','SummonerHaste'),('幽靈疾步','SummonerHaste'),
          ('净化','SummonerBoost'),('淨化','SummonerBoost'),
          ('屏障','SummonerBarrier'),('光盾','SummonerBarrier'),
          ('惩戒','SummonerSmite'),('懲戒','SummonerSmite')]
  spells=ultimates=0
  with patch('sys.executable','pingulee_hd_cn.exe'):
   for cid,data in chinese_details().items():
    for name in set((data['name'],data['title'])):
     from chat_notifications import compact
     name=compact(name)
     names={cid:name}
     for label,spell in labels:
      for key in ('D','F'):
       for marker in ('已使用','已经使用了'):
        player=dict(slot='RED_1',champion_id=cid,level=18)
        player['spell_'+key.lower()+'_id']=spell
        players=[player];gate=NotificationGate();gate.begin_frame(260,players)
        text='04:30 sender：'+name+marker+label
        self.assertEqual(gate.accept(text,{name},272,players,names),('RED_1',key,2),(cid,name,label,key))
        self.assertIsNone(gate.accept(text,{name},272,players,names))
        self.assertIsNone(gate.accept(text,set(),272,players,names))
        old=NotificationGate();old.begin_frame(200,players)
        self.assertIsNone(old.accept(text,{name},300,players,names))
        spells+=1
     for level in (1,6,18):
      players=[dict(slot='RED_1',champion_id=cid,level=level)]
      for tail in ('R','R - '+data['ult']['name'],'已使用'+data['ult']['name']):
       gate=NotificationGate();gate.begin_frame(260,players)
       expected=('RED_1','R',2) if r_available(cid,level) else None
       self.assertEqual(gate.accept('04:30 '+name+tail,{name},272,players,names),expected,(cid,name,tail,level))
       ultimates+=1
     players=[dict(slot='RED_1',champion_id=cid,level=18)]
     for tail in ('R準備就緒','R冷卻時間30秒','R准备就绪'):
      gate=NotificationGate();gate.begin_frame(260,players)
      self.assertIsNone(gate.accept('04:30 '+name+tail,{name},272,players,names))
  report=dict(champions=len(chinese_details()),chinese_spell_routes=spells,
              chinese_ultimate_routes=ultimates,simplified_and_traditional=True)
  (Path(__file__).resolve().parents[1]/'build/chinese-catalog-audit.json').write_text(json.dumps(report),encoding='utf-8')

 def test_observed_chinese_name_and_heal_ocr_errors(self):
  from PIL import Image,ImageDraw
  from chat_ocr import chinese_target
  name='伊瑞莉雅';text='04:30sender:伊瑞莉难已使用闪现'
  width=len(text)*12;image=Image.new('RGB',(width,20),(0,0,0))
  start=text.index('伊瑞莉难')*12
  ImageDraw.Draw(image).rectangle((start,0,start+4*12-1,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=width,height=20))
  players=[dict(slot='RED_1',champion_id='Irelia',level=6,spell_d_id='SummonerFlash')]
  target,red=chinese_target([word],players,{'Irelia':name},image)
  self.assertEqual(target,'伊瑞莉雅已使用闪现')
  gate=NotificationGate();gate.begin_frame(260,players)
  self.assertEqual(gate.accept('04:30 '+target,red,272,players,{'Irelia':name}),('RED_1','D',2))
  # The same observed glyph must be rejected if two roster entries could match.
  others=players+[dict(champion_id='Other')]
  self.assertEqual(chinese_target([word],others,{'Irelia':name,'Other':'伊瑞莉娅'},image),('',set()))
  ImageDraw.Draw(image).rectangle((start,0,start+4*12-1,19),fill=(20,180,255))
  self.assertEqual(chinese_target([word],players,{'Irelia':name},image),('',set()))
  players=[dict(slot='RED_2',champion_id='Milio',level=6,spell_f_id='SummonerHeal')]
  gate=NotificationGate();gate.begin_frame(260,players)
  self.assertEqual(gate.accept('04:30 米里欧已使用氵台',{'米里欧'},272,players,{'Milio':'米里欧'}),('RED_2','F',2))

 def test_cassiopeia_notification_split_into_same_row_fragments(self):
  from chat_ocr import merged_ocr_lines,chinese_target
  from PIL import Image,ImageDraw
  def word(text,x,y,width):
   return SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=x,y=y,width=width,height=14))
  prefix=[word('00:48',0,10,50),word('sender：',55,10,100)]
  target=[word('卡莎碧睢',160,11,56),word('已使用闪现',220,11,84)]
  # Windows returned target and prefix separately and in the opposite order.
  lines=[SimpleNamespace(words=target),SimpleNamespace(words=prefix)]
  merged=list(merged_ocr_lines(lines));self.assertEqual(len(merged),1)
  image=Image.new('RGB',(320,30),(0,0,0))
  ImageDraw.Draw(image).rectangle((160,11,215,24),fill=(255,51,51))
  players=[dict(slot='RED_1',champion_id='Cassiopeia',level=6,spell_d_id='SummonerFlash')]
  names={'Cassiopeia':'卡莎碧雅'}
  body,red=chinese_target(merged[0].words,players,names,image)
  self.assertEqual(body,'卡莎碧雅已使用闪现')
  gate=NotificationGate();gate.begin_frame(40,players)
  self.assertEqual(gate.accept('00:48 '+body,red,49,players,names),('RED_1','D',1))
  # A separate screen row must never inherit the prefix timestamp.
  target=[word('卡莎碧睢',160,28,56),word('已使用闪现',220,28,84)]
  self.assertEqual(len(list(merged_ocr_lines([SimpleNamespace(words=target),SimpleNamespace(words=prefix)]))),2)

 def test_split_radicals_and_missing_glyph_do_not_override_ambiguity(self):
  from chat_notifications import cjk_name_key,one_cjk_edit
  self.assertEqual(cjk_name_key('亚扌乇克斯'),'亚托克斯')
  self.assertEqual(cjk_name_key('古扌立加斯'),'古拉加斯')
  self.assertEqual(cjk_name_key('亻尹芙琳'),'伊芙琳')
  self.assertTrue(one_cjk_edit('凯特琳','凯琳'))
  self.assertFalse(one_cjk_edit('凯特琳','凯'))
  from chat_ocr import chinese_target
  from PIL import Image,ImageDraw
  text='04:30sender:凯琳已使用闪现';image=Image.new('RGB',(len(text)*12,20),(0,0,0))
  start=text.index('凯琳')*12
  ImageDraw.Draw(image).rectangle((start,0,start+23,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  players=[dict(champion_id='Caitlyn')]
  self.assertEqual(chinese_target([word],players,{'Caitlyn':'凯特琳'},image),('凯特琳已使用闪现',{'凯特琳'}))
  self.assertEqual(chinese_target([word],players+[dict(champion_id='Other')],{'Caitlyn':'凯特琳','Other':'凯瑞琳'},image),('',set()))

 def test_sett_two_glyph_confusion_is_not_confused_with_senna(self):
  from chat_ocr import chinese_target
  from chat_notifications import cjk_name_key
  from PIL import Image,ImageDraw
  self.assertEqual(cjk_name_key('審持'),'赛特')
  text='04:30sender:審持已使用闪现';image=Image.new('RGB',(len(text)*12,20),(0,0,0))
  start=text.index('審持')*12
  ImageDraw.Draw(image).rectangle((start,0,start+23,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  players=[dict(champion_id='Sett',slot='RED_1',level=6,spell_d_id='SummonerFlash'),dict(champion_id='Senna',slot='RED_2',level=6,spell_d_id='SummonerFlash')]
  names={'Sett':'赛特','Senna':'赛娜'}
  target,red=chinese_target([word],players,names,image)
  self.assertEqual((target,red),('赛特已使用闪现',{'赛特'}))
  gate=NotificationGate();gate.begin_frame(260,players)
  self.assertEqual(gate.accept('04:30 '+target,red,272,players,names),('RED_1','D',2))
  ImageDraw.Draw(image).rectangle((start,0,start+23,19),fill=(20,180,255))
  self.assertEqual(chinese_target([word],players,names,image),('',set()))

 def test_sett_real_frame_missing_sender_delimiter_and_flash_glyph(self):
  from chat_ocr import chinese_target
  from PIL import Image,ImageDraw
  # Actual OCR: the blue sender's closing parenthesis/colon vanished, and
  # the red target and Flash glyphs were read as 審特 and 丙现.
  text='01:01pingulee（魔甘娜審特已使用丙现'
  image=Image.new('RGB',(len(text)*12,20),(0,0,0));draw=ImageDraw.Draw(image)
  sender=text.index('魔甘娜')*12;target_start=text.index('審特')*12
  draw.rectangle((sender,0,target_start-1,19),fill=(20,180,255))
  draw.rectangle((target_start,0,target_start+23,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  players=[dict(champion_id='Sett',slot='RED_1',level=6,spell_d_id='SummonerFlash'),dict(champion_id='Senna',slot='RED_2',level=6,spell_d_id='SummonerFlash')]
  names={'Sett':'赛特','Senna':'赛娜'}
  target,red=chinese_target([word],players,names,image)
  self.assertEqual((target,red),('赛特已使用丙现',{'赛特'}))
  gate=NotificationGate();gate.begin_frame(55,players)
  self.assertEqual(gate.accept('01:01 '+target,red,62,players,names),('RED_1','D',1))
  draw.rectangle((target_start,0,target_start+23,19),fill=(20,180,255))
  self.assertEqual(chinese_target([word],players,names,image),('',set()))

 def test_sett_latin_zero_placeholder_retains_roster_and_red_checks(self):
  from chat_ocr import chinese_target
  from PIL import Image,ImageDraw
  text='00:41sender：0特已使用闪现';image=Image.new('RGB',(len(text)*12,20),(0,0,0))
  start=text.index('0特')*12;draw=ImageDraw.Draw(image)
  draw.rectangle((start,0,start+23,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  players=[dict(champion_id='Sett',slot='RED_1',level=6,spell_d_id='SummonerFlash'),dict(champion_id='Senna',slot='RED_2',level=6,spell_d_id='SummonerFlash')]
  names={'Sett':'赛特','Senna':'赛娜'}
  self.assertEqual(chinese_target([word],players,names,image),('赛特已使用闪现',{'赛特'}))
  # A one-glyph remainder cannot identify a champion confidently.
  word.text=text.replace('0特','特')
  self.assertEqual(chinese_target([word],players,names,image),('',set()))

 def test_sett_orange_used_r_prefix_does_not_need_ultimate_title(self):
  from chat_ocr import chinese_target
  from PIL import Image,ImageDraw
  players=[dict(champion_id='Sett',slot='RED_1',level=12)]
  names={'Sett':'赛特'}
  for body in ('赛特已使用R','赛特已使用R - 无法识别的标题',
               '赛特已使用Ｒ－乱码123','赛特已使R一叹为观止'):
   gate=NotificationGate();gate.begin_frame(570,players)
   self.assertEqual(gate.accept('09:34 '+body,{'赛特'},575,players,names),('RED_1','R',1),body)
   self.assertEqual(gate.last_reason,'accepted')
  text='09:34sender（卡力斯審峙已使R一叹为观止'
  image=Image.new('RGB',(len(text)*12,20),(0,0,0));draw=ImageDraw.Draw(image)
  start=text.index('審峙')*12
  draw.rectangle((start,0,start+23,19),fill=(255,51,51))
  draw.rectangle((start+24,0,image.width-1,19),fill=(255,180,0))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  target,red=chinese_target([word],players,names,image)
  gate=NotificationGate();gate.begin_frame(570,players)
  self.assertEqual(gate.accept('09:34 '+target,red,575,players,names),('RED_1','R',1))
  players[0]['level']=5
  gate=NotificationGate();gate.begin_frame(570,players)
  self.assertIsNone(gate.accept('09:34 赛特已使用R',{'赛特'},575,players,names))
  self.assertEqual(gate.last_reason,'ultimate_unavailable_at_level')
  players[0]['level']=12
  gate=NotificationGate();gate.begin_frame(570,players)
  self.assertIsNone(gate.accept('09:34 赛特R准备就绪',{'赛特'},575,players,names))
  self.assertEqual(gate.last_reason,'ready_or_cooldown_notification')

 def test_all_official_regional_summoner_spell_names(self):
  import json
  data=json.loads((Path(__file__).parent/'fixtures/summoner_names_zh.json').read_text(encoding='utf-8'))
  for locale,spells in data.items():
   for spell,label in spells.items():
    for kind in ('D','F'):
     players=[dict(champion_id='Sett',slot='RED_1',level=12)]
     players[0]['spell_'+kind.lower()+'_id']=spell
     gate=NotificationGate();gate.begin_frame(570,players)
     self.assertEqual(gate.accept('09:34 赛特已使用'+label,{'赛特'},575,players,{'Sett':'赛特'}),('RED_1',kind,1),(locale,spell,label,kind))

 def test_observed_spell_glyph_fragments_require_equipped_spell(self):
  for label,spell in (('点','SummonerDot'),('光后','SummonerBarrier'),
                      ('光眉','SummonerBarrier'),('冫台疗','SummonerHeal'),('氵台疗','SummonerHeal')):
   players=[dict(champion_id='Sett',slot='RED_1',level=12,spell_d_id=spell)]
   gate=NotificationGate();gate.begin_frame(570,players)
   self.assertEqual(gate.accept('09:34 赛特已使用'+label,{'赛特'},575,players,{'Sett':'赛特'}),('RED_1','D',1),label)
   players[0]['spell_d_id']='SummonerFlash'
   gate=NotificationGate();gate.begin_frame(570,players)
   self.assertIsNone(gate.accept('09:34 赛特已使用'+label,{'赛特'},575,players,{'Sett':'赛特'}),label)

 def test_used_r_prefix_is_shared_by_every_champion(self):
  import json
  from ability_rules import r_available
  names=json.loads((Path(__file__).parent/'fixtures/champion_names_zh_tw_simplified.json').read_text(encoding='utf-8'))
  for cid,name in names.items():
   players=[dict(champion_id=cid,slot='RED_1',level=6)]
   for prefix in ('已使用R','已使R','已使用Ｒ－完全无法辨认的标题123'):
    gate=NotificationGate();gate.begin_frame(570,players)
    expected=('RED_1','R',1) if r_available(cid,6) else None
    self.assertEqual(gate.accept('09:34 '+name+prefix,{name},575,players,{cid:name}),expected,(cid,prefix))


class KoreanTargetBoundaries(unittest.TestCase):
 def test_tristana_r_inside_merged_sender_word(self):
  from PIL import Image,ImageDraw
  from chat_ocr import korean_target
  text='04:30이블린(이블린):트리스타나님이R-대구경탄환'
  width=len(text)*12
  image=Image.new('RGB',(width,20),(0,0,0))
  start=text.index('트리스타나')*12
  ImageDraw.Draw(image).rectangle((start,0,start+5*12-1,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=width,height=20))
  players=[dict(slot='RED_1',champion_id='Tristana',level=6)]
  names={'Tristana':'트리스타나'}
  corrected,red=korean_target([word],players,names,image)
  self.assertEqual(corrected,'트리스타나님이R-대구경탄환')
  gate=NotificationGate();gate.begin_frame(260,players)
  self.assertEqual(gate.accept('04:30 '+corrected,red,272,players,names),('RED_1','R',2))
  blue=Image.new('RGB',image.size,(50,180,230))
  self.assertEqual(korean_target([word],players,names,blue),('',set()))

 def test_sender_red_does_not_validate_blue_target(self):
  from PIL import Image,ImageDraw
  from chat_ocr import korean_target
  text='04:30트리스타나:트리스타나님이R'
  image=Image.new('RGB',(len(text)*12,20),(50,180,230))
  ImageDraw.Draw(image).rectangle((5*12,0,10*12-1,19),fill=(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  self.assertEqual(korean_target([word],[{'champion_id':'Tristana'}],{'Tristana':'트리스타나'},image),('',set()))

 def test_ashe_latin_ocr_split_keeps_actual_red_name_bounds(self):
  from PIL import Image
  from chat_ocr import korean_target
  text='04:30sender:0H쉬님이점멸사용'
  image=Image.new('RGB',(len(text)*12,20),(255,51,51))
  word=SimpleNamespace(text=text,bounding_rect=SimpleNamespace(x=0,y=0,width=image.width,height=20))
  self.assertEqual(korean_target([word],[{'champion_id':'Ashe'}],{'Ashe':'애쉬'},image),('애쉬님이점멸사용',{'애쉬'}))
