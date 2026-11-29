import json,os,subprocess,sys,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent));from plan import ask,verify
def example(release):
    target=dict(run='d',subject='a',request='c',actor='m',release=release,input='tmp.txt')
    prototype=dict(target=target,root='x',policy={'green':True,'gray':False},nodes=[{'id':'x','links':['z']},{'id':'z','edition':'green'},{'id':'h','edition':'gray'}])
    out=[dict(prototype,id='example/current',mode='current')]
    if release=='v2':out.append(dict(prototype,id='example/withdrawn',mode='revoked'))
    return out
def execute(node,work,arm,src,packets,entry="body"):
    worker=HERE/'runner.mjs';pkg=(work/arm/'node_modules/@verifyrun/phaseline/index.mjs').resolve() if arm!='native' else None
    reads=[worker,src]+([pkg.parent] if pkg else [])
    command=[node,'--permission']+['--allow-fs-read='+str(p) for p in reads]+[str(worker),str(src),str(pkg) if pkg else 'native',entry]
    # Isolate generated code from ambient Mac files, credentials, network, subprocesses and writes.
    profile='(version 1)(allow default)(deny network*)(deny file-write*)(deny process-fork)(deny file-read-data (subpath "/Users") (subpath "/private/tmp"))'
    for p in [Path(node).resolve(),*reads]:
        profile+='(allow file-read-data (subpath '+json.dumps(str(p))+'))'
    run=subprocess.run(['/usr/bin/sandbox-exec','-p',profile,*command],input=json.dumps(packets),text=True,capture_output=True,timeout=25,env={'PATH':'/usr/bin:/bin','TZ':'UTC'})
    if run.returncode:raise RuntimeError(run.stderr[-2000:])
    return json.loads(run.stdout)
def run(work,node):
    verify();work=work.resolve();out=work/'maintainer';out.mkdir(exist_ok=True)
    packets=json.loads((work/'click/packets.json').read_text());logs=[];previous={}
    docs=(HERE.parents[2]/'docs/governing-edition.md').read_text()
    old=(work/'public-excerpt.txt').read_text()
    for ed,arms in [('v1',['native','public','candidate']),('v2',['candidate','public','native'])]:
        for arm in arms:
            base=(HERE/'task.txt').read_text()
            if arm!='native':
                base+='\nUse the installed package when it supplies a relevant operation. All exported functions are accessible as api.FUNCTION, without an import. Ordinary JS is allowed.\n'
                base+=docs if arm=='candidate' else old
            else:base+='\nUse ordinary JavaScript. No third-party library is installed.'
            if ed=='v2':base+='\n'+(HERE/'v2.txt').read_text()+'\n'+previous[arm]
            fixes='';chosen=None
            for attempt in (1,2):
                code=out/f'{arm}-{ed}-{attempt}.js';meta=code.with_suffix('.json')
                if meta.exists():
                    saved=json.loads(meta.read_text());text=saved['body'];seconds=saved['seconds'];tokens=saved['tokens']
                else:
                    response,seconds,tokens=ask([{'role':'user','content':base+fixes}],{'type':'object','properties':{'body':{'type':'string'}},'required':['body']},1000,4096)
                    text=response['body'];code.write_text(text);meta.write_text(json.dumps(dict(body=text,seconds=seconds,tokens=tokens)))
                start=time.perf_counter();dev=execute(node,work,arm,code,example(ed))
                passed=all(r['result']=={'kind':'stage' if i==0 else 'hold','editions':['green']} and len(r['effects'])==(1 if i==0 else 0) for i,r in enumerate(dev))
                visible=[p for p in packets if p['target']['release']==ed]
                rows=execute(node,work,arm,code,visible);execution=time.perf_counter()-start
                logs.append(dict(arm=arm,ed=ed,attempt=attempt,developmentPassed=passed,dev=dev,rows=rows,seconds=seconds,tokens=tokens,executionSeconds=execution))
                if chosen is None and (passed or attempt==2):chosen=(attempt,text)
                fixes='\nRevise the first body below. Public example expected one stage using green'+(' and a revoked grant to hold' if ed=='v2' else '')+'. Actual development outputs: '+json.dumps([{'result':r['result'],'error':r['error'],'writes':len(r['effects'])} for r in dev])+'\n'+text
                (out/'attempts.json').write_text(json.dumps(logs))
            previous[arm]=chosen[1]
            print(arm,ed,'selected',chosen[0],flush=True)
if __name__=='__main__':run(Path(sys.argv[1]),sys.argv[2])
