"""Gold derives only from CPython's human-maintained transition examples and arithmetic."""
import ast,dataclasses,datetime as dt,hashlib,json,sys
from collections import Counter
from pathlib import Path
def dump(path,value):
    with path.open('x') as f:json.dump(value,f,sort_keys=True,indent=None)
def digest(s):return hashlib.sha256(s.encode()).hexdigest()
def load_examples(path):
    # Load the three fixture classes, without importing or executing CPython's test runner.
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!='a798f4f33ec438efde9723928836ce826da1cdb921934c9da2e68350c1c440bb':
        raise ValueError('CPython fixture differs from the frozen revision')
    body=ast.parse(raw).body
    fixture=ast.Module(body=[x for x in body if isinstance(x,ast.ClassDef) and x.name in ('ZoneOffset','ZoneTransition','ZoneDumpData')],type_ignores=[])
    env=dict(dataclasses=dataclasses,datetime=dt.datetime,timezone=dt.timezone,timedelta=dt.timedelta,ZERO=dt.timedelta(0),ONE_H=dt.timedelta(hours=1))
    exec(compile(fixture,str(path),'exec'),env)
    return env['ZoneDumpData']._get_zonedump()
def main(path,work):
    groups={k:[] for k in ('fold','gap','ordinary')}
    for zone,examples in load_examples(path).items():
        ts=list(examples)
        for t in ts:
            if not 1970<=t.transition.year<=2037 or t.delta==dt.timedelta(0):continue
            if any(other!=t and abs(other.transition_utc-t.transition_utc)<dt.timedelta(hours=12) for other in ts):continue
            edge=t.transition_utc.replace(tzinfo=None)
            group=zone+'|'+edge.isoformat()
            for kind,local in [('fold' if t.fold else 'gap',t.anomaly_start+(t.anomaly_end-t.anomaly_start)/2),('ordinary',t.anomaly_end+dt.timedelta(hours=6))]:
                local=local.replace(microsecond=0)
                dates=set()
                for offset,before in [(t.offset_before.utcoffset,True),(t.offset_after.utcoffset,False)]:
                    utc=local-offset
                    if (utc<edge)==before:dates.add(utc.isoformat(timespec='seconds')+'Z')
                assert len(dates)=={'fold':2,'gap':0,'ordinary':1}[kind]
                rank=digest('source-capacity-13|'+group+'|'+kind)
                groups[kind].append((rank,group,{'id':digest('request|'+rank)[:16],'zone':zone,'wall':local.isoformat(timespec='seconds')},sorted(dates)))
    used=set()
    for name,n in [('first',12),('reserve',6)]:
        visible=[];gold={};current=set()
        for k,rows in groups.items():
            eligible=[row for row in sorted(rows) if row[1] not in used]
            for _,group,request,dates in eligible[:n]:
                visible.append(request);gold[request['id']]={'instants':dates,'kind':k,'transition':group};current.add(group)
        used.update(current)
        visible.sort(key=lambda r:digest('order'+r['id']))
        dump(work/(name+'-visible.json'),visible);dump(work/(name+'-key.json'),gold)
        print(name,dict(Counter(r['kind'] for r in gold.values())),hashlib.sha256((work/(name+'-key.json')).read_bytes()).hexdigest())
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
