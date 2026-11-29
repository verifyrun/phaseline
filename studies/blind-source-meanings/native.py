import json,sys,time
from pathlib import Path

def decide(packet):
    if packet.get('established') is False:return ['hold',[]]
    reads=packet['reads']
    if {r['source'] for r in reads}!={'calendar','intake'} or not all(r['dates'] for r in reads):
        return ['hold',[]]
    allowed={day for r in reads for day in r['dates'] if packet['ed']=='v1' or day>=packet['anchor'][:10]}
    if not allowed:return ['no',[]]
    return ['yes' if len(allowed)==1 else 'ask',sorted(allowed)]

def run(work,tier):
    rows=json.loads((work/(tier+'-packets.json')).read_text())
    out=[]
    for row in rows:
        start=time.perf_counter_ns(); action=decide(row)
        out.append(dict(id=row['id'],ed=row['ed'],mode=row['mode'],action=action,ns=time.perf_counter_ns()-start))
    with (work/(tier+'-native.json')).open('x') as f:json.dump(out,f)
if __name__=='__main__':
    sample={'reads':[{'source':'calendar','dates':['2030-01-01']},{'source':'intake','dates':['2029-12-01']}],
            'anchor':'2030-01-01T12:00:00','ed':'v1'}
    assert decide(sample)==['ask',['2029-12-01','2030-01-01']]
    assert decide({**sample,'ed':'v2'})==['yes',['2030-01-01']]
    assert decide({**sample,'reads':sample['reads'][:1]})==['hold',[]]
    if len(sys.argv)>1:run(Path(sys.argv[1]),sys.argv[2])
