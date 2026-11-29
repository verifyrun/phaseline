"""Reproduce decisions from the installed package and grade the immutable first actions offline."""
import gzip,json,subprocess,sys,tempfile
from pathlib import Path
from score import replay

base=Path(__file__).resolve().parent
consumer=Path(sys.argv[1]).resolve()
node=sys.argv[2]
def run(script,*args):
    subprocess.run([node,base/script,*args],check=True)
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    for source in (base/'sealed').glob('*.gz'):
        (root/source.stem).write_bytes(gzip.decompress(source.read_bytes()))
    def load(n):return json.loads((root/(n+'.json')).read_bytes())
    assert replay(root)==load('results')
    first={run:(decision,exact) for run,decision,_,exact in load('phaseline')}
    (root/'phaseline.json').unlink()
    run('consumer.mjs',root,consumer)
    assert {run:(decision,exact) for run,decision,_,exact in load('phaseline')}==first
    gold=load('floor-withheld')
    for arm in ('native','phaseline'):
        joined={}
        for ed in ('v1','v2'):
            name='floor-'+ed+'-'+arm
            original=load(name)
            if arm=='phaseline':
                (root/(name+'.json')).unlink()
                run('floor_consumer.mjs',root,consumer,ed)
                assert load(name)==original
            assert not joined.keys() & original.keys()
            joined.update(original)
        assert joined==gold
    first_routes=load('massive-phaseline')
    vocabulary_gold=load('massive-key')
    assert first_routes==load('massive-native')
    assert len(vocabulary_gold)==220 and sum(v is not None for v in vocabulary_gold.values())==46
    assert sum(route is not None and route==vocabulary_gold[i] for i,route in first_routes.items())==4
    assert all(route is None or route==vocabulary_gold[i] for i,route in first_routes.items())
    (root/'massive-phaseline.json').unlink()
    run('cross_corpus.mjs',root,consumer)
    assert load('massive-phaseline')==first_routes
    dev_first=load('massive-dev-phaseline')
    assert dev_first==load('massive-dev-native') and len(dev_first)==118
    (root/'massive-dev-phaseline.json').unlink()
    run('independent_suggestions.mjs',root,consumer)
    assert load('massive-dev-phaseline')==dev_first
    run('brightness-replay.mjs',root,consumer)
    run('old-eight.mjs',consumer)
    run('signed-receiver.mjs',consumer)
    print('Regraded all four first-decision arms, replayed both installed editions and checked the signed receiver after restart.')
