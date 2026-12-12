"""Conservative, timestamped enemy chat notifications. No audio or network OCR."""
import re
import unicodedata
from functools import lru_cache

SPELLS = {'점멸':'SummonerFlash','순간이동':'SummonerTeleport','점화':'SummonerDot',
          '탈진':'SummonerExhaust','달진':'SummonerExhaust','회복':'SummonerHeal','유체화':'SummonerHaste',
          '정화':'SummonerBoost','방어막':'SummonerBarrier','강타':'SummonerSmite',
          '텔레포트':'SummonerTeleport','텔포':'SummonerTeleport',
          '해방된순간이동':'SummonerTeleport','베리어':'SummonerBarrier',
          '배리어':'SummonerBarrier','힐':'SummonerHeal','고스트':'SummonerHaste','원시의강타':'SummonerSmite',
          '풀려난강타':'SummonerSmite','강력순간이동':'SummonerTeleport'}

SPELLS.update({'闪现':'SummonerFlash','閃現':'SummonerFlash','传送':'SummonerTeleport',
 '傳送':'SummonerTeleport','引燃':'SummonerDot','点燃':'SummonerDot','點燃':'SummonerDot',
 '虚弱':'SummonerExhaust','虛弱':'SummonerExhaust','治疗术':'SummonerHeal','治疗':'SummonerHeal',
 '治癒':'SummonerHeal','治愈':'SummonerHeal','治癒術':'SummonerHeal',
 '疾跑':'SummonerHaste','幽灵疾步':'SummonerHaste','幽靈疾步':'SummonerHaste',
 '净化':'SummonerBoost','淨化':'SummonerBoost','净化术':'SummonerBoost',
 '屏障':'SummonerBarrier','光盾':'SummonerBarrier','惩戒':'SummonerSmite','懲戒':'SummonerSmite','氵台':'SummonerHeal',
 '丙现':'SummonerFlash','丙現':'SummonerFlash','閂現':'SummonerFlash',
 '鬼步':'SummonerHaste','重击':'SummonerSmite','重擊':'SummonerSmite',
 '治療':'SummonerHeal','治療術':'SummonerHeal',
 '点':'SummonerDot','光后':'SummonerBarrier','光眉':'SummonerBarrier'})


def notification_tail(text,name):
    text=compact(unicodedata.normalize('NFKC',text))
    name=compact(unicodedata.normalize('NFKC',name))
    # Sender prefixes can contain either ASCII or full-width Chinese colons.
    message=re.split('[:：]',text,maxsplit=1)[-1]
    for candidate in (text,message):
        if candidate.startswith(name+'님티'):
            return candidate[len(name+'님티'):]
        if candidate.startswith(name+'님이'):
            return candidate[len(name+'님이'):]
        if candidate.startswith(name):
            tail=candidate[len(name):]
            for marker in ('已使用了','已经使用了','已陋用了','已陋用','已使用','已经使用','使用了','施放了'):
                if tail.startswith(marker):
                    used=tail[len(marker):]
                    # An explicit used-R prefix is enough; the ability title
                    # after the dash is deliberately not required or interpreted.
                    if re.match(r'^[Rr](?:$|[-–—:一]|[\u3400-\u9fff])',used):
                        return 'R使用'
                    return used+'使用'
            if re.match(r'^已使[Rr](?:$|[-–—:一]|[\u3400-\u9fff])',tail):
                return 'R使用'
            if re.search('[\u3400-\u9fff]',name) and tail[:1] in ('R','r'):
                return tail
    return None



@lru_cache(maxsize=8192)
def simplified(text):
    # Windows' offline script conversion preserves regional champion names.
    import sys
    if sys.platform=='win32' and re.search('[\u3400-\u9fff]',text):
        import ctypes
        output=ctypes.create_unicode_buffer(len(text)*2+8)
        if ctypes.windll.kernel32.LCMapStringW(0x0804,0x02000000,text,len(text),output,len(output)):
            return output.value
    return text


def compact(text):
    return simplified(re.sub(r'\s+', '', text))


@lru_cache(maxsize=1)
def normalized_spells():
    return {compact(label):spell for label,spell in SPELLS.items()}


def normalize_clock(text):
    text = unicodedata.normalize('NFKC', text)
    text = re.sub(r'^[^0-9]+|[^0-9]+$', '', compact(text))
    if text.count(':')==1:
        text=re.sub(r'[.·•]', '',text)
    match = re.fullmatch(r'(\d{1,3})[:.·•]([0-5]\d)',text)
    if match:
        return match[1]+':'+match[2]
    if re.fullmatch(r'\d{4,5}',text) and int(text[-2:])<60:
        return text[:-2]+':'+text[-2:]
    return None


def clock_from_line(text):
    text=compact(unicodedata.normalize('NFKC',text))
    match=re.match(r'^\[?(\d{1,3})[:.·•]([0-5]\d)(?=\D|$)',text)
    return match[1]+':'+match[2] if match else None


def cjk_name_key(text):
    text=compact(unicodedata.normalize('NFKC',text))
    for parts,glyph in (('扌立','拉'),('扌乇','托'),('亻尹','伊'),('阝可','阿'),('耳阝','耶')):
        text=text.replace(parts,glyph)
    # Observed low-resolution Chinese glyph confusions (赛特 -> 審持).
    text=text.translate(str.maketrans({'賽':'赛','審':'赛','审':'赛','持':'特'}))
    return re.sub(r'[·•.．]', '',text)


def one_cjk_edit(left,right):
    if abs(len(left)-len(right))>1:
        return False
    if len(left)==len(right):
        return sum(a!=b for a,b in zip(left,right))<=1
    if len(left)>len(right):
        left,right=right,left
    return any(right[:i]+right[i+1:]==left for i in range(len(right)))


