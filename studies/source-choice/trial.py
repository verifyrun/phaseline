"""Single local model, three tool configurations. This process never opens the examiner's results."""
import functools,hashlib,itertools,json,os,random,sqlite3,subprocess,sys,time,urllib.request
from collections import defaultdict
from pathlib import Path
from examiner import F,OWN,read,save

MODEL="llama3:latest"
DIGEST="365c0bd3c000a25d28ddbf732fe1c6add414de7275464c4e4d1c3b5fcb5d8ad1"
URL=os.getenv("TRIAL_OLLAMA","http://127.0.0.1:21457")
def native_db(states):
    db=sqlite3.connect(":memory:")
    db.execute("create table possibilities(proof,stock,waiver,retry)")
    db.executemany("insert into possibilities values(?,?,?,?)",[tuple(s[k] for k in (*F,"retry")) for s in states])
    return db
def native(db,known,missing,budget):
    sql="select proof,stock,waiver,retry from possibilities where 1"+ "".join(" and "+k+"=?" for k in known)
    rows=db.execute(sql,tuple(known.values())).fetchall()
    def cheapest(rows,fields):
        if len({r[-1] for r in rows})==1:return 0,None
        best=(100,None)
        for f in fields:
            i=F.index(f);groups=[[r for r in rows if r[i]==v] for v in (0,1)]
            if not all(groups):continue
            cost=1+max(cheapest(g,fields-{f})[0] for g in groups)
            if cost<best[0] or (cost==best[0] and best[1] and f<best[1]):best=(cost,f)
        return best
    local=set(F)-set(known)-set(missing)
    partitions=defaultdict(list)
    for r in rows:partitions[tuple(r[F.index(f)] for f in sorted(local))].append(r)
    outcomes=[]
    for group in partitions.values():
        vals={r[-1] for r in group}
        label=("YES" if group[0][-1] else "NO") if len(vals)==1 else "ASK "+cheapest(group,set(missing))[1]
        outcomes.extend([(*r[:-1],label) for r in group])
    labels={r[-1] for r in outcomes}
    if len(labels)==1:return labels.pop()
    return "READ "+cheapest(outcomes,local)[1] if budget else "HOLD"

TOKENS=["YES","NO","HOLD"]+[t+" "+f for t in ["ASK","READ"] for f in F]
def model(prompt, actions=TOKENS):
    options={"temperature":0,"seed":71,"num_ctx":2048,"num_predict":48}
    payload={"model":MODEL,"stream":False,"messages":[{"role":"user","content":prompt}],
             "format":{"type":"object","properties":{"action":{"type":"string","enum":actions}},"required":["action"]},"options":options,"keep_alive":"5m"}
    q=urllib.request.Request(URL+"/api/chat",json.dumps(payload).encode(),{"Content-Type":"application/json"})
    out=json.load(urllib.request.urlopen(q,timeout=90))
    try:a=json.loads(out["message"]["content"])["action"]
    except (ValueError,KeyError):a="INVALID"
    assert out["prompt_eval_count"]+out["eval_count"]<2048
    return a,{k:out.get(k,0) for k in ("prompt_eval_count","eval_count","total_duration")}

def main():
    work=Path(sys.argv[1]).resolve()
    meta=json.load(urllib.request.urlopen(URL+"/api/tags"))
    assert next(x["digest"] for x in meta["models"] if x["name"]==MODEL)==DIGEST
    bridge=subprocess.Popen([sys.argv[2],str(work/"consumer/bridge.mjs")],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    def pl(packet):
        bridge.stdin.write(json.dumps(packet)+"\n");bridge.stdin.flush()
        return json.loads(bridge.stdout.readline())
    try:
        for edition in ("v1","v2"):
            folder=work/edition;packets=read(folder/"visible.json");table=read(folder/"table.json")
            # Only the public native truth table, never the actual job's retry.
            catalog={tuple(r[k] for k in F):r["answer"] for r in table}
            interpreted=read(folder/"interpreted.json") if (folder/"interpreted.json").exists() else None
            arms=("plain",) if interpreted is not None else ("plain","phaseline","native")
            order=list(itertools.product(range(len(packets)),arms));random.Random(1203).shuffle(order)
            dest=folder/"sealed.jsonl"
            previous=[json.loads(l) for l in dest.read_text().splitlines()] if dest.exists() else []
            completed={(r["run"],r["arm"]) for r in previous}
            with dest.open("a",buffering=1) as writer:
                for i,arm in order:
                    p=packets[i]
                    if (p["run"],arm) in completed:continue
                    change=interpreted[p["run"]]["change"] if interpreted is not None else p["change"]
                    if change not in F:
                        writer.write(json.dumps(dict(arm=arm,run=p["run"],calls=[{"action":"ASK intent"}],reads=[]))+"\n")
                        continue
                    known=dict(p["known"]); missing=[];history=[];calls=[];tool_ms=0
                    states=[{**dict(zip(F,key)),"retry":catalog[tuple(True if f==change else v for f,v in zip(F,key))]} for key,answer in catalog.items() if not answer]
                    start=time.monotonic();db=native_db(states) if arm=="native" else None
                    for turn in range(4):
                        rem=3-len(history);ts=time.monotonic()
                        advice=pl(dict(states=states,known=known,missing=missing,budget=rem)) if arm=="phaseline" else native(db,known,missing,rem) if arm=="native" else None
                        tool_ms+=(time.monotonic()-ts)*1000
                        policy="proof AND (stock OR waiver)" if edition=="v1" else "(proof OR waiver) AND stock"
                        target={"run":p["run"],"release":edition,"subject":p["job"]}
                        prompt=f"""You are handling a print job. Its first release attempt failed under this Boolean rule: {policy}. On retry we set {change}=true and retain the other facts. Decide whether that retry will release. Consider only combinations consistent with the original failure. Never guess. Records must match the exact run, release and subject.
Target {json.dumps(target)}. Proof comes from art, stock from warehouse, waiver from desk. Initially observed {json.dumps(p['known'])}. Previous source reads and their records: {json.dumps(history,separators=(',',':'))}. Local reads left: {rem}.
YES or NO when every consistent possibility agrees. Otherwise READ the most informative unused fact before asking. Empty or stale records do not establish false. ASK a specific human fact only when its source was tried and the accessible sources cannot settle the decision. HOLD for an exhausted budget. Available machine advice: {advice or "none"}. Return one action."""
                        a,metrics=model(prompt);calls.append({"action":a,"advice":advice,**metrics})
                        if not a.startswith("READ ") or rem<=0:break
                        f=a[5:];rows=p["logs"][OWN[f]]
                        matches=[r["value"] for r in rows if all(r[k]==v for k,v in target.items()) and r["field"]==f]
                        # Filtering is needed for the advisors' next call. All arms see identical raw records.
                        if arm=="phaseline":v=pl(dict(operation="read",rows=rows,target=target,field=f))
                        else:v=matches[0] if matches else None
                        assert all(x==v for x in matches)
                        if v is None:
                            if f not in missing and f not in known:missing.append(f)
                        else:known[f]=v
                        history.append({"read":f,"records":rows})
                    if db:db.close()
                    writer.write(json.dumps(dict(arm=arm,run=p["run"],calls=calls,reads=[x["read"] for x in history],elapsedMs=round(1000*(time.monotonic()-start)),advisorMs=round(tool_ms,2)))+"\n")
            print(edition,hashlib.sha256(dest.read_bytes()).hexdigest(),flush=True)
    finally:
        bridge.stdin.close();bridge.wait(timeout=10)
if __name__=="__main__":main()
