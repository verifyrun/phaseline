import json,sys,time
from pathlib import Path
from attempts import execute,example
def main(work,node):
    work=work.resolve();dest=work/'maintainer';logs=json.loads((dest/'attempts.json').read_text())
    assert len(logs)==12
    packets=json.loads((work/'click/packets.json').read_text())
    for a in logs:
        arm,ed,i=a['arm'],a['ed'],a['attempt'];file=dest/f'{arm}-{ed}-{i}.js'
        start=time.perf_counter();a['dev']=execute(node,work,arm,file,example(ed),'named')
        a['rows']=execute(node,work,arm,file,[p for p in packets if p['target']['release']==ed],'named')
        a['executionSeconds']=time.perf_counter()-start
    (dest/'named.json').write_text(json.dumps(logs))
if __name__=='__main__':main(Path(sys.argv[1]),sys.argv[2])