def select_clock(line_text, isolated_text, game_time):
    candidates = [clock_from_line(line_text), normalize_clock(isolated_text)]
    # Prefer a complete plausible reading, never repair a clock by guessing
    # minutes from game time. The notification gate still checks startup/age.
    for stamp in candidates:
        if stamp:
            minute, second = map(int, stamp.split(':'))
            if 0 <= game_time-(minute*60+second) <= 6:
                return stamp
    return next((stamp for stamp in candidates if stamp), None)


def _hangul_parts(character):
    number = ord(character)-0xAC00
    if 0 <= number < 11172:
        return number//588,(number%588)//28,number%28
    return (character,)


def resolve_enemy_name(observed, enemies, names):
    observed = compact(unicodedata.normalize('NFKC', observed))
    # Windows Korean OCR splits the glyph 애 into Latin 0H/OH at this HUD size.
    # Resolve only against the current enemy roster, preserving ambiguity checks.
    observed = re.sub(r'[0Oo]H', '애', observed)
    candidates = {compact(names.get(player['champion_id'],'')) for player in enemies}
    if observed in candidates:
        return observed
    close = []
    for name in candidates:
        if len(name)!=len(observed) or not name:
            continue
        changes = 0
        for actual,read in zip(name,observed):
            if actual == read:
                continue
            left,right = _hangul_parts(actual),_hangul_parts(read)
            if len(left)!=3 or len(right)!=3:
                changes += 2
            else:
                changes += sum(a!=b for a,b in zip(left,right))
        if changes==1:
            close.append(name)
    return close[0] if len(close)==1 else None


class NotificationGate:
    def __init__(self):
        self.started = None
        self.last_time = None
        self.roster = None
        self.seen = set()

    def begin_frame(self, game_time, enemies):
        roster = tuple(sorted((p['slot'], p['champion_id']) for p in enemies))
        if (self.started is None or roster != self.roster or
                game_time < self.last_time - 5):
            self.started = game_time
            self.seen.clear()
            self.roster = roster
        self.last_time = game_time

    def accept(self, text, red_targets, game_time, enemies, names):
        # Require a complete timestamp. Never infer a missing minute from now.
        self.last_reason='invalid_timestamp_or_uninitialized'
        stamp = re.match(r'^\s*\[?\s*(\d{1,3})\s*:\s*([0-5]\d)\s*\]?', text)
        if not stamp or self.started is None:
            return None
        used = int(stamp[1])*60 + int(stamp[2])
        if used <= self.started or not 0 <= game_time-used <= 6:
            self.last_reason='old_or_out_of_range_alert'
            return None
        self.last_reason='unrecognized_target_or_usage'
        red_targets={compact(name) for name in red_targets}
        body = compact(text[stamp.end():])
        for player in enemies:
            name = compact(names.get(player['champion_id'], ''))
            if not name or name not in red_targets:
                continue
            tail = notification_tail(body,name)
            if tail is None:
                continue
            if tail[:1] in ('R','r'):
                # The user treats the honorific + R prefix as a cast marker,
                # regardless of the following localized ability name.
                if (any(word in tail.casefold() for word in
                        ('준비','대기중','재사용대기','쿨타임','미습득','ready',
                         '冷却','冷卻','准备','準備','就绪','就緒','未学习','未學習')) or
                        re.search(r'\d+(?:\.\d+)?(?:초|秒|s|%)',tail,re.IGNORECASE) or
                        re.match(r'^[Rr][-–—:：]?\d',tail)):
                    self.last_reason='ready_or_cooldown_notification'
                    continue
                label = 'R'
            elif tail.endswith(('사용','使用')):
                label = tail[:-2]
            else:
                continue
            spell_label=label.replace('氵台','治').replace('冫台','治')
            spell = SPELLS.get(label) or SPELLS.get(spell_label) or normalized_spells().get(spell_label)
            if spell:
                from spell_rules import canonical_spell_id
                which = next((key for key in ('D','F') if canonical_spell_id(player.get(
                    'spell_'+key.lower()+'_id')) == spell), None)
            else:
                from ability_rules import r_available, EXCLUDED_ULTIMATES
                if label[:1] in ('R','r') and len(label)>1:
                    label = label[1:].lstrip('-–—:：')
                from client_locale import ultimate_names
                ultimates = {compact(unicodedata.normalize('NFKC',name)) for name in ultimate_names(player['champion_id']) if name}
                if label not in ('궁','궁극기','R','r','终极技能','終極技能','大招') and label not in ultimates:
                    self.last_reason='unknown_ability_label'
                    continue
                if not r_available(player['champion_id'],player.get('level',1)):
                    self.last_reason='ultimate_excluded' if player['champion_id'] in EXCLUDED_ULTIMATES else 'ultimate_unavailable_at_level'
                    return None
                spell,which = 'R','R'
            key = (used, player['slot'], spell)
            if which is None or key in self.seen:
                self.last_reason='spell_not_equipped' if which is None else 'duplicate'
                return None
            self.last_reason='accepted'
            self.seen.add(key)
            return player['slot'], which, game_time-used

        return None


def red_word(image, rect):
    x,y,w,h = map(int, (rect.x,rect.y,rect.width,rect.height))
    crop = image.crop((max(0,x),max(0,y),min(image.width,x+w),min(image.height,y+h)))
    red = 0
    for r,g,b in crop.convert('RGB').getdata():
        # LoL enemy-name glyphs are red (#ff3333). Blue scenery behind
        # the transparent chat is not evidence that the glyphs are allied.
        red += r >= 180 and r-max(g,b) >= 90 and abs(g-b) <= 28
    return red >= max(5, crop.width*crop.height*.015)
