"""Read deployed grammar and room inventory. The adapters never read upstream test sentences or slots."""
import json, subprocess
from pathlib import Path

import yaml
from hassil import Intents,TextSlotList,parse_sentence,recognize_all
from hassil.sample import sample_sentence

PINS={"v1":"b1e9b9890fc444f426cafc073aa588ecdc8a0083","v2":"0da196667eed54016896c6bb15a6a30a8acb0d21"}
INTENTS={"HassTurnOn":"on","HassTurnOff":"off"}
def git(repo,rev,path):
    return subprocess.check_output(["git","-C",repo,"show",rev+":"+path])
def slug(name):return name.casefold().replace(" ","_")
def grammar(repo,ed,areas,scope="area"):
    rules={}
    for file in ("common","verbs","light"):
        rules.update(yaml.safe_load(git(repo,PINS[ed],"rules/en/"+file+".yaml"))["expansion_rules"])
    intents={};blocks=[]
    for name,op in INTENTS.items():
        source=yaml.safe_load(git(repo,PINS[ed],"sentences/en/"+name+"/"+scope+"_domain.yaml"))
        groups=[g for g in source["data"] if not g.get("speech_to_phrase")]
        blocks.extend((op,g["inferred_domain"],g["sentences"]) for g in groups)
        intents[name]={"data":[{"sentences":g["sentences"],"slots":{"domain":g["inferred_domain"]}} for g in groups]}
    doc={"language":"en","intents":intents,"expansion_rules":rules}
    engine=Intents.from_dict(doc)
    names=TextSlotList.from_strings(areas,name=scope)
    return blocks,engine,names,rules

def parts(template):
    """Split only at word boundaries between groups. Preserve optional text and suffixes inside a word."""
    groups=[];word="";level=0
    for ch in template:
        if ch.isspace() and not level:
            if word:groups.append(word);word=""
            continue
        level+=(ch in "([")-(ch in ")]")
        assert level>=0
        word+=ch
    assert level==0
    if word:groups.append(word)
    return groups

def export(blocks,areas,rules,scope="area"):
    catalog={};memo={}
    rules={k:parse_sentence(v) for k,v in rules.items()}
    for op,domain,templates in blocks:
        for area in areas:
            key=".".join((op,domain,slug(area)))
            forms=catalog.setdefault(key,[])
            for template in templates:
                words=[]
                for part in parts(template):
                    if part=="{"+scope+"}":alts=[area]
                    else:
                        if part not in memo:
                            assert "{" not in part and "}" not in part
                            memo[part]=sorted({s.strip() for s in sample_sentence(parse_sentence(part),expansion_rules=rules)})
                        alts=memo[part]
                    words.append(alts)
                forms.append({"words":words})
    return catalog

def native_meanings(text,engine,names,scope="area"):
    choices=set()
    for match in recognize_all(text,engine,slot_lists={scope:names}):
        values=match.entities
        choices.add(".".join((INTENTS[match.intent.name],str(values["domain"].value),slug(str(values[scope].value)))))
    return sorted(choices)
