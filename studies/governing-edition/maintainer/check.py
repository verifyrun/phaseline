"""Rebuild upstream Git answer keys, regrade original maintainer submissions, and read the actual SQLite bytes."""
import gzip, json, subprocess, sys, tempfile, time
from pathlib import Path
from score import score as cold_score
from client_score import grade
from handoff import assemble, slots
from prepare import prepare

HERE=Path(__file__).resolve().parent
def archived(name):
    return gzip.decompress((HERE/'sealed'/(name+'.json.gz')).read_bytes())
def read(name):
    return json.loads(archived(name))
def run_endpoint(node,consumer,directory,arm,packets):
    directory.mkdir()
    (directory/'packets.json').write_text(json.dumps(packets))
    started=time.perf_counter()
    with subprocess.Popen([node,str(HERE/'service.mjs'),str(consumer),str(directory),str(directory/'db'),arm],
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as service:
        def call(p,observe=False):
            service.stdin.write(json.dumps(dict(id=p['id'],target=p['target'],observe=observe))+'\n')
            service.stdin.flush()
            return json.loads(service.stdout.readline())
        rows={'v1':[],'v2':[]}
        for p in packets:
            edition=p['target']['release']
            answer=call(p)
            retry=call(p) if edition=='v2' and answer.get('status')=='applied' else None
            rows[edition].append(dict(id=p['id'],result=answer,calls=[answer],repeat=retry,
                                      error=answer.get('error'),observed=call(p,True)))
        service.stdin.close()
        if service.wait(timeout=10):raise RuntimeError('receiver failed')
    return [dict(arm=arm,ed=k,rows=v,executionSeconds=0) for k,v in rows.items()],time.perf_counter()-started
def scores_only(result):
    return {arm:{k:v for k,v in score.items() if k!='seconds'} for arm,score in result.items()}
def main(consumer,node,capture=None):
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        for project,prefix in [('click',''),('itsdangerous','itsdangerous-'),('markupsafe','markupsafe-')]:
            folder=root/project
            prepare(root,project,read(prefix+'policy'))
            if capture and project=='markupsafe':
                (capture/'markupsafe-key.json').write_bytes((folder/'key.json').read_bytes())
            else:
                assert (folder/'key.json').read_bytes()==archived(prefix+'key'),project
            key=json.loads((folder/'key.json').read_text())
            subprocess.run([node,str(HERE/'inputs.mjs'),str(folder)],check=True)
            packets=json.loads((folder/'packets.json').read_bytes())
            if project=='click':
                assert packets==read('packets')
                for mode in ('attempts','named'):
                    assert cold_score(root,read(mode))==read(mode+'-scores')
                continue
            if project=='itsdangerous':
                for mode in ('client','client-text','client-reference'):
                    assert grade(read(mode),key)==read(mode+'-scores')
                ext=packets+[dict(p,mode='stale',id=p['target']['run']+'-stale') for p in packets if p['mode']=='foreign']
                assert ext==read('itsdangerous-packets')
            else:
                patches=read('markupsafe-patches')
                targets={p['target']['run']:p['target'] for p in packets}
            times={};outputs=[]
            for arm in ('candidate','native'):
                data=ext if project=='itsdangerous' else assemble(folder,arm,patches)
                rows,times[arm]=run_endpoint(node,consumer,folder/arm,arm,data);outputs+=rows
            scores=scores_only(grade(outputs,key))
            if project=='itsdangerous':
                assert scores==scores_only(read('client-reference-scores'))
            else:
                edits={arm:{ed:sum(row['patch']['slot']==slots(targets[row['run']])['live'] for row in patches
                                   if row['arm']==arm and row['release']==ed) for ed in ('v1','v2')} for arm in times}
                choices={'edits':edits,'scores':scores}
                if capture:
                    (capture/'markupsafe-score.json').write_text(json.dumps(dict(**choices,times=times,
                      modelSeconds={arm:sum(r['seconds'] for r in patches if r['arm']==arm) for arm in times}),sort_keys=True))
                    (capture/'markupsafe-out.json').write_text(json.dumps(outputs,sort_keys=True))
                else:
                    original=read('markupsafe-score')
                    assert scores_only(grade(read('markupsafe-out'),key))==scores==original['scores']
                    assert edits==original['edits']
                repaired=[]; repaired_time={}
                for arm in ('candidate','native'):
                    data=assemble(folder,arm,patches,operator_transfer=True)
                    rows,repaired_time[arm]=run_endpoint(node,consumer,folder/('operator-'+arm),arm,data)
                    repaired+=rows
                verified=scores_only(grade(repaired,key))
                for arm_edition,v in verified.items():
                    assert v['correct']==v['n'] and v['wrongWrites']==0,(arm_edition,v)
                    assert v['recovered']==v['retries']
                if capture:
                    (capture/'operator-out.json').write_text(json.dumps(repaired,sort_keys=True))
                    (capture/'operator-times.json').write_text(json.dumps(repaired_time,sort_keys=True))
                else:
                    assert verified==scores_only(grade(read('operator-out'),key))
                print('Same sealed edits with authenticated transfers:',json.dumps(verified,sort_keys=True))
    print('Sealed cold scores, independent Git answers, installed receiver and restarted SQLite destinations verified.')
if __name__=='__main__':
    main(Path(sys.argv[1]).resolve(),sys.argv[2],Path(sys.argv[3]) if len(sys.argv)>3 else None)
