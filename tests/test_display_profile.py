import sys, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
import display_profile as profile

class AutomaticDisplayProfile(unittest.TestCase):
 def tearDown(self):
  profile._auto_profile=None
  profile.layout_scale=1.

 def test_auto_switches_between_physical_game_resolutions(self):
  with patch('sys.executable','pinglee.exe'):
   for dimensions,expected in (((3840,2160),'4k'),((1920,1080),'hd'),((2160,3840),'4k'),((2560,1440),'hd')):
    with patch.object(profile,'physical_resolution',return_value=dimensions):
     profile.refresh_profile()
     self.assertEqual(profile.active_profile(),expected)
     # 크기는 4K·HD 구분 없이 화면(논리) 높이에 비례한다.
     with patch.object(profile,'reference_rect',return_value=(0,0,dimensions[0]/2,dimensions[1]/2) if expected=='4k' else (0,0,*dimensions)):
      self.assertAlmostEqual(profile.ui_scale(),(dimensions[1]/2 if expected=='4k' else dimensions[1])/1080)
     self.assertEqual(profile.settings_profile(),'pinglee_'+expected)

 def test_game_client_resolution_takes_priority_over_monitor(self):
  fake=SimpleNamespace(game_rect=lambda:(0,0,1920,1080))
  with patch.dict(sys.modules,{'chat_ocr':fake}):
   self.assertEqual(profile.physical_resolution(),(1920,1080))

 def test_legacy_names_keep_their_existing_display_size(self):
  for name,size in (('pingulee_4k.exe',1.),('pingulee_hd.exe',.75),('pingulee_hd_cn.exe',.75)):
   with patch('sys.executable',name):
    self.assertFalse(profile.automatic())
    self.assertEqual(profile.ui_scale(),size)
