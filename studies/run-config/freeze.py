"""Run both deterministic arms against identical openings before revealing replies."""
import json
import subprocess
import sys
from pathlib import Path
from report_reader import decide, prior, Source

repo, checkout, client, node, dest, *blocks = sys.argv[1:]
rows = {}
for folder in map(Path,blocks):
    dates=json.loads((folder/"opening-dates.json").read_text())
    for key, report in json.loads((folder/"openings.json").read_text()).items():
        assert key not in rows
        src=Source(checkout,repo,dates[key])
        def lookup(field):
            # Public reports grant no access to the reporter's process or receipt store.
            packet=[dict(target=dict(run=key,subject="reported operation",release=src.sha),field=field,receipts=[])]
            return json.loads(subprocess.check_output([node,client],text=True,input=json.dumps(packet)))[0]
        rows[key]={"prior":prior(report,src),"new":decide(report,src,lookup),"sha":src.sha,"asOf":dates[key]}
with open(dest,"x") as f: json.dump(rows,f,sort_keys=True,indent=2)
