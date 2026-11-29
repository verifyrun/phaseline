"""Native migration. Preserve the kind of location in the dispatch identifier."""
import functools,json,sys
from pathlib import Path
from grammar import grammar,native_meanings

def interpreter(repo,ed,floors):
    @functools.lru_cache()
    def engine(scope,names):
        _,inst,slots,_=grammar(repo,ed,names,scope)
        return inst,slots
    def identify(text,areas):
        choices=set()
        scopes=[('area',areas)]
        if ed=='v2':scopes.append(('floor',floors))
        for scope,names in scopes:
            inst,slots=engine(scope,tuple(names))
            for effect in native_meanings(text,inst,slots,scope):
                op,domain,loc=effect.split('.')
                choices.add('.'.join((op,domain,scope,loc)))
        return list(choices) if len(choices)==1 else []
    return identify

if __name__=='__main__':
    root,repo,ed=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
    identify=interpreter(repo,ed,json.loads((root/'floor-names.json').read_text()))
    assert identify('turn on the kitchen lights',['Kitchen'])==['on.light.area.kitchen']
    if ed=='v2':
        assert identify('turn off the lights upstairs',['Kitchen'])==['off.light.floor.upstairs']
        assert identify('turn on the upstairs lights',['Upstairs'])==[]
    rows={c['id']:identify(c['text'],c['areas']) for c in json.loads((root/'floor-visible.json').read_text()) if c['ed']==ed}
    with (root/('floor-'+ed+'-native.json')).open('x') as f:json.dump(rows,f)
