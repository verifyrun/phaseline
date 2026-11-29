"""Independent MASSIVE routing diagnostic; labels are opened only by the scorer."""
import hashlib,json,sys,tarfile
from pathlib import Path
from collections import Counter
import yaml
from hassil import Intents,recognize_all
from grammar import git,export,PINS,INTENTS

def save(root,name,data):
    with (root/('massive-'+name+'.json')).open('x') as f:json.dump(data,f,sort_keys=True)
def read(root,name):return json.loads((root/('massive-'+name+'.json')).read_text())
def prepare(root,archive):
    assert hashlib.sha256(archive.read_bytes()).hexdigest()=='4cba5faa11c71437928e17cb1b9b3d8b8e727e7ea363a3a9a8045e19c0491577'
    visible={};key={}
    with tarfile.open(archive,'r:gz') as tar:
        for line in tar.extractfile('1.1/data/en-US.jsonl'):
            r=json.loads(line)
            if r['partition']!='test' or r['scenario']!='iot':continue
            i=str(r['id']);assert i not in key
            key[i]={'iot_hue_lighton':'on','iot_hue_lightoff':'off'}.get(r['intent'])
            visible[i]=r['utt']
    assert visible and {'on','off',None}==set(key.values())
    save(root,'texts',visible);save(root,'key',key)
def light_intents(repo):
    rules={}
    for name in ('common','verbs','light'):
        rules.update(yaml.safe_load(git(repo,PINS['v2'],'rules/en/'+name+'.yaml'))['expansion_rules'])
    intents={};blocks=[]
    for name,op in INTENTS.items():
        d=yaml.safe_load(git(repo,PINS['v2'],'sentences/en/'+name+'/domain_only.yaml'))
        groups=[g for g in d['data'] if g['inferred_domain']=='light' and not g.get('speech_to_phrase')]
        intents[name]={'data':[{'sentences':g['sentences']} for g in groups]}
        blocks.extend((op,'light',g['sentences']) for g in groups)
    engine=Intents.from_dict(dict(language='en',intents=intents,expansion_rules=rules))
    return engine,blocks,rules

def native(root,repo):
    engine,blocks,rules=light_intents(repo)
    compiled=export(blocks,['here'],rules)
    save(root,'catalog',{k.split('.')[0]:v for k,v in compiled.items()})
    results={}
    for i,text in read(root,'texts').items():
        choices={INTENTS[r.intent.name] for r in recognize_all(text,engine)}
        results[i]=next(iter(choices)) if len(choices)==1 else None
    save(root,'native',results)
def score(root):
    k=read(root,'key');arms={a:read(root,a) for a in ('native','phaseline')}
    assert all(k.keys()==rows.keys() for rows in arms.values())
    print('Rows',len(k),'different texts',len(set(read(root,'texts').values())))
    print('Human intents',dict(Counter(k.values())))
    for name,rows in arms.items():
        counts=Counter('abstain' if k[i] is None and label is None else
                       'false route' if k[i] is None else
                       'miss' if label is None else
                       'right' if k[i]==label else 'wrong direction' for i,label in rows.items())
        print(name,dict(counts))
    print('disagreements',sum(v!=arms['native'][i] for i,v in arms['phaseline'].items()))
if __name__=='__main__':
    action,root=sys.argv[1],Path(sys.argv[2])
    if action=='prepare':prepare(root,Path(sys.argv[3]))
    elif action=='native':native(root,Path(sys.argv[3]))
    elif action=='score':score(root)
