"""Offline Korean and Chinese recognizers shared by all display profiles."""
import json
import pathlib
import sys
import threading
from functools import lru_cache

live_names = {}
_context = threading.local()

def is_chinese():
    return getattr(_context,'chinese',pathlib.Path(sys.executable).stem.lower().endswith('_cn'))

@lru_cache(maxsize=1)
def chinese_details():
    root=__import__('paths').resource_root()
    return json.loads((root/'data/champions_zh_details.json').read_text(encoding='utf-8'))

def observe_live_names(players, raw_players):
    global live_names
    live_names={p.champion_id:raw.get('championName','') for p,raw in zip(players,raw_players)
                if raw.get('championName')}

def champion_names():
    from ability_rules import champion_data
    if not is_chinese():
        return {cid:d['name'] for cid,d in champion_data().items()}
    return {cid:live_names.get(cid) or d['title'] for cid,d in chinese_details().items()}

def ultimate_names(champion):
    from ability_rules import champion_data
    names=[champion_data().get(champion,{}).get('ult',{}).get('name','')]
    if is_chinese():
        names.append(chinese_details().get(champion,{}).get('ult',{}).get('name',''))
    return names

def ocr_engines():
    """Installed local recognizers; each frame can use every supported language."""
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.globalization import Language
    tags=[x.language_tag for x in OcrEngine.available_recognizer_languages
          if x.language_tag.lower().startswith(('ko','zh'))]
    result=[]
    for tag in tags:
        engine=OcrEngine.try_create_from_language(Language(tag))
        if engine is not None:
            result.append((tag,engine))
    return result


def ocr_engine():
    engines=ocr_engines()
    return engines[0][1] if engines else None


def select_ocr_language(tag):
    _context.chinese=tag.lower().startswith('zh')


@lru_cache(maxsize=1)
def alias_catalog():
    root=__import__('paths').resource_root()
    return json.loads((root/'data/champion_aliases.json').read_text(encoding='utf-8'))


def champion_name_sets():
    """Keep regional personal names and epithets, independent of client locale."""
    primary=champion_names()
    yield primary
    for locale,catalog in alias_catalog().items():
        if locale.startswith('zh') != is_chinese():
            continue
        for index in (0,1):
            yield {cid:labels[index] for cid,labels in catalog.items()}
