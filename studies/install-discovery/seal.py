"""Predict only from pre-reply openings; store old and repaired decisions, time and source reads."""
import importlib.util
import json
from pathlib import Path
import sys
from time import monotonic
from reader import Source, read

here=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("old_reader",here.parent/"producer-trace"/"reader.py")
old=importlib.util.module_from_spec(spec);spec.loader.exec_module(old)
repo,checkout,destination,*dirs=sys.argv[1:]
rows={}
for directory in map(Path,dirs):
    inputs=json.loads((directory/"openings.json").read_text())
    dates=json.loads((directory/"opening-dates.json").read_text())
    assert inputs.keys()==dates.keys() and not rows.keys() & inputs.keys()
    for key,report in inputs.items():
        start=monotonic()
        source=Source(checkout,repo,dates[key])
        current=read(report,source)
        assert current["action"] in ("ask","advance") and current["step"]
        baseline=old.read(report,"editor")
        rows[key]={"first":current,"baseline":baseline,"asOf":dates[key],"sourceCommit":source.sha,
                   "sourceFilesRead":sorted(source.cache),"reporterWorkspaceReads":0,
                   "elapsedMs":int((monotonic()-start)*1000)}
with Path(destination).open("x") as out:
    json.dump(rows,out,sort_keys=True,indent=2);out.write("\n")
print(repo,len(rows))
