import datetime as dt
import json,sys,time
import dateparser
from pathlib import Path

work,ed,tier=Path(sys.argv[1]),sys.argv[2],sys.argv[3]
assert dateparser.__version__=={'v1':'1.5.0','v2':'1.5.1'}[ed]
receipts=[]
for row in json.loads((work/(tier+'-visible.json')).read_text()):
    settings={'RELATIVE_BASE':dt.datetime.fromisoformat(row['anchor']),'TIMEZONE':'UTC','RETURN_AS_TIMEZONE_AWARE':False}
    start=time.perf_counter_ns()
    result=dateparser.parse(row['text'],languages=['en'],settings=settings)
    receipts.append({**row,'ed':ed,'source':'intake','version':dateparser.__version__,
                     'dates':[result.date().isoformat()] if result else [],'ns':time.perf_counter_ns()-start})
with (work/(tier+'-'+ed+'-intake.json')).open('x') as f:json.dump(receipts,f)
