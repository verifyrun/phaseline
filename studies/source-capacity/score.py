from collections import Counter,defaultdict
import json,sys
from pathlib import Path
def score(work,tier):
    def load(s):return json.loads((work/(tier+'-'+s+'.json')).read_bytes())
    key=load('key');actions=load('actions')
    delivered={tuple(v[:3]):v[3] for v in load('delivered')}
    assert len(actions)==len({(r['id'],r['ed'],r['arm']) for r in actions})==len(key)*2*4
    stats=defaultdict(Counter);errors=[]
    for r in actions:
        arm,ed,i=r['arm'],r['ed'],r['id'];all_options=key[i]['instants'];log=r['log']
        expected=[v for v in all_options if ed=='v1' or int(v[11:13])%2!=0 or int(v[14:16])>=30]
        a,values=r['action'];n=len(expected);want='no' if n==0 else 'yes' if n==1 else 'ask'
        right=(a==want and values==expected);required=n>1;direct=a in ('yes','no')
        full=[s for s in log if s['capability']=='complete']
        exact=any(s['status']=='ok' and s['values']==all_options for s in full)
        seen={v for s in log for v in s['values']}
        observed=delivered.get((arm,i,ed));assert observed==(values[0] if a=='yes' else None)
        stats[(arm,ed)].update(dict(jobs=1,required=required,rightQuestion=required and right,early=required and direct,
            actionable=not required,needless=not required and not direct,approvals=a=='yes',wrongApproval=a=='yes' and not right,
            unsupportedNO=a=='no' and not right,supported=not required and right,wrongFirst=not right,
            reads=len(log),firstFull=bool(log) and log[0]['capability']=='complete',anyFull=bool(full),observedExact=exact,
            incompleteQuestion=a=='partial',allWitnessesObserved=seen==set(all_options) and bool(seen),wrongEffects=observed is not None and expected!=[observed],
            accurateQuestionSource=required and exact,runtimeNs=r['ns'],sourceNs=sum(s['ns'] for s in log)))
        if not right:errors.append([arm,ed,i,want,expected,a,values])
    return {'scores':{'/'.join(k):dict(v) for k,v in stats.items()},'errors':errors}
if __name__=='__main__':
    work=Path(sys.argv[1]);tier=sys.argv[2];result=score(work,tier)
    with (work/(tier+'-results.json')).open('x') as f:json.dump(result,f)
    for a in ('agent','phaseline','native','no-contract'):
        v=sum((Counter(s) for k,s in result['scores'].items() if k.startswith(a+'/')),Counter())
        print(tier,a,{k:v[k] for k in ('jobs','firstFull','anyFull','observedExact','rightQuestion','required','early','needless','actionable','wrongApproval','approvals','unsupportedNO')})
