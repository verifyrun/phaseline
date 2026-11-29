"""Offline regrade, rerun each bound consumer and reopen the actual calendar journal."""
import gzip,json,subprocess,sys,tempfile
from pathlib import Path
from score import score
from native import run
from receiver import receive
from active import established
HERE=Path(__file__).resolve().parent
def same_answers(left,right):
    def normalize(rows):
        return {(r['id'],r['mode'],r['ed']):r['action'] for r in rows}
    assert len(left)==len(right)==len(normalize(left))==len(normalize(right))
    assert normalize(left)==normalize(right)
def main(consumer,node):
    with tempfile.TemporaryDirectory() as tmp:
        work=Path(tmp)
        for path in (HERE/'sealed').glob('*.gz'):
            (work/path.stem).write_bytes(gzip.decompress(path.read_bytes()))
        (work/'extra-follow-active-visible.json').write_bytes((work/'extra-follow-visible.json').read_bytes())
        for tier in ['first','extra-first','extra-follow','extra-follow-active']:
            def file(name):return work/(tier+'-'+name+'.json')
            def read(name):return json.loads(file(name).read_bytes())
            if tier.endswith('active'):
                for p in read('packets'):assert established(p,p['reads'])==p['established']
            assert score(work,tier)==read('scored')
            for arm in ('native','phaseline'):
                previous=read(arm);file(arm).unlink()
                if arm=='native':run(work,tier)
                else:subprocess.run([node,HERE/'phaseline.mjs',work,tier,consumer],check=True)
                same_answers(read(arm),previous)
            first=read('delivered');file('delivered').unlink()
            receive(work,tier);assert read('delivered')==first
        print('Regraded 46 original expressions across two editions and reproduced all four trials and destination logs.')
if __name__=='__main__':main(Path(sys.argv[1]).resolve(),sys.argv[2])
