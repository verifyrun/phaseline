"""Build edition vocabulary without reading any request or expected answer."""
import json,sys
from pathlib import Path
from grammar import grammar,export

if __name__=='__main__':
    root,repo,ed=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
    cases=json.loads((root/'floor-visible.json').read_text())
    areas=sorted({name for c in cases if c['ed']==ed for name in c['areas']})
    sources=[('area',areas)]
    if ed=='v2':sources.append(('floor',json.loads((root/'floor-names.json').read_text())))
    catalog={}
    for scope,names in sources:
        blocks,_,_,rules=grammar(repo,ed,names,scope)
        for effect,forms in export(blocks,names,rules,scope).items():
            op,domain,loc=effect.split('.')
            catalog['.'.join((op,domain,scope,loc))]=forms
    with (root/('floor-'+ed+'-catalog.json')).open('x') as f:json.dump(catalog,f)
