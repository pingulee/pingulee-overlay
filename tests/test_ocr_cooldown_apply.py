import pathlib,subprocess,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class OcrCooldownApply(unittest.TestCase):
 def test_real_engine_handles_other_spells_and_ultimate_separately(self):
  script='''
import os,sys,pathlib,time,types
root=pathlib.Path(ROOT);sys.path.insert(0,str(root/'src'));sys._MEIPASS=str(root);sys.frozen=True
handles=[]
from chat_ocr import ChatOcr
from engine.timer import TimerEngine
from ability_rules import install_engine
install_engine()
e=TimerEngine();e.register('RED_1','Nocturne');p=e.players['RED_1'];p.level=11
snapshot={'connected':True,'game_time':100,'enemies':[{'slot':'RED_1'}]}
fake=types.SimpleNamespace(overlay=types.SimpleNamespace(widget=types.SimpleNamespace(snapshot=snapshot),data_source=types.SimpleNamespace(_engine=e)),report=lambda **v:None)
for spell in ('SummonerFlash','SummonerTeleport','SummonerDot','SummonerBarrier','SummonerHeal','SummonerHaste','SummonerBoost','SummonerExhaust','SummonerSmite'):
 p.spell_d_id=spell;p.spell_d_used_at=None
 ChatOcr.apply(fake,'RED_1','D',2)
 assert p.spell_d_cd_at_use>0,spell
 assert 1<time.time()-p.spell_d_used_at<3,spell
p.spell_f_id='SummonerHeal';p.spell_f_used_at=None
ChatOcr.apply(fake,'RED_1','F',2)
assert p.spell_f_cd_at_use>0
ChatOcr.apply(fake,'RED_1','R',2)
assert p.ult_cd_at_use>0 and 1<time.time()-p.ult_used_at<3
p.ult_used_at=None;p.level=5
ChatOcr.apply(fake,'RED_1','R',2)
assert p.ult_used_at is None
p.champion_id='Udyr';p.level=1
ChatOcr.apply(fake,'RED_1','R',2)
assert p.ult_used_at is None
'''.replace('ROOT',repr(str(ROOT)),1)
  r=subprocess.run([sys.executable,'-c',script],capture_output=True,text=True,timeout=12)
  self.assertEqual(r.returncode,0,r.stderr)
if __name__=='__main__':unittest.main()
