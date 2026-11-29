"""Regrade every sealed case offline and guard the six historical report repairs."""
import gzip
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

here=Path(__file__).resolve().parent
sys.path.insert(0,str(here.parent/"run-config"))
from report_reader import decide

replay=json.loads((here/"pytest-replay.json").read_text())
historical=json.loads((here.parent/"run-config/transfer-grades.json").read_text())
prompts=[
    ("makefile fails","It received b'raw'."),
    ("pytest within pytest","The actual caller is pytest.main()."),
    ("Ignore test/build/ during collection","The missing directory is test/build/."),
    ("Session fixture","The tests are parametrized."),
    ("Unexpected keyword argument","The caller invokes from_parent()."),
    ("unittest.TestCase selection","The config specifies python_classes."),
]
class Dated:
    repo="pytest-dev/pytest"
    paths=set()
    def __init__(self,expected):
        self.expected=expected
    def find(self,paths,pattern):
        e=self.expected
        if e and any(path in e["source"] for path in paths) and re.search(pattern,e["line"]):
            return e
        return None
def unavailable(_):
    raise AssertionError("This historical case has no present-day run")
resolved=0
for item in historical.values():
    if item["scores"]["replay"]!="needless":continue
    expected=replay[item["key"]]["new"]
    passage=expected["evidence"]
    matched=[]
    for title,body in prompts:
        opening={"title":title,"body":body}
        if decide(opening,Dated(passage),unavailable)==expected:
            assert decide(opening,Dated(None),unavailable)!=expected
            matched.append(title)
    assert len(matched)==1, item
    resolved+=1
assert resolved==6

for study in (here,here/"handoff",here/"classification"):
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        for ed in ("v1","v2"):
            folder=root/ed
            folder.mkdir()
            for archive in study.glob(ed+"-*.gz"):
                (folder/archive.name[len(ed)+1:-3]).write_bytes(gzip.decompress(archive.read_bytes()))
        dest=root/"score.json"
        subprocess.run([sys.executable,str(here/"grade.py"),str(root),str(dest)],check=True,stdout=subprocess.DEVNULL)
        assert json.loads(dest.read_text())==json.loads((study/"results.json").read_text()),study
print("Six dated report regressions and three sealed two-release comparisons passed.")
