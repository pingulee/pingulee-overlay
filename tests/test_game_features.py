import json,math,sys,unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from game_context import summoners_rift,enrich_snapshot,inventory_value,item_comparisons,scoreboard_gold
from hud_reader import duration,VisibleTimer
from opgg_stats import parse_augments
from cosmic_sync import confirmed

class ModesAndItems(unittest.TestCase):
 def test_only_rift_classic_and_practice_enable_spells(self):
  for mode,map_id,expected in [('CLASSIC',11,True),('PRACTICETOOL',11,True),('ARAM',12,False),('ARAMMAYHEM',12,False),('CHERRY',30,False),('URF',11,False),('',11,False)]:
   raw={'gameData':{'gameMode':mode,'mapNumber':map_id}}
   self.assertEqual(summoners_rift(raw),expected)
   self.assertEqual(enrich_snapshot({'connected':True},raw)['spell_tracking_enabled'],expected)
  self.assertFalse(summoners_rift({}))
  self.assertFalse(enrich_snapshot({'connected':False},{'gameData':{'mapNumber':11,'gameMode':'CLASSIC'}})['spell_tracking_enabled'])

 def test_stacked_inventory_cost_excludes_trinket_and_invalid_numbers(self):
  self.assertEqual(inventory_value([{'price':300,'count':2,'slot':0},{'price':500,'count':1,'slot':6}]),600)
  self.assertIsNone(inventory_value([{'price':float('nan'),'slot':0}]))
  # 완성 아이템은 조합 비용(price)이 아니라 전체 가격으로 센다 (3078 = 3자 강화 계열 등 items.json 값)
  import game_context
  total=game_context.item_total('1001')
  self.assertEqual(inventory_value([{'itemID':1001,'price':1,'count':1,'slot':0}]),total)
  self.assertIsNone(inventory_value([{'slot':0}]))

 def test_matching_roles_and_team_totals_use_actual_prices(self):
  raw={'activePlayer':{'riotId':'self'},'allPlayers':[
    {'riotId':'self','team':'ORDER','position':'TOP','items':[{'price':300,'count':2}]},
    {'riotId':'enemy','team':'CHAOS','position':'TOP','items':[{'price':450}]}]}
  self.assertEqual(item_comparisons(raw),[{'label':'탑','ally':600,'enemy':450,'difference':150},{'label':'팀 합계','ally':600,'enemy':450,'difference':150}])
  raw['allPlayers'][1]['position']='NONE'
  self.assertEqual(len(item_comparisons(raw)),1)

 def test_scoreboard_gold_keeps_blue_side_left_and_marks_own_side(self):
  item=lambda price:[{'price':price,'count':1,'slot':0}]
  players=[{'riotId':'적'+str(i),'team':'ORDER','items':item(100*i)} for i in range(5)]
  players+=[{'riotId':'나' if i==0 else '아군'+str(i),'team':'CHAOS','items':item(300)} for i in range(5)]
  board=scoreboard_gold({'allPlayers':players,'activePlayer':{'riotId':'나'}})
  self.assertEqual((board['left_side'],board['own_side']),('ORDER','CHAOS'))
  self.assertEqual([r['difference'] for r in board['rows']],[-300,-200,-100,0,100])
  self.assertEqual(board['totals'],{'left':1000,'right':1500,'difference':-500})
  players[0]['items']=[{'price':None}]
  board=scoreboard_gold({'allPlayers':players,'activePlayer':{'riotId':'나'}})
  self.assertIsNone(board['rows'][0]);self.assertIsNone(board['totals'])

 def test_secondary_inspiration_overrides_missing_detailed_cosmic(self):
  self.assertTrue(confirmed({'secondaryRuneTree':{'id':8300}},{'generalRunes':[]}))

class VisibleDataOnly(unittest.TestCase):
 def test_duration_rejects_other_hud_text(self):
  self.assertEqual(duration('2:32'),152)
  self.assertEqual(duration('73'),73)
  for text in ('R','준비','4 2:32','12:99','999',''):
   self.assertIsNone(duration(text))

 def test_countdown_needs_consistent_observations_and_expires(self):
  timer=VisibleTimer();timer.observe(73,False,100)
  self.assertEqual(timer.state(100),(None,None))
  timer.observe(72,False,101)
  # 72를 본 101초에 실제 남은 시간은 71~72초 → 끝나는 시각 172.5 → 102초엔 70.5초
  self.assertEqual(timer.state(102),('cooldown',70.5))
  timer.observe(None,True,102)
  self.assertEqual(timer.state(102),('ready',None))
  self.assertEqual(timer.state(106),(None,None))

 def test_opgg_tiers_are_parsed_without_inventing_arena_tiers(self):
  data={'rows':[{'id':1,'name':'시험 증강','largeIcon':'https://example.invalid/aram-augment/one.png','tier':3,'champions':[{'id':28,'tier':1}]},
                {'id':2,'name':'다른 증강','image_url':'https://example.invalid/augment/two.png','win_rate':54.1}]}
  chunk='1:'+json.dumps(data,ensure_ascii=False)+'\n'
  page='<script>self.__next_f.push('+json.dumps([1,chunk],ensure_ascii=False)+')</script>'
  result=parse_augments(page,'aram-mayhem',28)
  self.assertEqual(result['augments'][0]['tier'],1)
  self.assertNotIn('tier',result['augments'][1])

 def test_translated_augment_names_share_only_matching_ids(self):
  from opgg_stats import merge_aliases
  source={'augments':[{'id':1,'name':'시험 증강','tier':2}]}
  translated={'augments':[{'id':1,'name':'测试强化','tier':5},{'id':2,'name':'무관한 이름'}]}
  entry=merge_aliases(source,[translated])['augments'][0]
  self.assertEqual(entry['tier'],2)
  self.assertEqual(set(entry['aliases']),{'시험 증강','测试强化'})
  self.assertNotIn('aliases',source['augments'][0])
