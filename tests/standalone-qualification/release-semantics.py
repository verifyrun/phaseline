"""Consumer qualification, independent of generated witnesses. One installed executable per run."""
import itertools
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

cli = Path(sys.argv[1]).resolve()
def run(*args):
    r = subprocess.run([cli, *args], text=True, capture_output=True, check=False)
    assert r.returncode == 0 and not r.stderr.strip(), (args, r.returncode, r.stdout, r.stderr)
    return json.loads(r.stdout)

names = ('left', 'right', 'label')
rules = ''.join(f'fact {n} from desk.{n} owner steward missing hold_dependents\n' for n in names)
settings = list(itertools.product((False, True), repeat=2))
editions = {
    'both': ('left and right', [False, False, False, True]),
    'either': ('left or right', [False, True, True, True]),
    'left': ('left', [False, False, True, True]),
    'right': ('right', [False, True, False, True]),
    'same': ('(left and right) or (not left and not right)', [True, False, False, True]),
    'opposite': ('(left and not right) or (not left and right)', [False, True, True, False]),
}
# Each pair is (old owed service lost, old non-service points newly allowed).
edits = {('both','either'):(0,2), ('either','both'):(2,0), ('left','right'):(1,1), ('same','opposite'):(2,2)}
def evidence(name, value):
    return dict(subject='case', at=3, recorded=4, source='desk.'+name, by='steward', value=value)

with TemporaryDirectory() as tmp:
    root = Path(tmp)
    def save(name, content):
        p = root / name
        p.write_text(content if isinstance(content, str) else json.dumps(content))
        return p
    paths = {name:save(name+'.phase', rules+'guarantee serve when '+expr+'\n') for name,(expr,_) in editions.items()}
    outcomes = {name:[] for name in editions}
    for left, right in settings:
        rows = [evidence('left', left), evidence('right', right)]
        case = save('case.json', dict(subject='case', at=3, asOf=5, records=rows))
        for name, (_, want) in editions.items():
            actual = run('decide', paths[name], case)['serve']['status']
            assert actual == ('release' if want[len(outcomes[name])] else 'withhold'), (name,left,right,actual)
            outcomes[name].append(actual == 'release')
    for (a,b), want in edits.items():
        lost = sum(x and not y for x,y in zip(outcomes[a],outcomes[b]))
        gained = sum(y and not x for x,y in zip(outcomes[a],outcomes[b]))
        assert (lost,gained) == want
        comparison = run('compare', paths[a], paths[b])
        change = next(c for c in comparison['changes'] if c['id'] == 'serve')
        witness = change['witness']
        compatible = [i for i,(l,r) in enumerate(settings) if ('left' not in witness or witness['left'] == l) and ('right' not in witness or witness['right'] == r)]
        assert compatible and any(outcomes[a][i]==change['before'] and outcomes[b][i]==change['after'] and change['before']!=change['after'] for i in compatible), change

    # The same-looking label varies, but is independent of either substantive bit.
    histories = [dict(id=f'{int(a)}{int(b)}{int(c)}',facts=dict(left=a,right=b,label=c)) for a,b in settings for c in (False,True)]
    model = save('worlds.json', {'histories':histories})
    def inquire(observed, offered, budget):
        observer = save('reader.phase', '\n'.join(['question serve','observe '+observed]+[f'offer {f} cost {c}' for f,c in offered]+[f'budget {budget}']))
        return run('analyze', paths['both'],observer,model)['cells']
    for budget in (0,1,2,3,4,5):
        cell, = inquire('none',[('label',1),('left',2),('right',3)],budget)
        assert cell['status'] == ('inquiry_available' if budget>=5 else 'over_budget'), cell
        assert cell['worstCaseCost']==5 and cell['firstObservation']['fact'] in ('left','right'), cell
    for offers in ([('label',1)], [('label',1),('left',2)]):
        cell, = inquire('none',offers,9)
        assert cell['status']=='indistinguishable' and 'firstObservation' not in cell, cell
        h1,h2 = [next(h['facts'] for h in histories if h['id']==w['history']) for w in cell['witness']]
        assert all(h1[f]==h2[f] for f,_ in offers)
        assert (h1['left'] and h1['right']) != (h2['left'] and h2['right'])
    cells = inquire('left',[('label',1),('right',3)],3)
    for cell in cells:
        if cell['observations']['left']:
            assert (cell['status'],cell['worstCaseCost'],cell['firstObservation']['fact'])==('inquiry_available',3,'right')
        else:
            assert (cell['status'],cell['worstCaseCost'],cell['answer'])==('determined',0,False)
    print(json.dumps(dict(complete_actions=24, two_direction_edit_controls=4, priced_or_unreachable_cells=10,
        comparison_scope="directional counts independently composed from decide on four input settings")), flush=True)
