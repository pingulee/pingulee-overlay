import pathlib,sys,tempfile,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'src'))
from feature_settings import FeatureSettings

class SettingsTest(unittest.TestCase):
 def test_settings_survive_reload_and_corruption(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'features.json'
   first=FeatureSettings(path);first.set('ally_ultimate',False)
   self.assertFalse(FeatureSettings(path).enabled('ally_ultimate'))
   self.assertTrue(FeatureSettings(path).enabled('spell_overlay'))
   path.write_text('{broken',encoding='utf-8')
   self.assertTrue(FeatureSettings(path).enabled('ally_ultimate'))
 def test_only_boolean_known_settings_are_loaded(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'features.json'
   path.write_text('{"ally_ultimate":"false","trinket":false,"unknown":false}',encoding='utf-8')
   value=FeatureSettings(path)
   self.assertTrue(value.enabled('ally_ultimate'))
   self.assertFalse(value.enabled('trinket'))
   self.assertNotIn('unknown',value.values)

 def test_enemy_spell_and_ultimate_group_is_persisted_together(self):
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'features.json'
   settings=FeatureSettings(path)
   settings.set_many({'spell_overlay':False,'enemy_ultimate':False})
   reloaded=FeatureSettings(path)
   self.assertFalse(reloaded.enabled('spell_overlay'))
   self.assertFalse(reloaded.enabled('enemy_ultimate'))
