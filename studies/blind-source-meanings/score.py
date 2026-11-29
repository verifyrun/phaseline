"""Grade against external dates, never against consensus among installed source outputs."""
import collections,json,sys
from pathlib import Path
def score(work,tier):
    def read(name):return json.loads((work/(tier+'-'+name+'.json')).read_text())
    key=read('key');visible={r['id']:r for r in read('visible')}
    packets={(r['id'],r['ed'],r['mode']):r for r in read('packets')}
    delivered={tuple(row[:4]):row[4] for row in read('delivered')}
    scores=collections.defaultdict(collections.Counter);errors=[];v2changes=0
    for rid,r in visible.items():
        dates=key[rid]['dates'];future=[d for d in dates if d>=r['anchor'][:10]]
        v2changes+=int(future!=dates)
    for arm in ('native','phaseline'):
        rows=read(arm)
        assert len(rows)==len(packets)==len(key)*4 and {(r['id'],r['ed'],r['mode']) for r in rows}==set(packets)
        for r in rows:
            rid,ed,mode=r['id'],r['ed'],r['mode'];p=packets[rid,ed,mode]
            dates=[d for d in key[rid]['dates'] if ed=='v1' or d>=p['anchor'][:10]]
            a,given=r['action'];ambiguous=len(dates)>1;direct=a in ('yes','no')
            good=(a==('ask' if ambiguous else 'yes' if dates else 'no') and given==dates)
            recorded=delivered.get((arm,mode,rid,ed))
            assert recorded==(given[0] if a=='yes' else None)
            s=scores[(arm,mode,ed)]
            for k,v in dict(jobs=1,required=ambiguous,actionable=not ambiguous,right=ambiguous and good,
                      early=ambiguous and direct,needless=not ambiguous and not direct,approvals=a=='yes',
                      wrongApprovals=a=='yes' and not good,unsupportedNO=a=='no' and not good,
                      directCorrect=not ambiguous and good, wrongQuestion=a=='ask' and not good,
                      wrongEffects=recorded is not None and dates!=[recorded],reads=len(p['reads']),
                      adapterNs=r['ns'],sourceNs=sum(v['ns'] for v in p['reads'])).items():s[k]+=v
            if not good:errors.append(dict(arm=arm,mode=mode,ed=ed,id=rid,actual=[a,given],gold=dates))
    return {'scores':{'/'.join(k):dict(v) for k,v in scores.items()},'changedAcrossV2':v2changes,'errors':errors}
if __name__=='__main__':
    w=Path(sys.argv[1]);tier=sys.argv[2];result=score(w,tier)
    with (w/(tier+'-scored.json')).open('x') as f:json.dump(result,f,sort_keys=True)
    for mode in ('agent','sweep'):
        group=sum((collections.Counter(v) for k,v in result['scores'].items() if k.startswith('phaseline/'+mode+'/')),collections.Counter())
        print(tier,mode,dict(group))
