import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
from companion_model import roster,recent_matches,rank_label

class CompanionModels(unittest.TestCase):
 def test_all_ten_including_bots_remain_visible(self):
  players=[]
  for index in range(10):
   players.append({'riotId':'테스트'+str(index)+'#KR1','team':'ORDER' if index<5 else 'CHAOS','isBot':index>0,'championName':'이블린','rawChampionName':'game_character_displayname_Evelynn'})
  rows=roster({'allPlayers':players})
  self.assertEqual(len(rows),10)
  self.assertEqual(sum(p['bot'] for p in rows),9)
  self.assertEqual(rows[0]['copy_name'],'테스트0#KR1')
  self.assertEqual(rows[0]['champion_id'],'Evelynn')

 def test_champ_select_only_uses_allies_and_preserves_missing_names(self):
  selection={'myTeam':[{'cellId':0,'gameName':'아군','tagLine':'KR1','puuid':'visible'}, {'cellId':1,'puuid':'hidden','isAnonymous':True}],
             'theirTeam':[{'gameName':'적군','tagLine':'KR1'}]}
  rows=roster({},selection=selection)
  self.assertEqual(len(rows),2)
  self.assertEqual(rows[0]['copy_name'],'아군#KR1')
  self.assertIsNone(rows[1]['puuid'])
  self.assertEqual(rows[1]['copy_name'],'')

 def test_history_selects_the_requested_participant(self):
  data={'games':{'games':[{'gameMode':'CLASSIC','participants':[{'participantId':1,'championId':28,'stats':{'kills':5,'deaths':2,'assists':3,'win':True}},{'participantId':2,'championId':17,'stats':{'win':False}}],
   'participantIdentities':[{'participantId':1,'player':{'puuid':'ours'}},{'participantId':2,'player':{'puuid':'other'}}]}]}}
  result=recent_matches(data,'ours')
  self.assertEqual(len(result),1)
  self.assertEqual(result[0]['champion_id'],28)
  self.assertEqual(result[0]['kills'],5)

 def test_rank_uses_solo_queue(self):
  self.assertEqual(rank_label({'queues':[{'queueType':'RANKED_SOLO_5x5','tier':'EMERALD','division':'I','leaguePoints':86}]}),'Emerald I · 86 LP')
  self.assertEqual(rank_label({}),'Unranked')

 def test_history_returns_thirty_and_never_more(self):
  games=[{'participants':[{'championId':i,'stats':{'win':True}}]} for i in range(35)]
  rows=recent_matches({'games':{'games':games}},'ours')
  self.assertEqual(len(rows),30)
  self.assertEqual(rows[-1]['champion_id'],29)

 def test_live_names_with_tags_match_only_unique_same_team_lcu_names(self):
  raw={'allPlayers':[{'riotId':'이름#KR1','team':'ORDER'}]}
  flow={'gameData':{'teamOne':[{'summonerName':'이름','puuid':'ours'}], 'teamTwo':[{'summonerName':'이름','puuid':'other'}]}}
  self.assertEqual(roster(raw,flow)[0]['puuid'],'ours')
  flow['gameData']['teamOne'].append({'summonerName':'이름','puuid':'ambiguous'})
  self.assertIsNone(roster(raw,flow)[0]['puuid'])

 def test_lcu_names_with_tags_match_untagged_live_names(self):
  raw={'allPlayers':[{'summonerName':'Hide On Bush','team':'CHAOS'}]}
  flow={'gameData':{'teamOne':[{'gameName':'hide on bush','tagLine':'KR1','puuid':'wrong-team'}],
                    'teamTwo':[{'gameName':'hide on bush','tagLine':'KR1','puuid':'ours'}]}}
  self.assertEqual(roster(raw,flow)[0]['puuid'],'ours')

 def test_unnamed_gameflow_participants_match_unique_champion_and_team(self):
  from unittest.mock import patch
  raw={'allPlayers':[{'riotId':'이름#KR1','team':'ORDER','rawChampionName':'game_character_displayname_Evelynn'}]}
  flow={'gameData':{'teamOne':[{'summonerName':'','championId':28,'puuid':'ours'}],'teamTwo':[{'championId':28,'puuid':'other'}]}}
  with patch('ability_rules.champion_data',return_value={'Evelynn':{'key':'28'}}):
   self.assertEqual(roster(raw,flow)[0]['puuid'],'ours')
   flow['gameData']['teamOne'].append({'championId':28,'puuid':'ambiguous'})
   self.assertIsNone(roster(raw,flow)[0]['puuid'])

 def test_lobby_keeps_visible_members_and_ignores_spectators(self):
  lobby={'members':[{'summonerId':7,'gameName':'로비 참가자','tagLine':'KR1','puuid':'visible','summonerLevel':55,'profileIconId':29}, {'summonerId':8,'summonerName':'관전자','isSpectator':True}]}
  result=roster({},lobby=lobby)
  self.assertEqual(len(result),1)
  self.assertEqual(result[0]['copy_name'],'로비 참가자#KR1')
  self.assertEqual(result[0]['team'],'LOBBY')
  self.assertEqual(result[0]['level'],55)
  self.assertEqual(result[0]['profile_icon'],29)

 def test_thirty_matches_are_loaded_across_server_twenty_match_limit(self):
  from companion_model import fetch_recent_matches
  from urllib.parse import parse_qs,urlsplit
  class Client:
   def get(self,path):
    start=int(parse_qs(urlsplit(path).query)['begIndex'][0])
    rows=[{'gameId':i,'participants':[{'championId':28,'stats':{'kills':i}}]} for i in range(start,min(35,start+20))]
    return {'games':{'gameIndexBegin':start,'games':rows}}
  rows=fetch_recent_matches(Client(),'ours')
  self.assertEqual(len(rows),30)
  self.assertEqual(rows[-1]['kills'],29)

 def test_in_game_client_roster_remains_available_when_game_api_is_down(self):
  flow={'phase':'InProgress','gameData':{'teamOne':[{'championId':28,'puuid':'visible','summonerId':7,'summonerName':'본인'}],'teamTwo':[{'championId':17,'puuid':'','summonerId':0}]}}
  rows=roster({},flow)
  self.assertEqual(len(rows),2)
  self.assertEqual(rows[0]['puuid'],'visible')
  self.assertTrue(rows[1]['bot'])
  self.assertTrue(all(row['client_only'] for row in rows))

 def test_queue_tagged_sgp_history_like_akari(self):
  from companion_model import fetch_queue_matches
  puuid='abcdef01-2345-6789-abcd-ef0123456789'
  class Client:
   def get(self,endpoint):
    return {'/entitlements/v1/token':{'accessToken':'tok'},'/riotclient/region-locale':{'region':'KR'}}.get(endpoint)
  calls=[]
  class Response:
   status_code=200
   def json(self):
    return {'games':[{'json':{'gameId':1,'queueId':2400,'gameMode':'KIWI','gameCreation':5,
     'participants':[{'puuid':'other','championId':1},{'puuid':puuid,'championId':99,'kills':3,'deaths':1,'assists':7,'win':True}]}}]}
  class Http:
   def get(self,url,**kwargs):
    calls.append((url,kwargs));return Response()
  rows=fetch_queue_matches(Client(),puuid,2400,http=Http())
  self.assertEqual(rows,[dict(game_id=1,mates=['other'],champion_id=99,win=True,kills=3,deaths=1,assists=7,queue_id=2400,mode='KIWI',created=5)])
  url,kwargs=calls[0]
  self.assertEqual(url,'https://apne1-red.pp.sgp.pvp.net/match-history-query/v1/products/lol/player/'+puuid+'/SUMMARY')
  self.assertEqual(kwargs['params']['tag'],'q_2400')
  self.assertEqual(kwargs['headers']['Authorization'],'Bearer tok')
  self.assertIsNone(fetch_queue_matches(Client(),puuid,None,http=Http()))

 def test_client_actions_match_akari_connection_menu(self):
  import league_client
  client=league_client.LeagueClient()
  sent=[]
  client._request=lambda method,endpoint:sent.append((method,endpoint)) or True
  for name in ('restart_ux','launch_ux','kill_ux','quit_client','play_again'):
   self.assertTrue(client.action(name))
  self.assertEqual([e for _,e in sent],['/riotclient/kill-and-restart-ux','/riotclient/launch-ux','/riotclient/kill-ux','/process-control/v1/process/quit','/lol-lobby/v2/play-again'])
  with self.assertRaises(ValueError):client.action('delete-everything')
  client.disconnect()
  self.assertIsNone(client.get('/lol-gameflow/v1/session'))
  self.assertFalse(client.action('restart_ux'))
  client.connect();self.assertFalse(client.disconnected)
