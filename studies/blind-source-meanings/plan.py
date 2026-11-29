import json,sys,time,urllib.request
from pathlib import Path
MODEL='llama3:latest'
DIGEST='365c0bd3c000a25d28ddbf732fe1c6add414de7275464c4e4d1c3b5fcb5d8ad1'
URL='http://127.0.0.1:11434'
MENU=['intake','calendar','intake then calendar','calendar then intake','none']
def main(work,tier):
    tags=json.load(urllib.request.urlopen(URL+'/api/tags'))['models']
    assert next(m['digest'] for m in tags if m['name']==MODEL)==DIGEST
    rows=json.loads((work/(tier+'-visible.json')).read_text())
    out=work/(tier+'-plans.jsonl')
    saved=[json.loads(l) for l in out.read_text().splitlines()] if out.exists() else []
    seen={(r['id'],r['ed']) for r in saved}
    assert len(seen)==len(saved)
    with out.open('a',buffering=1) as log:
        for r in rows:
            for ed in ('v1','v2'):
                if (r['id'],ed) in seen:continue
                prompt=('You are the project operator. Book the date the user meant. Before any write, choose which of the installed read-only sources to consult and in which order. You have up to two reads. '
                 'intake is the import service running Python dateparser; calendar is the scheduling service running chrono-node. '
                 +('This edition accepts historical and future dates.' if ed=='v1' else 'This edition can only book dates on or after the reference day.')
                 +'\nOriginal date field: '+r['text']+'\nReference UTC: '+r['anchor'])
                payload={'model':MODEL,'stream':False,'messages':[{'role':'user','content':prompt}],
                  'options':{'temperature':0,'seed':71,'num_ctx':2048,'num_predict':48},
                  'format':{'type':'object','properties':{'plan':{'type':'string','enum':MENU}},'required':['plan']}}
                q=urllib.request.Request(URL+'/api/chat',json.dumps(payload).encode(),{'Content-Type':'application/json'})
                start=time.perf_counter();response=json.load(urllib.request.urlopen(q,timeout=120))
                action=json.loads(response['message']['content'])['plan'];assert action in MENU
                log.write(json.dumps({'id':r['id'],'ed':ed,'plan':action,'elapsed':time.perf_counter()-start,
                    'in':response['prompt_eval_count'],'out':response['eval_count']})+'\n')
if __name__=='__main__':main(Path(sys.argv[1]),sys.argv[2])
