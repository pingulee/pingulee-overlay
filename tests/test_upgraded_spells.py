import pathlib,sys,unittest
from unittest.mock import Mock
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src'))
from spell_rules import canonical_spell_id, SpellLoadouts
from types import SimpleNamespace
from chat_notifications import NotificationGate
from engine.live_client import LiveClientAdapter
class UpgradedSpells(unittest.TestCase):
 def test_variants_keep_supported_spell_family(self):
  for value in ('SummonerSmite','SummonerSmiteAvatarOffensive','SummonerSmiteAvatarDefensive','SummonerSmiteAvatarUtility','S5_SummonerSmiteDuel','S5_SummonerSmitePlayerGanker'):
   self.assertEqual(canonical_spell_id(value),'SummonerSmite')
  for value in ('SummonerTeleport','SummonerTeleportUpgrade','S12_SummonerTeleportUpgrade'):
   self.assertEqual(canonical_spell_id(value),'SummonerTeleport')
  for value in ('SummonerFlash','SummonerFlashPerksHextechFlashtraption','SummonerFlashPerksHextechFlashtraptionV2'):
   self.assertEqual(canonical_spell_id(value),'SummonerFlash')
  self.assertIsNone(canonical_spell_id(None))
 def test_live_client_upgrade_ids_do_not_escape_to_timer_or_icons(self):
  for raw_id,display,expected in [('SummonerSmiteAvatarOffensive','원시의 강타','SummonerSmite'),('SummonerSmiteAvatarUtility','원시의 강타','SummonerSmite'),('S12_SummonerTeleportUpgrade','강력 순간이동','SummonerTeleport')]:
   spell={'displayName':display,'rawDisplayName':'GeneratedTip_SummonerSpell_'+raw_id+'_DisplayName'}
   data={'gameData':{'gameTime':100},'activePlayer':{},'allPlayers':[{'championName':'우디르','rawChampionName':'game_character_displayname_Udyr','team':'CHAOS','level':6,'items':[],'summonerSpells':{'summonerSpellOne':spell,'summonerSpellTwo':spell}}]}
   client=LiveClientAdapter();client._session.get=Mock(return_value=Mock(status_code=200,json=lambda:data))
   player=client.fetch().players[0]
   self.assertEqual(player.spell_d_id,expected)
   self.assertEqual(player.spell_f_id,expected)
   self.assertTrue((ROOT/'assets/icons/spells'/f'{expected}.png').is_file())
 def test_upgraded_chat_names_and_equipped_variants(self):
  for label,spell in [('원시의 강타','SummonerSmiteAvatarOffensive'),('풀려난 강타','SummonerSmiteAvatarDefensive'),('강력 순간이동','S12_SummonerTeleportUpgrade')]:
   player=dict(slot='RED_3',champion_id='Udyr',spell_d_id=spell)
   gate=NotificationGate();gate.begin_frame(260,[player])
   self.assertEqual(gate.accept('04:30 우디르 님이 '+label+' 사용',{'우디르'},272,[player],{'Udyr':'우디르'}),('RED_3','D',2))
 def test_live_api_temporary_replacement_keeps_original_loadout(self):
  client=LiveClientAdapter()
  def spell(identifier):
   return {'displayName':'','rawDisplayName':'GeneratedTip_SummonerSpell_'+identifier+'_DisplayName'}
  for now,d,f in [(10,'SummonerFlash','SummonerDot'),
                  (20,'SummonerFlashPerksHextechFlashtraption','SummonerHeal'),
                  (30,'SummonerExhaust','SummonerTeleport')]:
   data={'gameData':{'gameTime':now},'activePlayer':{},'allPlayers':[
    {'championName':'우디르','rawChampionName':'game_character_displayname_Udyr',
     'team':'CHAOS','level':6,'items':[],
     'summonerSpells':{'summonerSpellOne':spell(d),'summonerSpellTwo':spell(f)}}]}
   client._session.get=Mock(return_value=Mock(status_code=200,json=lambda:data))
   row=client.fetch().players[0]
   self.assertEqual((row.spell_d_id,row.spell_f_id),('SummonerFlash','SummonerDot'))
 def test_initial_slots_survive_hexflash_spellbook_and_empty_responses(self):
  cache=SpellLoadouts()
  def frame(now,d,f,champion='Udyr'):
   row=SimpleNamespace(slot='RED_1',champion_id=champion,spell_d_id=d,spell_f_id=f)
   cache.apply(SimpleNamespace(game_time=now,players=[row]))
   return row
  first=frame(10,'SummonerFlash','SummonerTeleport')
  self.assertEqual(first.spell_d_id,'SummonerFlash')
  for d,f in [('SummonerFlashPerksHextechFlashtraption','SummonerTeleportUpgrade'),
              ('SummonerHeal','SummonerExhaust'),('',None),('SummonerFlash','SummonerTeleport')]:
   row=frame(100,d,f)
   self.assertEqual((row.spell_d_id,row.spell_f_id),('SummonerFlash','SummonerTeleport'))
  new=frame(0,'SummonerHaste','SummonerDot')
  self.assertEqual((new.spell_d_id,new.spell_f_id),('SummonerHaste','SummonerDot'))
  other=frame(10,'SummonerFlash','SummonerBoost','Sion')
  self.assertEqual(other.spell_f_id,'SummonerBoost')
 def test_empty_initial_response_and_midgame_hexflash_do_not_lock_placeholder(self):
  cache=SpellLoadouts()
  row=SimpleNamespace(slot='RED_1',champion_id='Udyr',spell_d_id='',spell_f_id=None)
  snapshot=SimpleNamespace(game_time=100,players=[row]);cache.apply(snapshot)
  row.spell_d_id='SummonerFlashPerksHextechFlashtraption';row.spell_f_id='SummonerSmiteAvatarOffensive'
  cache.apply(snapshot)
  self.assertEqual((row.spell_d_id,row.spell_f_id),('SummonerFlash','SummonerSmite'))
  row.spell_d_id='SummonerHeal';row.spell_f_id=''
  cache.apply(snapshot)
  self.assertEqual((row.spell_d_id,row.spell_f_id),('SummonerFlash','SummonerSmite'))

if __name__=='__main__':unittest.main()
