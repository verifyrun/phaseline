"""Run all arms without opening the examiner key."""
import itertools,json,subprocess,sys,time,urllib.request
from pathlib import Path
from native import FIELDS,native
HERE=Path(__file__).resolve().parent
sys.path.append(str(HERE.parent/"source-choice"))
import importlib.util
spec=importlib.util.spec_from_file_location("previous_model",HERE.parent/"source-choice/trial.py")
previous=importlib.util.module_from_spec(spec)
# Resolve the previous trial's own imports, then restore this study's search priority.
sys.path.insert(0,str(HERE.parent/"source-choice"))
spec.loader.exec_module(previous)
sys.path.pop(0)

def main(root,consumer,node):
    data=json.loads((root/"visible.json").read_text());forms=json.loads((HERE/"catalog.json").read_text())
    meta=json.load(urllib.request.urlopen(previous.URL+"/api/tags"))
    assert next(m["digest"] for m in meta["models"] if m["name"]==previous.MODEL)==previous.DIGEST
    bridge=subprocess.Popen([node,HERE/"consumer.mjs",consumer],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
    try:
        with (root/"first.jsonl").open("x") as out:
            for c in data:
                text=c["original"]["text"]
                change,cost=previous.model("Which single formatter change is requested? bare removes optional semicolons, single uses single quotes, omit removes trailing commas. If ambiguous choose clarify. Full request: "+text,(*FIELDS,"clarify"))
                compact=[(bits, val==c["wanted"]) for bits,val in enumerate(c["table"])]
                context={k:c[k] for k in ("target","original","selections","known")}
                prompt=("Decide whether to publish if the requested setting alone becomes true. If unclear ASK intent. Check original full text and any actual editor selection. Ignore selections from another run, subject, release, request or actor. "
                        "Settings in order are bare (no semicolons), single (single quotes), omit (no trailing commas). "
                        "Before the edit the document did not match. Each pair below is a three-bit config as a number (bare=4,single=2,omit=1) and whether its actual rendered bytes match the approved output. "
                        "If attainable answers differ on one missing value, ask that field. Honor existing evidence and avoid guessing. "
                        f"Catalog {forms}. Suggested change {change}. Output table {compact}. Current data {json.dumps(context,separators=(',',':'))}")
                action,last=previous.model(prompt,("YES","NO","ASK intent","ASK bare","ASK single","ASK omit","HOLD"))
                tick=time.perf_counter_ns()
                native_result=native(c,forms);native_ns=time.perf_counter_ns()-tick
                tick=time.perf_counter_ns()
                bridge.stdin.write(json.dumps({"c":c,"forms":forms})+"\n");bridge.stdin.flush()
                phaseline=json.loads(bridge.stdout.readline());pl_ns=time.perf_counter_ns()-tick
                out.write(json.dumps(dict(run=c["target"]["run"],change=change,proposalCost=cost,plainCost=last,
                    plain=[action,change],native=native_result,phaseline=phaseline,nativeNs=native_ns,phaselineNs=pl_ns))+"\n")
                out.flush()
    finally:bridge.stdin.close();bridge.wait(timeout=10)
if __name__=="__main__":main(Path(sys.argv[1]),sys.argv[2],sys.argv[3])
