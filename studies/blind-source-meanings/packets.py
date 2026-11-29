"""Restrict each arm to its budgeted reads. No examiner labels or encoded row positions."""
import json,sys
from pathlib import Path
def packets(work,tier):
    def read(file):return json.loads((work/(tier+'-'+file+'.json')).read_text())
    cases={r['id']:r for r in read('visible')}
    plans=[json.loads(l) for l in (work/(tier+'-plans.jsonl')).read_text().splitlines()]
    source={ (r['id'],ed,tag):r for ed in ('v1','v2') for tag in ('calendar','intake') for r in read(ed+'-'+tag)}
    assert len(plans)==len({(p['id'],p['ed']) for p in plans})==2*len(cases)
    for plan in plans:
        case=cases[plan['id']]
        for mode in ('agent','sweep'):
            tags=['calendar','intake'] if mode=='sweep' else ([] if plan['plan']=='none' else plan['plan'].split(' then '))
            assert len(set(tags))==len(tags)<=2
            receipts=[source[case['id'],plan['ed'],tag] for tag in tags]
            for r in receipts:assert all(r[k]==case[k] for k in ('id','text','anchor')) and r['ed']==plan['ed']
            yield {**case,'ed':plan['ed'],'mode':mode,'reads':[{k:r[k] for k in ('source','dates','ns')} for r in receipts]}
if __name__=='__main__':
    work,tier=Path(sys.argv[1]),sys.argv[2]
    with (work/(tier+'-packets.json')).open('x') as f:json.dump(list(packets(work,tier)),f)
