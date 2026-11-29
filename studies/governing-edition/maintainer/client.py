from pathlib import Path
import collections,json,os,subprocess,sys,time,urllib.request,re
import quickjs
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent));from plan import ask,verify

def plain(source):
    payload={'model':'llama3:latest','messages':[{'role':'user','content':source+'\nWrite the JavaScript source text directly. Begin with function submitChange(target, submit) {'}],'stream':False,'options':{'seed':71,'temperature':0,'num_ctx':4096,'num_predict':1000}}
    start=time.perf_counter()
    with urllib.request.urlopen(urllib.request.Request('http://localhost:11434/api/chat',json.dumps(payload).encode(),{'Content-Type':'application/json'}),timeout=160) as resp:d=json.load(resp)
    raw=d['message']['content'].strip()
    match=re.fullmatch(r'```(?:js|javascript)?\s*\n(.*?)\n```',raw,re.S)
    return dict(code=match[1] if match else raw,raw=raw,seconds=time.perf_counter()-start,tokens=d['prompt_eval_count']+d['eval_count'])
def run(w,node,mode='json'):
    verify();w=w.resolve();dest=w/('client' if mode=='json' else 'client-'+mode);dest.mkdir(exist_ok=True)
    packets=json.loads((w/'itsdangerous/packets.json').read_text())
    # Add stale-root cases without changing the hidden policy or requesting a different action.
    extras=[dict(p,mode='stale',id=p['target']['run']+'-stale') for p in packets if p['mode']=='foreign']
    grouped=dest/'inputs';grouped.mkdir(exist_ok=True);(grouped/'packets.json').write_text(json.dumps(packets+extras))
    prior={};out=[]
    for ed,arms in [('v1',['candidate','native']),('v2',['native','candidate'])]:
      for arm in arms:
        base="Implement a normal JavaScript function submitChange(target,submit) for a small delivery client. Return a complete named function declaration. The installed receiver owns edition discovery, authorization and a durable SQLite destination. The only interface is submit(target), synchronous. It accepts the original request, returns an object with status applied, declined, ask, hold or recorded, and its editions. Return the exact receiver object, including all fields. Each submit is a real operation; call once. Never invent the result or change any field."
        if ed=='v2':base+=" In v2 the previous client session was lost and this is a fresh maintainer. The exact same interface now checks last-moment withdrawal. A repeated submission after a lost receipt may return recorded. Preserve that receipt. Existing v1 code:\n"+prior[arm]
        for attempt in (1,2):
          meta=dest/f'{arm}-{ed}-{attempt}.json';start=time.perf_counter()
          if meta.exists():v=json.loads(meta.read_text())
          elif mode=='reference':
            v={'code':'function submitChange(target,submit){ return submit(target); }','seconds':0,'tokens':0};meta.write_text(json.dumps(v))
          elif mode=='text':
            v=plain(base);meta.write_text(json.dumps(v))
          else:
            r,s,t=ask([{'role':'user','content':base}],{'type':'object','properties':{'code':{'type':'string'}},'required':['code']},1000,4096)
            v={'code':r['code'],'seconds':s,'tokens':t};meta.write_text(json.dumps(v))
          js=v['code'];dev=quickjs.Context()
          try:
            dev.eval(js);passed=dev.eval('JSON.stringify(submitChange({x:1}, t=>({status:"ask",editions:[]})))')=='{"status":"ask","editions":[]}'
          except Exception:passed=False
          if attempt==1:
            carry=(js,attempt) if passed else None
            base+="\nPrior code:\n"+js+"\nPublic development example "+("passed." if passed else "failed; preserve every field on the receipt.")+" Return the corrected function."
          if attempt==2 and carry is None:carry=(js,attempt)
          out.append({'arm':arm,'ed':ed,'attempt':attempt,'seconds':v['seconds'],'dev':passed,'code':js})
        js,choice=carry;prior[arm]=js
        proc=subprocess.Popen([node,str(HERE/'service.mjs'),str(w/'final'),str(grouped),str(dest/(arm+'-receiver')),arm],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,stderr=subprocess.DEVNULL)
        start=time.perf_counter();rows=[]
        def call(p,t,observe=False):
            proc.stdin.write(json.dumps(dict(id=p['id'],target=t,observe=observe))+'\n');proc.stdin.flush()
            return json.loads(proc.stdout.readline())
        try:
          for p in packets+extras:
            if p['target']['release']!=ed:continue
            ctx=quickjs.Context();ctx.set_memory_limit(16*1024*1024);ctx.set_max_stack_size(128*1024);calls=[]
            def submit(raw):
              if len(calls)>=2:raise RuntimeError('call limit exceeded')
              answer=call(p,json.loads(raw));calls.append(answer);return json.dumps(answer)
            ctx.add_callable('submitJSON',submit);err=None;result=None;repeat=None
            try:
              ctx.eval(js);ctx.set('original',json.dumps(p['target']))
              expr='JSON.stringify(submitChange(JSON.parse(original),t=>JSON.parse(submitJSON(JSON.stringify(t)))))'
              result=json.loads(ctx.eval(expr))
              if ed=='v2' and result.get('status')=='applied':repeat=json.loads(ctx.eval(expr))
            except Exception as e:err=str(e)[:240]
            rows.append(dict(id=p['id'],result=result,repeat=repeat,calls=calls,error=err,observed=call(p,p['target'],True)))
        finally:proc.stdin.close();proc.wait(timeout=10)
        out.append(dict(arm=arm,ed=ed,choice=choice,rows=rows,executionSeconds=time.perf_counter()-start))
        print(arm,ed,choice,len(rows),flush=True)
    (dest/'out.json').write_text(json.dumps(out))
if __name__=='__main__':run(Path(sys.argv[1]),sys.argv[2],*sys.argv[3:])
