"""Reopen destinations, regrade frozen answers, then exercise the installed package."""
import gzip,hashlib,json,os,shutil,subprocess,sys,tempfile
from pathlib import Path
from score import score
from receiver import receive
HERE=Path(__file__).resolve().parent

def check(consumer,node):
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        for p in (HERE/'sealed').glob('*.gz'):
            (work/p.stem).write_bytes(gzip.decompress(p.read_bytes()))
        for tier in ('first','extra','followup','edition'):
            def load(s):return json.loads((work/(tier+'-'+s+'.json')).read_bytes())
            key=work/(tier+'-key.json')
            published=(HERE/('key-digests.txt' if tier=='first' else tier+'-digest.txt')).read_text()
            assert hashlib.sha256(key.read_bytes()).hexdigest() in published
            assert score(work,tier)==load('results')
            assert receive(work/(tier+'.sqlite'),load('actions'))==load('delivered')
        def run(name,*args):
            return subprocess.check_output([node,str(HERE/name),*map(str,args)],env={**os.environ,'TZ':'UTC'})
        cities=json.loads(run('cities.mjs',consumer,work/'city-input.json'))
        assert cities==json.loads((work/'city-actions.json').read_bytes())
        city_key=json.loads((work/'city-key.json').read_bytes())
        for case in cities:
            values=[v for v in city_key[case['name']] if case['release']=='v1' or v.startswith('US:')]
            assert case['action']==['ask' if len(values)>1 else 'yes' if values else 'no',values]
        for ed in ('v2','archive'):
            dest=work/ed;dest.mkdir()
            for name in ('package.json','package-lock.json'):
                shutil.copy(HERE/'environments'/ed/name,dest/name)
            subprocess.run(['npm','ci','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],cwd=dest,check=True)
        run('qualification.mjs',work,consumer)
        for name in ('prior','current'):
            (work/name).symlink_to(consumer,target_is_directory=True)
        # The previous-model arm calls the unchanged requested-change interface. The original trial installed the parent.
        p=work/'edition-actions.json';original=json.loads(p.read_bytes());p.unlink()
        run('run.mjs',work,'edition')
        replay=json.loads(p.read_bytes())
        def stable(row):
            return (row['id'],row['ed'],row['arm'],row['action'],[{k:v for k,v in e.items() if k!='ns'} for e in row['log']])
        assert list(map(stable,replay))==list(map(stable,original))
        assert receive(work/'replayed.sqlite',replay)==json.loads((work/'edition-delivered.json').read_bytes())
        print('Four sealed cohorts regraded. Both incidents and the revision-bound calendar and city consumers passed.')
if __name__=='__main__':check(Path(sys.argv[1]).resolve(),sys.argv[2])
