"""An installed intake source. Each invocation of parse() is charged as a semantic read."""
import datetime as dt
import json,sys,time
import dateparser
for line in sys.stdin:
    q=json.loads(line)
    assert dateparser.__version__=={'v1':'1.5.0','v2':'1.5.1'}[q['ed']]
    settings={'RELATIVE_BASE':dt.datetime.fromisoformat(q['anchor']),'TIMEZONE':'UTC','RETURN_AS_TIMEZONE_AWARE':False}
    if 'preference' in q:settings['PREFER_DATES_FROM']=q['preference']
    start=time.perf_counter_ns()
    parsed=dateparser.parse(q['text'],languages=['en'],settings=settings)
    print(json.dumps({'source':'intake','dates':[parsed.date().isoformat()] if parsed else [],
                      'ns':time.perf_counter_ns()-start,'version':dateparser.__version__,'preference':settings.get('PREFER_DATES_FROM','current_period')}),flush=True)
