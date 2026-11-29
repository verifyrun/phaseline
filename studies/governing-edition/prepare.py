"""Materialize only upstream ignore data. The receiver's answer key never enters the planner."""
import gzip,hashlib,io,json,os,re,subprocess,sys,tarfile,time
from pathlib import Path
from tempfile import TemporaryDirectory

PINS={'markupsafe':['fbba4acd0312826cec9cfe18371c7df07962cb65','28ace20b140d15c083e1cbc163ee6b7778ba098c'],'itsdangerous':['49d263f60b6f78df8924be51262eeb5216ab1468','096c8d42545d3b68ea21a4f890fb2b2d8979c0bd'],'click':['934813e4d421071a1b3db3973c02fe2721359a6e','fd183b2ced1cb5857784fe7fb22f4982f671f098'],'git':['71ca53e8125e36efbda17293c50027d31681a41f','fbe8d3079d4a96aeb4e4529cc93cc0043b759a05'],
      'ripgrep':['af6b6c543b224d348a8876f0c06245d9ea7929c5','4649aa9700619f94cf9c66876e9549d83420e16c']}
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def put(p,x):p.write_text(json.dumps(x,sort_keys=True))
def git(root,*args,data=None):
    env={**os.environ,'GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':os.devnull,'GIT_OPTIONAL_LOCKS':'0'}
    return subprocess.run(['git','-c','core.excludesFile='+os.devnull,*args],cwd=root,env=env,input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True).stdout
def trees(work,tier):
    result={}
    for pin in PINS[tier]:
        out={}
        with tarfile.open(work/'upstream'/(pin+'.tgz')) as tf:
            for item in tf:
                p=Path(*Path(item.name).parts[1:])
                if not item.isfile() or p.name!='.gitignore' or '..' in p.parts or '.git' in p.parts:continue
                out[str(p)]=tf.extractfile(item).read().decode()
        assert out;result[pin]=out
    return result
def paths(policy):
    out={}
    for pin,files in policy.items():
        for name,rules in files.items():
            for rule in rules.splitlines():
                x=rule.strip().removeprefix('!').strip('/')
                if not x or x.startswith(('#','.git')):continue
                x=x.replace('*','sample')
                if not re.fullmatch(r'[a-zA-Z0-9_./-]+',x) or '..' in x.split('/') or '.git' in x.split('/'):continue
                target=str(Path(name).parent/x)
                out.setdefault(target,set()).add(pin)
    order=sorted(out,key=lambda t:(len(out[t]),sha('authority-study/'+t)))
    nested=next((p for p in order if '/' in p),None)
    picked=list(dict.fromkeys(([nested] if nested else [])+order))[:6]
    if not picked:picked=['target']
    return list(dict.fromkeys(x for p in picked for x in (p,p+'.public-copy')))
def write_policies(root,files):
    root.mkdir(exist_ok=True,parents=True);git(root,'init','-q')
    for rel,body in files.items():
        f=root/rel;f.parent.mkdir(parents=True,exist_ok=True);f.write_text(body)
def staged(files,path,content):
    with TemporaryDirectory() as tmp:
        root=Path(tmp);write_policies(root,files)
        f=root/path;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(content)
        git(root,'add','-A')
        if not git(root,'ls-files','--stage','--',path):return None
        return hashlib.sha256(git(root,'show',':'+path)).hexdigest()
def prepare(work,tier,policies=None):
    started=time.perf_counter()
    policies=policies or trees(work,tier);pins=PINS[tier]
    dest=work/tier;dest.mkdir()
    for p,files in policies.items():write_policies(dest/p,files)
    control=dest/'control';control.mkdir();git(control,'init','-q','--bare')
    def object_(pin):return git(control,'hash-object','-w','--stdin',data=pin.encode()).decode().strip()
    def tree(items):
        return git(control,'mktree',data=''.join(f'{mode} {kind} {oid}\t{label}\n' for label,mode,kind,oid in sorted(items)).encode()).decode().strip()
    leaves={p:object_(p) for p in pins}
    jobs=[];key={};allpaths=paths(policies)
    for idx,path in enumerate(allpaths):
        channel='c'+sha(tier+str(idx))[:10]
        for v in (1,2):
            release='v'+str(v);case=sha(channel+release)[:16]
            # Balanced control states and rollbacks, assigned independently of file behavior.
            typ=(idx+3*(v-1))%6
            selected=([pins[0]],[pins[1]],[],pins,[pins[v-1]],[pins[2-v]])[typ]
            for role,choices in [('live',selected),('draft',[pins[1]]),('history',[pins[0]])]:
                entries=[('r'+sha(case+role+p)[:10],'100644','blob',leaves[p]) for p in choices]
                mid=tree(entries);head=tree([('s'+sha(role+case)[:12],'040000','tree',mid)])
                git(control,'update-ref','refs/'+role+'/'+channel+'/'+release,head)
            target={'run':case,'subject':channel,'actor':'release-owner','release':release,'request':case,'input':path}
            content=(case+' '+path+'\n').encode();jobs.append(target)
            unique=len(selected)==1
            digest=staged(policies[selected[0]],path,content) if unique else None
            key[case]={'kind':'yes' if digest else 'no' if unique else 'ask','editions':sorted(selected),
                       'reason':None if unique else 'conflicting_authority' if selected else 'missing_authority','delivered':digest}
    put(dest/'visible.json',jobs);put(dest/'key.json',key);put(dest/'policy.json',policies)
    digest=hashlib.sha256((dest/'key.json').read_bytes()).hexdigest()
    print(json.dumps({'tier':tier,'jobs':len(jobs),'keySHA256':digest,'setupSeconds':time.perf_counter()-started,'files':[len(x) for x in policies.values()]}))
if __name__=='__main__':prepare(Path(sys.argv[1]),sys.argv[2])
