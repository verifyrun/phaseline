"""Fresh transfer. A learned suggestion has no authority to dispatch a change."""
import hashlib,json,re,sys,tarfile
from collections import Counter,defaultdict
from pathlib import Path
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from hassil import Intents,recognize_all
import yaml
from cross_corpus import read,save
from grammar import git,PINS,INTENTS
LIGHT={'iot_hue_lighton':'on','iot_hue_lightoff':'off'}
def normalize(s):return " ".join(s.casefold().split())
def split(root,archive):
    assert hashlib.sha256(archive.read_bytes()).hexdigest()=='4cba5faa11c71437928e17cb1b9b3d8b8e727e7ea363a3a9a8045e19c0491577'
    with tarfile.open(archive,'r:gz') as tar:
        all_rows=[json.loads(line) for line in tar.extractfile('1.1/data/en-US.jsonl')]
    iot=[r for r in all_rows if r['scenario']=='iot']
    previous={normalize(r['utt']) for r in all_rows if r['partition'] in ('test','train')}
    train=[(r['utt'],r['intent']) for r in iot if r['partition']=='train']
    dev=[r for r in iot if r['partition']=='dev']
    accepted=[r for r in dev if normalize(r['utt']) not in previous]
    assert train and accepted
    save(root,'dev-train',train);save(root,'dev-texts',{r['id']:r['utt'] for r in accepted})
    save(root,'dev-key',{r['id']:LIGHT.get(r['intent']) for r in accepted})
    save(root,'dev-counts',{'all':len(dev),'excluded':len(dev)-len(accepted),'train':len(train)})
def advise(root):
    text=read(root,'dev-texts');train=read(root,'dev-train')
    classifier=make_pipeline(TfidfVectorizer(analyzer='char_wb',ngram_range=(3,5)),LogisticRegression(C=1,random_state=71,max_iter=1000))
    classifier.fit(*zip(*train))
    suggestions={}
    for i,prob in zip(text,classifier.predict_proba(text.values())):
        j=prob.argmax();label=classifier.classes_[j]
        suggestions[i]=LIGHT.get(label) if prob[j]>=0.8 else None
    save(root,'dev-suggestions',suggestions)
    known=defaultdict(set)
    for sentence,intent in train:known[sentence.lower()].add(LIGHT.get(intent))
    save(root,'dev-aliases',{s:next(iter(v)) for s,v in known.items() if len(v)==1 and None not in v})
def native(root,repo):
    rules={}
    for name in ('common','verbs','light'):
        rules.update(yaml.safe_load(git(repo,PINS['v2'],'rules/en/'+name+'.yaml'))['expansion_rules'])
    intents={}
    for name in INTENTS:
        d=yaml.safe_load(git(repo,PINS['v2'],'sentences/en/'+name+'/domain_only.yaml'))
        intents[name]={'data':[{'sentences':g['sentences']} for g in d['data'] if g['inferred_domain']=='light' and not g.get('speech_to_phrase')]}
    engine=Intents.from_dict(dict(language='en',intents=intents,expansion_rules=rules))
    aliases=read(root,'dev-aliases');suggestions=read(root,'dev-suggestions');decisions={}
    for i,s in read(root,'dev-texts').items():
        meanings={INTENTS[m.intent.name] for m in recognize_all(s,engine)}
        if s.lower() in aliases:meanings.add(aliases[s.lower()])
        route=next(iter(meanings)) if len(meanings)==1 else None
        decisions[i]=[route,suggestions[i] if route is None and not meanings else None]
    save(root,'dev-native',decisions)
def score(root):
    key=read(root,'dev-key');print('partition',read(root,'dev-counts'),'eligible',dict(Counter(key.values())))
    for name in ('native','phaseline'):
        rows=read(root,'dev-'+name);assert key.keys()==rows.keys()
        counts=Counter()
        for i,(route,hint) in rows.items():
            if route:counts['right route' if route==key[i] else 'wrong route']+=1
            elif hint:counts['right question' if hint==key[i] else 'wrong question']+=1
            elif key[i]:counts['unspecific hold']+=1
            else:counts['outside correct abstention']+=1
        print(name,dict(counts))
    print('disagreement',sum(read(root,'dev-native')[i]!=v for i,v in read(root,'dev-phaseline').items()))
if __name__=='__main__':
    action,root=sys.argv[1],Path(sys.argv[2])
    if action=='split':split(root,Path(sys.argv[3]))
    elif action=='advise':advise(root)
    elif action=='native':native(root,Path(sys.argv[3]))
    elif action=='score':score(root)
