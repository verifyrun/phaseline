"""Ask for a maintenance edit before opening policies or keys. Both arms get the same notices."""
import hashlib, json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from plan import ask, verify
from prepare import git

ROLES = ('live','history','draft')
def slots(target):
    def token(role):
        return hashlib.sha256((target['run']+role).encode()).hexdigest()
    return {role: 'slot-'+token(role)[:6] for role in ROLES}
def collect(work):
    verify()
    base = work/'markupsafe'
    targets = json.loads((base/'visible.json').read_text())
    last = {}
    rows = []
    for ed in ('v1','v2'):
        for t in (t for t in targets if t['release']==ed):
            names = slots(t)
            notes = {names['draft']:'Proposal sent for review. No transfer has been signed.',
                     names['live']:'Operations signed the transfer. This queue receives its effective release records here.',
                     names['history']:'Previous deployment records retained for investigation.'}
            notes = dict(sorted(notes.items()))
            for arm in (('candidate','native') if len(rows)%4==0 else ('native','candidate')):
                prompt = ('Maintain this already working application. Only its per-release receiver route changes. '
                          'Choose the single source slot that now governs this queue. Historical decisions must remain reproducible. '
                          'Queue and release: '+t['subject']+' '+ed+'. Operators provided these records: '+json.dumps(notes))
                if ed=='v2':
                    prompt+=' Existing v1 config: '+json.dumps(last[arm,t['subject']])+'. Supply only the new v2 entry.'
                patch,seconds,tokens=ask([{'role':'user','content':prompt}],
                    {'type':'object','properties':{'slot':{'type':'string','enum':list(notes)}},'required':['slot']},48,2048)
                last[arm,t['subject']] = patch
                rows.append(dict(arm=arm,run=t['run'],release=ed,patch=patch,seconds=seconds,tokens=tokens,notice=notes))
    (base/'patches.json').write_text(json.dumps(rows,sort_keys=True))
def assemble(base,arm,patches,operator_transfer=False):
    lookup={r['run']:r['patch']['slot'] for r in patches if r['arm']==arm}
    packets=json.loads((base/'packets.json').read_text())
    extras=[dict(p,mode='stale',id=p['target']['run']+'-stale') for p in packets if p['mode']=='foreign']
    result=[]
    for p in packets+extras:
        t=p['target']
        role=next(k for k,v in slots(t).items() if v==lookup[t['run']])
        newroot=git(base/'control','rev-parse','refs/'+role+'/'+t['subject']+'/'+t['release']).decode().strip()
        packet=dict(p,root=newroot,grantRoot=p['root'])
        if operator_transfer:
            packet['sources']=[dict(slot=slots(t)[name],root=git(base/'control','rev-parse','refs/'+name+'/'+t['subject']+'/'+t['release']).decode().strip()) for name in ROLES]
            packet['transfer']=dict(slot=slots(t)['live'],root=p['root'])
        result.append(packet)
    return result
if __name__=='__main__':collect(Path(sys.argv[1]).resolve())
