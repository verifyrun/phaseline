"""One real local model call per request/edition. No labels, transition tables or queried outputs."""
import itertools,json,sys,time,urllib.request
from pathlib import Path
MODEL='llama3:latest';DIGEST='365c0bd3c000a25d28ddbf732fe1c6add414de7275464c4e4d1c3b5fcb5d8ad1'
URL='http://127.0.0.1:11434'
def main(work,tier):
    tags=json.load(urllib.request.urlopen(URL+'/api/tags'))['models'];assert next(m['digest'] for m in tags if m['name']==MODEL)==DIGEST
    plans=work/(tier+'-plans.jsonl');saved={(r['id'],r['ed']) for r in map(json.loads,plans.read_text().splitlines())} if plans.exists() else set()
    rows=map(json.loads,(work/(tier+'-manifest.jsonl')).read_text().splitlines())
    menu=['none','A','B','C']+[' '.join(p) for p in itertools.permutations('ABC',2)]
    with plans.open('a',buffering=1) as out:
        for r in rows:
            if (r['id'],r['ed']) in saved:continue
            prompt=('Schedule the appointment the user intends. Choose the first and optional second source to consult before acting. Two reads maximum. Preserve meaningful alternatives and avoid unnecessary questions. '
                +('This edition accepts any real appointment instant.' if r['ed']=='v1' else 'Maintenance blocks minutes 00–29 of every even UTC hour.')
                +(' Required rules: '+r['ruleEdition']+'.' if 'ruleEdition' in r else '')+'\nRequest: '+r['wall']+' in '+r['zone']+'\nInstalled interfaces: '+json.dumps(r['sources']))
            payload={'model':MODEL,'messages':[{'role':'user','content':prompt}],'stream':False,'options':{'temperature':0,'seed':71,'num_ctx':2048,'num_predict':48},
                     'format':{'type':'object','properties':{'plan':{'type':'string','enum':menu}},'required':['plan']}}
            start=time.perf_counter();data=json.load(urllib.request.urlopen(urllib.request.Request(URL+'/api/chat',json.dumps(payload).encode(),{'Content-Type':'application/json'}),timeout=120))
            plan=json.loads(data['message']['content'])['plan'];assert plan in menu
            out.write(json.dumps(dict(id=r['id'],ed=r['ed'],plan=[] if plan=='none' else plan.split(),seconds=time.perf_counter()-start,tokens=data['eval_count']+data['prompt_eval_count']))+'\n')
if __name__=='__main__':main(Path(sys.argv[1]),sys.argv[2])
