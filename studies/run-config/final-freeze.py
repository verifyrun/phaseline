"""Seal the final automatic block against the exact first-round reader from Git."""
import json
import sys
import subprocess
from pathlib import Path
from report_reader import Source, decide

old = {}
path = "studies/run-config/report_reader.py"
old["__file__"]=str(Path(path).resolve())
exec(compile(subprocess.check_output(["git","show","70f1dde:"+path]),path,"exec"),old)
folder,checkout,node,client,dest=sys.argv[1:]
folder=Path(folder)
dates=json.loads((folder/"opening-dates.json").read_text())
rows={}
for key,r in json.loads((folder/"openings.json").read_text()).items():
    src=Source(checkout,"pytest-dev/pytest",dates[key])
    def lookup(field):
        request={"target":{"run":key,"subject":"report","release":src.sha},"field":field,"receipts":[]}
        return json.loads(subprocess.check_output([node,client],input=json.dumps([request]),text=True))[0]
    rows[key]={"prior":old["decide"](r,src,lookup),"new":decide(r,src,lookup),"sha":src.sha,"asOf":dates[key]}
with open(dest,"x") as f: json.dump(rows,f,sort_keys=True,indent=2)
