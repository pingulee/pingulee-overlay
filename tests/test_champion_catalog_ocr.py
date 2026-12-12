"""Audit the full packaged champion catalog, not just reported champions."""
import collections,json,pathlib,sys,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src'))
from ability_rules import champion_data, r_available
from chat_notifications import compact,resolve_enemy_name,NotificationGate

class ChampionCatalogOcr(unittest.TestCase):
 def test_every_single_jamo_variant_is_exact_unique_or_rejected(self):
  names={key:compact(value['name']) for key,value in champion_data().items()}
  players=[{'champion_id':key} for key in names]
  aliases=collections.defaultdict(set)
  for name in names.values():
   self.assertEqual(resolve_enemy_name(name,players,names),name)
   self.assertEqual(resolve_enemy_name(' '.join(name),players,names),name)
   for index,letter in enumerate(name):
    number=ord(letter)-0xAC00
    if not 0<=number<11172:continue
    parts=[number//588,(number%588)//28,number%28]
    for position,limit in enumerate((19,21,28)):
     for changed in range(limit):
      if changed==parts[position]:continue
      result=parts.copy();result[position]=changed
      variant=chr(0xAC00+result[0]*588+result[1]*28+result[2])
      aliases[name[:index]+variant+name[index+1:]].add(name)
  corrected=ambiguous=exact=0
  for observed,possible in aliases.items():
   if observed in names.values():expected=observed;exact+=1
   elif len(possible)==1:expected=next(iter(possible));corrected+=1
   else:expected=None;ambiguous+=1
   self.assertEqual(resolve_enemy_name(observed,players,names),expected,(observed,possible))
  report=dict(champions=len(names),generated_ocr_variants=len(aliases),uniquely_corrected=corrected,ambiguous_rejected=ambiguous,exact_names_preserved=exact)
  (ROOT/'build').mkdir(exist_ok=True)
  (ROOT/'build/champion-ocr-audit.json').write_text(json.dumps(report),encoding='utf-8')
 def test_every_champion_honorific_ocr_variant_routes_to_r(self):
  for cid,data in champion_data().items():
   name=compact(data['name']);players=[dict(slot='RED_1',champion_id=cid,level=18)]
   gate=NotificationGate();gate.begin_frame(260,players)
   expected=('RED_1','R',2) if r_available(cid,18) else None
   self.assertEqual(gate.accept('04:30 '+name+' 님티 R', {name},272,players,{cid:name}),expected,cid)
   self.assertIsNone(gate.accept('04:30 '+name+' 님티 R', {name},272,players,{cid:name}),cid)
 def test_all_champions_and_spell_families(self):
  from chat_notifications import SPELLS,select_clock
  names={cid:compact(data['name']) for cid,data in champion_data().items()}
  labels={spell:label for label,spell in SPELLS.items() if label in
          ('점멸','순간이동','점화','탈진','회복','유체화','정화','방어막','강타')}
  checks=0
  for cid,name in names.items():
   for spell,label in labels.items():
    for key in ('D','F'):
     player=dict(slot='RED_1',champion_id=cid,level=18)
     player['spell_'+key.lower()+'_id']=spell
     players=[player];gate=NotificationGate();gate.begin_frame(260,players)
     text='04:30 '+name+' 님이 '+label+' 사용'
     self.assertEqual(gate.accept(text,{name},272,players,names),('RED_1',key,2),(cid,label,key))
     self.assertIsNone(gate.accept(text,{name},272,players,names))
     old=NotificationGate();old.begin_frame(200,players)
     self.assertIsNone(old.accept(text,{name},300,players,names))
     self.assertIsNone(old.accept(text,set(),272,players,names))
     checks+=1
  players=[{'champion_id':cid} for cid in names]
  for cid,name in names.items():
   if '애' in name:
    for split in ('0H','OH','oH'):
     self.assertEqual(resolve_enemy_name(name.replace('애',split),players,names),name)
  self.assertEqual(resolve_enemy_name('우디로',players,names),'우디르')
  self.assertEqual(select_clock('101:06 sender','01:06',68),'01:06')
  self.assertEqual(select_clock('01:06 sender','101:06',68),'01:06')
  self.assertIsNone(select_clock('missing time','06',68))
  (ROOT/'build/champion-spell-audit.json').write_text(json.dumps(
    dict(champions=len(names),spell_families=len(labels),slot_routes=checks,
         stale_duplicate_ally_rejection=True)),encoding='utf-8')
if __name__=='__main__':unittest.main()
