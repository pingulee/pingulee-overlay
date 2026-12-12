import pathlib,sys,unittest
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'src'))
from chat_notifications import NotificationGate, red_word
from cosmic_sync import confirmed

class Notifications(unittest.TestCase):
    def setUp(self):
        self.gate=NotificationGate()
        self.enemies=[dict(slot='RED_2',champion_id='Nocturne',spell_d_id='SummonerFlash',spell_f_id='SummonerSmite')]
        self.names={'Nocturne':'녹턴','Evelynn':'이블린'}
        self.gate.begin_frame(720,self.enemies)
    def accept(self,text,red={'녹턴'},now=726):
        return self.gate.accept(text,red,now,self.enemies,self.names)
    def test_fresh_enemy_and_sender_does_not_select_ally(self):
        self.assertEqual(self.accept('12:05 이블린 (이블린): 녹턴 님이 점멸 사용'),('RED_2','D',1))
    def test_all_summoner_spells_follow_equipped_d_or_f(self):
        from chat_notifications import SPELLS
        for label,spell in SPELLS.items():
            for which in ('D','F'):
                with self.subTest(label=label,which=which):
                    gate=NotificationGate();gate.begin_frame(720,self.enemies)
                    player=dict(self.enemies[0],spell_d_id='',spell_f_id='')
                    player['spell_'+which.lower()+'_id']=spell
                    result=gate.accept('12:05 녹턴 님이 '+label+' 사용',{'녹턴'},726,[player],self.names)
                    self.assertEqual(result,('RED_2',which,1))
                    self.assertIsNone(gate.accept('12:05 녹턴 님이 '+label+' 사용',{'녹턴'},726,[player],self.names))

    def test_teemo_exhaust_observed_ocr_misread_requires_equipped_spell(self):
        players=[dict(slot='RED_1',champion_id='Teemo',level=12,spell_d_id='SummonerExhaust')]
        names={'Teemo':'티모'}
        gate=NotificationGate();gate.begin_frame(360,players)
        self.assertEqual(gate.accept('06:08 티모 님이 달진 사용',{'티모'},370,players,names),('RED_1','D',2))
        gate=NotificationGate();gate.begin_frame(360,players)
        players[0]['spell_d_id']='SummonerFlash'
        self.assertIsNone(gate.accept('06:08 티모 님이 달진 사용',{'티모'},370,players,names))
        self.assertEqual(gate.last_reason,'spell_not_equipped')

    def test_ultimate_labels_and_actual_ability_name(self):
        for label in ('궁','궁극기','R','r','피해망상'):
            gate=NotificationGate();gate.begin_frame(720,self.enemies)
            player=dict(self.enemies[0],level=11)
            self.assertEqual(gate.accept('12:05 녹턴 님이 '+label+' 사용',{'녹턴'},726,[player],self.names),('RED_2','R',1))

    def test_sion_r_prefix_from_actual_game_notification(self):
        players=[dict(slot='RED_5',champion_id='Sion',level=6)]
        for label in ('R - 멈출 수 없는 맹공','R-멈출수없는맹공','R: 멈출 수 없는 맹공','멈출 수 없는 맹공'):
            gate=NotificationGate();gate.begin_frame(260,players)
            self.assertEqual(gate.accept('04:30 이블린 (이블린): 사이온 님이 '+label+' 사용',{'사이온'},272,players,{'Sion':'사이온'}),('RED_5','R',2))

    def test_udyr_requires_honorific_before_short_r(self):
        players=[dict(slot='RED_3',champion_id='Udyr',level=1)]
        names={'Udyr':'우디르'}
        for message in ('우디르 님이 R','우디르 님티 R','우디르 님이 R-날개 돋친 폭풍', '우디르 님이 R - 날개 돋친 폭풍 사용'):
            gate=NotificationGate();gate.begin_frame(260,players)
            self.assertIsNone(gate.accept('04:30 '+message,{'우디르'},272,players,names))
        for message in ('우디르 R','우디르 님이 R 준비됨','우디르 님이 R 30초','우디르 님이 R 미습득'):
            gate=NotificationGate();gate.begin_frame(260,players)
            self.assertIsNone(gate.accept('04:30 '+message,{'우디르'},272,players,names))
        gate=NotificationGate();gate.begin_frame(260,players)
        self.assertIsNone(gate.accept('04:00 우디르 님이 R',{'우디르'},272,players,names))

    def test_all_champions_accept_honorific_r_prefix_without_ability_name(self):
        from ability_rules import champion_data, r_available
        for cid,data in champion_data().items():
            name=data['name'].replace(' ','')
            players=[dict(slot='RED_1',champion_id=cid,level=18)]
            for suffix in ('R','R - 현지화된 이름','R - 현지화된 이름 사용'):
                gate=NotificationGate();gate.begin_frame(260,players)
                text='04:30 '+name+' 님이 '+suffix
                expected=('RED_1','R',2) if r_available(cid,18) else None
                self.assertEqual(gate.accept(text,{name},272,players,{cid:data['name']}),expected,(cid,suffix))
                self.assertIsNone(gate.accept(text,{name},272,players,{cid:data['name']}))
            gate=NotificationGate();gate.begin_frame(260,players)
            for suffix in ('R','R 준비 완료','R 30초','R-30','R ready'):
                text='04:30 '+name+(' ' if suffix=='R' else ' 님이 ')+suffix
                self.assertIsNone(gate.accept(text,{name},272,players,{cid:data['name']}),(cid,suffix))
        gate=NotificationGate();players=[dict(slot='RED_1',champion_id='Jinx',level=6)];gate.begin_frame(260,players)
        self.assertEqual(gate.accept('04:30 징크스 님이 R - 초강력 초토화 로켓 사용',{'징크스'},272,players,{'Jinx':'징크스'}),('RED_1','R',2))

    def test_enemy_name_single_jamo_correction_is_unique_and_roster_limited(self):
        from chat_notifications import resolve_enemy_name
        players=[{'champion_id':'Sion'},{'champion_id':'Taric'},{'champion_id':'Udyr'}]
        names={'Sion':'사이온','Taric':'타릭','Udyr':'우디르'}
        self.assertEqual(resolve_enemy_name('사이은',players,names),'사이온')
        self.assertEqual(resolve_enemy_name('타력',players,names),'타릭')
        self.assertEqual(resolve_enemy_name('우디로',players,names),'우디르')
        self.assertIsNone(resolve_enemy_name('사이언',players[:1],{'Sion':'타릭'}))
        self.assertIsNone(resolve_enemy_name('사이은',[{'champion_id':'Other'}],{'Other':'사이온XX'}))
        self.assertIsNone(resolve_enemy_name('사이은',[{'champion_id':'A'},{'champion_id':'B'}],{'A':'사이온','B':'사이안'}))

    def test_ocr_timestamp_separators_without_guessing_missing_minutes(self):
        from chat_notifications import normalize_clock
        for text in ('04:30','04•30','04·30','0430','04.30'):
            self.assertEqual(normalize_clock(text),'04:30')
        for text in ('430','04:90','30',':30','04:3'):
            self.assertIsNone(normalize_clock(text))

    def test_ultimate_below_six_and_ready_notifications_rejected(self):
        player=dict(self.enemies[0],level=5)
        self.assertIsNone(self.gate.accept('12:05 녹턴 님이 궁극기 사용',{'녹턴'},726,[player],self.names))
        player['level']=11
        for text in ('12:05 녹턴 궁극기 준비됨','12:05 녹턴 님이 궁극기 준비','12:05 녹턴 님이 궁극기 30초'):
            self.assertIsNone(self.gate.accept(text,{'녹턴'},726,[player],self.names))

    def test_blue_target_and_allied_target_rejected(self):
        self.assertIsNone(self.accept('12:05 녹턴 님이 점멸 사용',set()))
        self.assertIsNone(self.accept('12:05 이블린 님이 점멸 사용',{'이블린'}))
    def test_old_history_and_pre_start_history_rejected(self):
        for stamp in ('10:32','12:00','11:59'):
            self.assertIsNone(self.accept(stamp+' 녹턴 님이 점멸 사용'))
    def test_z_does_not_repeat_event_or_restart_cooldown(self):
        text='12:05 녹턴 님이 점멸 사용'
        self.assertIsNotNone(self.accept(text))
        self.assertIsNone(self.accept(text))
        self.assertIsNone(self.accept(text,now=900))
    def test_missing_time_future_unequipped_and_normal_chat_rejected(self):
        for text in ('녹턴 님이 점멸 사용','12:08 녹턴 님이 점멸 사용',
                     '12:05 녹턴 님이 점화 사용','12:05 녹턴 점멸'):
            self.assertIsNone(self.accept(text))
    def test_new_match_resets_bootstrap(self):
        self.gate.begin_frame(10,self.enemies)
        self.assertIsNone(self.accept('00:09 녹턴 님이 점멸 사용',now=11))
        self.assertIsNotNone(self.accept('00:11 녹턴 님이 점멸 사용',now=12))
    def test_red_glyphs_on_blue_scenery_are_not_classified_as_allied(self):
        from PIL import Image,ImageDraw
        from types import SimpleNamespace
        rect=SimpleNamespace(x=0,y=0,width=60,height=25)
        for background in ((10,60,180),(60,30,100),(20,20,20)):
            image=Image.new('RGB',(60,25),background)
            ImageDraw.Draw(image).rectangle((10,5,13,20),fill=(255,51,51))
            self.assertTrue(red_word(image,rect))
        image=Image.new('RGB',(60,25),(20,20,20))
        ImageDraw.Draw(image).rectangle((10,5,13,20),fill=(20,180,255))
        self.assertFalse(red_word(image,rect))

    def test_missing_runes_do_not_break_live_connection(self):
        self.assertIsNone(confirmed(None))
        self.assertIsNone(confirmed({'primaryRuneTree':None,'secondaryRuneTree':None}))
        self.assertIsNone(confirmed(None,{'generalRunes':None}))

    def test_inspiration_assumes_cosmic_and_full_runes_take_priority(self):
        self.assertTrue(confirmed({'primaryRuneTree':{'id':8300},'secondaryRuneTree':{'id':8100}}))
        self.assertTrue(confirmed({'primaryRuneTree':{'id':8100},'secondaryRuneTree':{'id':8300}}))
        self.assertTrue(confirmed({'secondaryRuneTree':{'id':8300}}))
        self.assertFalse(confirmed({'primaryRuneTree':{'id':8300}}, {'generalRunes':[]}))
        self.assertFalse(confirmed({'primaryRuneTree':{'id':8200},'secondaryRuneTree':{'id':8100}}))
        self.assertTrue(confirmed({}, {'generalRunes':[{'id':8347}]}))

if __name__=='__main__': unittest.main()
