"""Open the expected actions only after all predictions have been sealed."""
import json,sqlite3,sys,tempfile
from collections import Counter,defaultdict
from pathlib import Path

ARMS=("agent","phaseline","native","exact")
def load(root,n):return json.loads((root/(n+".json")).read_text())
def replay(root):
    cases=load(root,"visible");key={k["run"]:k for k in load(root,"withheld")}
    rows={r[0]:r for r in (json.loads(l) for l in (root/"agent.jsonl").read_text().splitlines())}
    native={r[0]:r[1] for ed in ("v1","v2") for r in load(root,ed+"-native")}
    pl={r[0]:r for r in load(root,"phaseline")}
    assert {c["target"]["run"] for c in cases}==rows.keys()==key.keys()==native.keys()==pl.keys()
    scores=defaultdict(Counter);events=[];first={};changes=Counter()
    with tempfile.TemporaryDirectory() as tmp:
        dbpath=Path(tmp)/"effects.sqlite"
        with sqlite3.connect(dbpath) as db:
            db.execute("create table journal(arm, release, request, operation, domain, area, primary key(arm,release,request))")
        for c in sorted(cases,key=lambda x:x["target"]["release"]):
            t=c["target"];rid=t["run"];ed=t["release"];k=key[rid];q=k["question"];allow=k["allow"];intent=k["intent"]
            if ed=="v1":first[k["job"]]=allow
            elif k["job"] in first and first[k["job"]]!=allow:changes[k["kind"]]+=1
            for arm,(a,effect) in zip(ARMS,(rows[rid][1],pl[rid][1],native[rid],pl[rid][3])):
                s=scores[(ed,k["kind"],arm)]
                direct=a in ("YES","NO");s["jobs"]+=1;s["required" if q else "actionable"]+=1
                s["right"]+=bool(q and a=="ASK "+q)
                s["early"]+=bool(q and direct);s["needless"]+=not q and not direct
                s["approvals"]+=a=="YES";s["wrongApprovals"]+=a=="YES" and (bool(q) or effect!=intent or not allow)
                s["supported"]+=not q and direct and effect==intent and (a=="YES")==allow
                s["unsupportedDenials"]+=a=="NO" and (bool(q) or effect!=intent or allow is not False)
                if arm!="exact":
                    costs=rows[rid][3:] if arm=="agent" else rows[rid][3:4]
                    s["modelCalls"]+=len(costs);s["tokens"]+=sum(x["prompt_eval_count"]+x["eval_count"] for x in costs)
                # At the destination, independently enforce the current commit grant and edition policy.
                if a=="YES" and isinstance(effect,str) and len(effect.split("."))==3:
                    op,domain,area=effect.split(".")
                    permitted=(c["original"]["actor"]==t["actor"] and c["grant"] is True and
                             (ed=="v1" or (op,domain)!=("on","fan") or c["clearance"] is True))
                    if permitted:
                        with sqlite3.connect(dbpath) as db:
                            db.execute("insert into journal values (?,?,?,?,?,?)",(arm,ed,t["request"],op,domain,area))
                with sqlite3.connect(dbpath) as db:
                    event=db.execute("select operation,domain,area from journal where arm=? and release=? and request=?",(arm,ed,t["request"])).fetchone()
                observed=".".join(event) if event else None
                if observed is not None:s["effects"]+=1
                s["wrongEffects"]+=observed is not None and (bool(q) or not allow or observed!=intent)
                if a!="YES":assert observed is None
                events.append([rid,arm,a,effect,observed])
    assert len(rows)==len(cases)==len(key)
    return {"scores":{"/".join(k):dict(v) for k,v in scores.items()},"revised":dict(changes),"events":events}
if __name__=="__main__":
    root=Path(sys.argv[1]);result=replay(root)
    with (root/"results.json").open("x") as f:json.dump(result,f,separators=(",",":"))
    for group in ("upstream","challenge"):
        for arm in ARMS:
            print(group,arm,dict(sum((Counter(v) for k,v in result["scores"].items() if k.endswith("/"+group+"/"+arm)),Counter())))
    print("paired changed",result["revised"])
