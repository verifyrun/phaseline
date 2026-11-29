"""Record direct tool policies without a generative override. No access to native delivery outcomes."""
import json,subprocess,sys
from examiner import F,OWN,read,save
from trial import native_db,native
from pathlib import Path
work=Path(sys.argv[1]).resolve()
bridge=subprocess.Popen([sys.argv[2],str(work/"consumer/bridge.mjs")],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def pl(packet):
    bridge.stdin.write(json.dumps(packet)+"\n");bridge.stdin.flush();return json.loads(bridge.stdout.readline())
try:
    for ed in ("v1","v2"):
        base=work/ed;table=read(base/"table.json");cal={tuple(r[f] for f in F):r["answer"] for r in table}
        results=[]
        parsed=read(base/"interpreted.json") if (base/"interpreted.json").exists() else None
        for p in read(base/"visible.json"):
            change=parsed[p["run"]]["change"] if parsed is not None else p["change"]
            target={"run":p["run"],"release":ed,"subject":p["job"]}
            states=[{**dict(zip(F,k)),"retry":cal[tuple(True if f==change else v for f,v in zip(F,k))]} for k,ok in cal.items() if not ok]
            for arm in ("phaseline-tool","native-tool"):
                known=dict(p["known"]);missing=[];calls=[];used=[]
                if change not in F:
                    results.append(dict(arm=arm,run=p["run"],calls=[{"action":"ASK intent"}],reads=[]))
                    continue
                if parsed is not None and arm=="phaseline-tool":
                    answer=pl(dict(operation="resolve",states=states,target=target,known=known,logs=p["logs"]))
                    calls=[{"action":"READ "+f} for f in answer["reads"]]+[{"action":answer["final"]}]
                    results.append(dict(arm=arm,run=p["run"],calls=calls,reads=answer["reads"]))
                    continue
                with native_db(states) as db:
                    for turn in range(4):
                        action=pl(dict(states=states,known=known,missing=missing,budget=3-turn)) if arm=="phaseline-tool" else native(db,known,missing,3-turn)
                        calls.append({"action":action})
                        if not action.startswith("READ "):break
                        f=action[5:];used.append(f);target={"run":p["run"],"release":ed,"subject":p["job"]};rows=p["logs"][OWN[f]]
                        if arm=="phaseline-tool":v=pl(dict(operation="read",rows=rows,target=target,field=f))
                        else:v=next((r["value"] for r in rows if all(r[k]==x for k,x in target.items())),None)
                        if v is None:missing.append(f)
                        else:known[f]=v
                results.append(dict(arm=arm,run=p["run"],calls=calls,reads=used))
        save(base/"direct.json",results)
finally:bridge.stdin.close();bridge.wait(timeout=10)
