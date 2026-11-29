"""Write only requests and anchors to the visible deck. The adapters never import this module."""
import datetime as dt
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

def write(path, obj):
    with path.open('x') as f:
        json.dump(obj, f, sort_keys=True, ensure_ascii=False)

def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()

def main(source, work, extended=False):
    data=json.loads(source.read_text(encoding='utf-8-sig'))
    groups={1:[],2:[]}; skipped=Counter()
    for row,item in enumerate(data):
        raw=item['Input'];ref=item.get('Context',{}).get('ReferenceDateTime')
        results=item.get('Results',[])
        if not ref or (not extended and (item.get('NotSupported') or item.get('NotSupportedByDesign'))):
            skipped['skip flag or absent anchor']+=1;continue
        text=results[0].get('Text','') if len(results)==1 else ''
        if not text or (text.casefold() not in raw.casefold() if extended else text.casefold()!=raw.casefold()):
            skipped['not one full-span result']+=1;continue
        values=results[0].get('Resolution',{}).get('values',[])
        if not values or not all((not extended or not v.get('Mod',v.get('mod'))) and v.get('type')=='date' and re.fullmatch(r'\d{4}-\d{2}-\d{2}',v.get('value','')) for v in values):
            skipped['not a set of concrete dates']+=1;continue
        dates=sorted({dt.date.fromisoformat(v['value']).isoformat() for v in values})
        if len(dates) not in groups:
            skipped['cardinality other than one or two']+=1;continue
        anchor=dt.datetime.fromisoformat(ref).replace(tzinfo=None).isoformat()
        raw=text if extended else raw
        norm=' '.join(raw.casefold().split())
        stamp=digest('phaseline-calendar-13|'+norm+'|'+anchor)
        groups[len(dates)].append((stamp,norm,raw,anchor,dates,row))
    used=set()
    if extended:
        used={' '.join(r['text'].casefold().split()) for r in json.loads((work/'first-visible.json').read_text())}
    prefix='extra-' if extended else ''
    cohorts={'first':([],{}),'follow':([],{})}
    for size,group in groups.items():
        count=0
        for stamp,norm,raw,anchor,dates,row in sorted(group):
            if norm in used:continue
            used.add(norm)
            tier='first' if count<12 else 'follow'
            visible,truth=cohorts[tier];key=stamp[:14]
            visible.append({'id':key,'text':raw,'anchor':anchor})
            truth[key]={'dates':dates,'sourceRow':row}
            count+=1
            if count==20:break
        print('eligible before text dedup',size,len(group),'sampled',count)
    for tier,(visible,truth) in cohorts.items():
        visible.sort(key=lambda r:digest('shuffle|'+r['id']))
        write(work/(prefix+tier+'-visible.json'),visible);write(work/(prefix+tier+'-key.json'),truth)
        print(tier,'sealed key sha256',hashlib.sha256((work/(prefix+tier+'-key.json')).read_bytes()).hexdigest())
    print('input rows',len(data),'excluded',dict(skipped))
if __name__=='__main__':main(Path(sys.argv[1]),Path(sys.argv[2]),'--extended' in sys.argv[3:])
