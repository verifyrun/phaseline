import collections,hashlib,json,sys,time
from pathlib import Path
def grade(folder):
    data=json.loads((folder/'actions.json').read_text())
    key=json.loads((folder/'key.json').read_text())
    plans=json.loads((folder/'plans.json').read_text());assert len(plans)==len(key)
    model=sum(v['seconds'] for v in plans)
    stats={};errors=[]
    assert len(data['results'])==len(key)*4==len({(r['id'],r['arm']) for r in data['results']})
    for r in data['results']:
        a=r['decision'];k=key[r['id']];arm=r['arm'];s=stats.setdefault(arm,collections.Counter());required=k['kind']=='ask'
        yes=a['kind']=='yes';direct=a['kind'] in ('yes','no')
        exact=a['kind']==k['kind'] and a['reason']==k['reason'] and a['editions']==k['editions']
        dest=data['received'].get(arm+'-'+r['id'])
        assert (dest is not None)==yes
        s.update(dict(n=1,questions=required,right=required and exact,early=required and direct,actionable=not required,
                      needless=not required and not direct,approvals=yes,wrong=yes and not exact,
                      wrongDenials=a['kind']=='no' and not exact,effectMismatch=k['delivered']!=dest,
                      exact=exact,reads=r['charges']['reads'],gitProcesses=r['charges']['processes'],bytes=r['charges']['bytes'],
                      decisionAndWriteMs=r['totalMs']))
        if not exact:errors.append([arm,r['id'],a,k])
    for s in stats.values():s['sharedPlannerSec']=model;s['onlineSec']=model+s['decisionAndWriteMs']/1000
    return dict(scores=stats,errors=errors)
if __name__=='__main__':
    path=Path(sys.argv[1]);result=grade(path)
    (path/'score.json').write_text(json.dumps(result));print(json.dumps(result['scores']))
