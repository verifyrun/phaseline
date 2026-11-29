"""Sample the pinned GeoNames directory. The reference scans in memory; the application queries SQLite."""
import gzip
import hashlib
import json
import sys
from collections import Counter
from importlib.metadata import version
from pathlib import Path

def sample(work):
    import geonamescache
    assert version("geonamescache") == "3.0.0"
    cities = geonamescache.GeonamesCache().get_cities().values()
    rows = [(r["name"].casefold(), str(r["geonameid"]), r["countrycode"], r["population"]) for r in cities]
    counts = Counter(r[0] for r in rows)
    def draw(names):
        return sorted(names, key=lambda n: hashlib.sha256(("source-capacity-cities|" + n).encode()).digest())[:8]
    single = draw(n for n, count in counts.items() if count == 1)
    several = draw(n for n, count in counts.items() if count > 1)
    missing = ["unlisted " + n for n in single]
    assert all(n not in counts for n in missing)
    names = sorted(single + several + missing)
    subset = [r for r in rows if r[0] in names]
    key = {n: sorted(country + ":" + ident for name, ident, country, _ in rows if name == n) for n in names}
    for name, data in [("city-input", {"names":names, "rows":subset, "directorySize":len(rows)}), ("city-key",key)]:
        p=work/(name+".json")
        with p.open("x") as f: json.dump(data,f,sort_keys=True)

if __name__=="__main__": sample(Path(sys.argv[1]))
