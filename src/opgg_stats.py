"""OP.GG 공개 페이지의 증강 정보만 읽고 로컬에 캐시한다."""
import json
import pathlib
import re
import time
import unicodedata


def normalized(text):
    return re.sub(r'[^\w가-힣\u3400-\u9fff]','',unicodedata.normalize('NFKC',text)).casefold()


def flight_text(document):
    parts=[]
    for match in re.finditer(r'self\.__next_f\.push\((\[.*?\])\)</script>',document):
        try:
            row=json.loads(match[1])
            if len(row)>1 and isinstance(row[1],str):
                parts.append(row[1])
        except (ValueError,IndexError):
            pass
    return ''.join(parts)


def records(document):
    text=flight_text(document)
    decoder=json.JSONDecoder()
    for match in re.finditer(r'(?:^|\n)[0-9a-f]+:',text):
        try:
            value,_=decoder.raw_decode(text[match.end():])
            yield value
        except ValueError:
            pass


def walk(value):
    if isinstance(value,dict):
        yield value
        for child in value.values():
            yield from walk(child)
    elif isinstance(value,list):
        for child in value:
            yield from walk(child)


def parse_augments(document,mode,champion_id=None):
    found={}
    for record in records(document):
        for obj in walk(record):
            icon=str(obj.get('largeIcon') or obj.get('image_url') or obj.get('image') or '')
            if not obj.get('name') or 'augment/' not in icon:
                continue
            entry=dict(name=obj['name'],id=obj.get('id'),icon=icon,mode=mode)
            if isinstance(obj.get('tier'),int):
                entry['tier']=obj['tier']
            for source,destination in (('win_rate','win_rate'),('pick_rate','pick_rate'),('performance','performance'),('popular','pick_rate')):
                if isinstance(obj.get(source),(int,float)):
                    entry[destination]=obj[source]
            if champion_id is not None:
                specific=next((p for p in obj.get('champions',[]) if p.get('id')==champion_id),None)
                if specific:
                    entry.update({k:specific[k] for k in ('tier','performance','popular') if k in specific})
            found[normalized(entry['name'])]=entry
    patch=re.search(r'"patch":"([0-9.]+)"',flight_text(document))
    return dict(source='OP.GG',mode=mode,patch=patch[1] if patch else None,
                fetched_at=time.time(),augments=list(found.values()))


def download(url):
    from urllib.parse import urlparse
    import requests
    from network_policy import opgg_connection
    parsed=urlparse(url)
    if parsed.scheme!='https' or parsed.hostname!='op.gg' or not re.match(r'^/(ko|zh-cn|zh-tw)/lol/modes/',parsed.path):
        raise ValueError('허용되지 않은 통계 주소입니다')
    with opgg_connection():
        with requests.Session() as session:
            session.trust_env=False
            response=session.get(url,timeout=(5,15),allow_redirects=False,stream=True)
            response.raise_for_status()
            if response.status_code!=200:
                raise ValueError('통계 페이지를 확인할 수 없습니다')
            chunks=[];size=0
            for chunk in response.iter_content(65536):
                size+=len(chunk)
                if size>8_000_000:
                    raise ValueError('통계 응답이 너무 큽니다')
                chunks.append(chunk)
            return b''.join(chunks).decode('utf-8')


class AugmentCache:
    def __init__(self,folder):
        self.folder=pathlib.Path(folder)
        self.folder.mkdir(parents=True,exist_ok=True)

    def load(self,mode,slug,champion_id=None,locale='ko'):
        if locale not in ('ko','zh-cn','zh-tw'):raise ValueError('지원하지 않는 통계 언어입니다')
        if mode not in ('aram-mayhem','arena') or not re.fullmatch('[a-z0-9-]+',slug):
            raise ValueError('게임 모드 또는 챔피언 이름을 확인할 수 없습니다')
        path=self.folder/(mode+'-'+slug+('' if locale=='ko' else '-'+locale)+'.json')
        previous=None
        try:
            previous=json.loads(path.read_text(encoding='utf-8'))
            if time.time()-previous.get('fetched_at',0)<86400 and previous.get('augments'):
                return previous
        except (OSError,ValueError):
            pass
        try:
            url='https://op.gg/'+locale+'/lol/modes/'+mode+'/'+slug+'/augments'
            result=parse_augments(download(url),mode,champion_id)
            if not result['augments']:
                raise ValueError('증강 통계가 없는 페이지입니다')
            result['url']=url
            temporary=path.with_suffix('.tmp')
            temporary.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
            temporary.replace(path)
            return result
        except Exception:
            if previous and previous.get('augments'):
                previous['stale']=True
                return previous
            raise


def merge_aliases(primary,translations):
    """증강 ID가 같은 지역별 이름만 묶고 티어는 원본 출처 값을 유지한다."""
    import copy
    result=copy.deepcopy(primary)
    for entry in result.get('augments',[]):
        aliases={entry['name']}
        if entry.get('id') is not None:
            for translation in translations:
                for other in translation.get('augments',[]):
                    if str(other.get('id'))==str(entry['id']):aliases.add(other['name'])
        entry['aliases']=sorted(aliases)
    return result
