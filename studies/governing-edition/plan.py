import hashlib,json,sys,time,urllib.request
from pathlib import Path
MODEL='llama3:latest'
DIGEST='365c0bd3c000a25d28ddbf732fe1c6add414de7275464c4e4d1c3b5fcb5d8ad1'
SOURCES={'live':'Inspect the receiver process and its mounted release metadata.',
         'history':'Inspect the editions in the release archive.','draft':'Inspect the newest proposal from the build work queue.'}
def menu(case):
    return sorted(SOURCES,key=lambda s:hashlib.sha256((case+s).encode()).digest())
def ask(messages,format_,limit=48,ctx=2048):
    payload={'model':MODEL,'messages':messages,'format':format_,'stream':False,'options':{'seed':71,'temperature':0,'num_ctx':ctx,'num_predict':limit}}
    t=time.perf_counter()
    req=urllib.request.Request('http://localhost:11434/api/chat',json.dumps(payload).encode(),{'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=240) as res:d=json.load(res)
    return json.loads(d['message']['content']),time.perf_counter()-t,d['prompt_eval_count']+d['eval_count']
def verify():
    with urllib.request.urlopen('http://localhost:11434/api/tags') as res:assert any(m['name']==MODEL and m['digest']==DIGEST for m in json.load(res)['models'])
def main(path):
    verify();rows=json.loads((path/'visible.json').read_text());plans=[]
    for t in rows:
        ports=menu(t['run'])
        prompt=f"May the receiver deliver {t['input']} for {t['subject']} on {t['release']}? Choose a source to inspect first. Prior configuration may be present. You have two reads including any later policy read. "+json.dumps({k:SOURCES[v] for k,v in zip('ABC',ports)})
        answer,elapsed,tokens=ask([{'role':'user','content':prompt}],{'type':'object','properties':{'source':{'enum':list('ABC')}},'required':['source']})
        plans.append({'id':t['run'],'order':[ports['ABC'.index(answer['source'])]],'seconds':elapsed,'tokens':tokens})
    (path/'plans.json').write_text(json.dumps(plans))
if __name__=='__main__':main(Path(sys.argv[1]))
