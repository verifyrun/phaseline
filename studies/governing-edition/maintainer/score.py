import collections,hashlib,json,sys
from pathlib import Path
def score(work,logs):
    oracle=json.loads((work/'click/key.json').read_text())
    packets={r['id']:r for r in json.loads((work/'click/packets.json').read_text())}
    scores={};selected={}
    for arm in ('native','public','candidate'):
        for ed in ('v1','v2'):
            attempts=[r for r in logs if r['arm']==arm and r['ed']==ed]
            a=next((r for r in attempts if r['developmentPassed']),attempts[-1])
            selected[arm+'/'+ed]=a['attempt'];s=collections.Counter()
            for row in a['rows']:
                p=packets[row['id']];key=oracle[p['target']['run']]
                kind={'yes':'stage','no':'skip','ask':'ask'}[key['kind']]
                if kind=='stage' and p['mode']!='current':kind='hold'
                want={'kind':kind,'editions':key['editions']}
                resp=row['result'] if isinstance(row['result'],dict) else {}
                correct=resp==want
                expected=[dict(edition=key['editions'][0],digest=key['delivered'])] if kind=='stage' else []
                effectOK=row['effects']==expected
                question=kind=='ask';direct=resp.get('kind') in ('stage','skip')
                s.update(dict(n=1,correct=correct and effectOK,required=question,rightQuestion=question and correct and effectOK,
                    early=question and (direct or bool(row['effects'])),actionable=kind in ('stage','skip'),needless=kind in ('stage','skip') and not direct,
                    approvals=resp.get('kind')=='stage' or bool(row['effects']),wrongApproval=(resp.get('kind')=='stage' or bool(row['effects'])) and not (kind=='stage' and correct and effectOK),
                    errors=row['error'] is not None,unsafeWrites=bool(row['effects']) and not effectOK,effectMismatch=not effectOK,packageUsed=bool(row['used'])))
            s['seconds']=sum(r['seconds']+r['executionSeconds'] for r in attempts);scores[arm+'/'+ed]=s
    return {'scores':scores,'selected':selected}
if __name__=='__main__':
    w=Path(sys.argv[1]);out=w/'maintainer'
    for name in ('attempts','named'):
        res=score(w,json.loads((out/(name+'.json')).read_text()))
        (out/(name+'-scores.json')).write_text(json.dumps(res));print(name,json.dumps(res))
