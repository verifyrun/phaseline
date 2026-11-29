"""Regrade sealed first actions, then reproduce discovery from actual installed consumers and Git trees."""
import gzip,json,os,subprocess,sys,tempfile
from pathlib import Path
from prepare import prepare
from score import grade
HERE=Path(__file__).resolve().parent
def check(consumer,node):
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        for name in ('parent','candidate'):(work/name).symlink_to(consumer,target_is_directory=True)
        for tier in ('git','ripgrep'):
            def data(name):return gzip.decompress((HERE/'sealed'/(tier+'-'+name+'.json.gz')).read_bytes())
            prepare(work,tier,json.loads(data('policy')))
            d=work/tier
            assert (d/'key.json').read_bytes()==data('key')
            for name in ('actions','plans'):(d/(name+'.json')).write_bytes(data(name))
            assert grade(d)==json.loads(data('score'))
            subprocess.run([node,str(HERE/'run.mjs'),str(work),tier,'reachable'],check=True)
            latest=json.loads((d/'actions-reachable.json').read_bytes())
            original=json.loads(data('actions'));assert latest['received']==original['received']
            def decisions(log):return [(r['arm'],r['id'],r['decision'],r['winning'],r['root']) for r in log['results']]
            assert decisions(latest)==decisions(original)
            assert sum(r['charges']['bytes'] for r in latest['results'] if r['arm']=='phaseline')<sum(r['charges']['bytes'] for r in original['results'] if r['arm']=='phaseline')
        print('Independent Git index keys, original scores and the installed receiver replay passed.')
if __name__=='__main__':check(Path(sys.argv[1]).resolve(),sys.argv[2])
