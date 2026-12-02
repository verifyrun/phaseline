"""Black-box receiver with independent expectations. Run in a directory with an installed Phaseline CLI."""
import itertools
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

cli = Path(sys.argv[1]).resolve()
states = ("yes", "no", "absent", "other-owner", "conflict")

def values(state):
    if state == "yes":
        return (True,)
    if state == "no":
        return (False,)
    return (False, True)

def expected(left, right, edition):
    possible = {a and b if edition == "issued" else a or b for a in values(left) for b in values(right)}
    return "release" if possible == {True} else "withhold" if possible == {False} else "hold"

def evidence(fact, state):
    if state == "absent":
        return []
    readings = (True, False) if state == "conflict" else (state != "no",)
    return [dict(subject="desk", at=3, recorded=4, source=f"desk.{fact}", by="other" if state == "other-owner" else "lead", value=v) for v in readings]

def run(*args):
    r = subprocess.run([cli, *args], capture_output=True, text=True, check=False)
    return r.returncode, r.stdout, r.stderr

with TemporaryDirectory() as temp:
    case = Path(temp) / "case.json"
    def rule(name, expr, owner="lead"):
        p = Path(temp) / (name + ".phase")
        p.write_text(f"fact a from desk.a owner {owner} missing hold_dependents\nfact b from desk.b owner lead missing hold_dependents\nguarantee admit when {expr}\n")
        return p
    first = rule("issued", "a and b")
    same = rule("word-order", "b and a")
    second = rule("amended", "a or b")
    rebound = rule("authority-change", "a and b", "successor")
    rules = (("issued", first), ("issued", same), ("amended", second))
    for after, status, output_changed, binding_changed in ((same, "preserved", False, False), (second, "review", True, False), (rebound, "review", False, True)):
        code, out, err = run("compare", first, after)
        assert code == 0 and not err.strip(), (code, err)
        comparison = json.loads(out)
        assert (comparison["status"], bool(comparison["changes"]), bool(comparison["bindings"])) == (status, output_changed, binding_changed), comparison
        if output_changed:
            w = comparison["changes"][0]["witness"]
            assert bool(w["a"]) != bool(w["b"]), w
    counts = dict(right=0, wrong_release=0, wrong_withhold=0, needless_hold=0)
    drift = []
    for a, b in itertools.product(states, repeat=2):
        case.write_text(json.dumps(dict(subject="desk", at=3, asOf=5, records=evidence("a", a) + evidence("b", b))))
        for edition, path in rules:
            code, out, err = run("decide", path, case)
            assert code == 0 and not err.strip(), (code, err)
            got = json.loads(out)["admit"]["status"]
            want = expected(a, b, edition)
            counts["right" if got == want else {"release":"wrong_release","withhold":"wrong_withhold","hold":"needless_hold"}[got]] += 1
            if got != want:
                drift.append((a, b, edition, got, want))
    print(json.dumps(dict(version=run("--version")[1].strip(), edition_comparisons=3, public_decisions=counts, failures=drift), sort_keys=True))
    assert not drift, drift
