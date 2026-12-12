import json, unittest
from unittest.mock import patch
import test_chinese_notifications
from chat_notifications import NotificationGate, compact
import client_locale

class Multilingual(unittest.TestCase):
 def tearDown(self):
  if hasattr(client_locale._context,'chinese'):
   del client_locale._context.chinese

 def test_traditional_udyr_notification(self):
  players=[dict(slot='RED_1',champion_id='Udyr',level=6,spell_d_id='SummonerFlash')]
  gate=NotificationGate();gate.begin_frame(260,players)
  self.assertEqual(gate.accept('04:30 烏迪爾已使用閃現',{'烏迪爾'},272,players,{'Udyr':'乌迪尔'}),('RED_1','D',2))

 def test_every_regional_name_and_spell_routes_in_both_profiles(self):
  catalog=client_locale.alias_catalog()
  spells=json.loads((client_locale.pathlib.Path(__file__).parent/'fixtures/summoner_names_zh.json').read_text(encoding='utf-8'))
  for executable in ('pingulee_4k.exe','pingulee_hd.exe'):
   with patch('sys.executable',executable):
    client_locale.select_ocr_language('zh-Hant-TW')
    for locale in ('zh_CN','zh_TW'):
     for cid,labels in catalog[locale].items():
      for name in labels:
       for spell,label in spells[locale].items():
        players=[dict(slot='RED_1',champion_id=cid,level=6,spell_d_id=spell)]
        gate=NotificationGate();gate.begin_frame(260,players)
        self.assertEqual(gate.accept('04:30 '+name+'已使用'+label,{name},272,players,{cid:name}),('RED_1','D',2),(executable,locale,cid,label))
    client_locale.select_ocr_language('ko-KR')
    self.assertFalse(client_locale.is_chinese())
    self.assertEqual(client_locale.champion_names()['Udyr'],'우디르')

 def test_alias_catalog_contains_taiwan_and_mainland_personal_names(self):
  client_locale.select_ocr_language('zh-Hant-TW')
  aliases=[compact(names['Udyr']) for names in client_locale.champion_name_sets()]
  self.assertIn(compact('烏迪爾'),aliases)
  self.assertIn(compact('乌迪尔'),aliases)


