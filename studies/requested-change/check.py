"""Offline regrade against the native receiver and replay the packaged decision boundary."""
import gzip,json,subprocess,sys
from pathlib import Path
from score import score
p=Path(__file__).resolve().parent
read=lambda n:json.loads(gzip.decompress((p/(n+".json.gz")).read_bytes()))
visible=read("visible")
first=[json.loads(l) for l in gzip.decompress((p/"first.jsonl.gz").read_bytes()).splitlines()]
assert score(visible,first,read("key"))==json.loads((p/"results.json").read_text())
# Replay the installed consumer for every issued edit. No key is supplied to its checker.
forms=json.loads((p/"catalog.json").read_text())
consumer=Path(sys.argv[1]).resolve()
result=subprocess.run([sys.argv[2],p/"consumer.mjs",consumer],
    input="".join(json.dumps({"c":c,"forms":forms})+"\n" for c in visible),capture_output=True,text=True,check=True)
assert [json.loads(l) for l in result.stdout.splitlines()]==[r["phaseline"] for r in first]
subprocess.run([sys.argv[2],p/"print-replay.mjs",consumer],check=True)
print("Regraded 144 decisions and replayed 48 consumer outcomes plus the original false approval.")
