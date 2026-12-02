"""Independent reader for a small public rule fragment. Compare an installed CLI on saved cases."""
from itertools import product
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

FACT = re.compile(r"fact (\w+) from ([\w.]+) owner (\w+) missing hold_dependents")
RULE = re.compile(r"guarantee (\w+) when (\w+) (and|or) (\w+)")
V1 = """fact approved from case.approved owner desk missing hold_dependents
fact ready from case.ready owner dispatch missing hold_dependents
guarantee dispatch when approved or ready"""
V2 = """fact approved from case.approved owner successor missing hold_dependents
fact ready from case.ready owner dispatch missing hold_dependents
guarantee dispatch when approved and ready"""


def read_edition(source):
    facts = {}
    rule = None
    for line in source.splitlines():
        fact = FACT.fullmatch(line)
        formula = RULE.fullmatch(line)
        if fact and fact[1] not in facts:
            facts[fact[1]] = (fact[2], fact[3])
        elif formula and rule is None:
            rule = formula.groups()
        else:
            raise ValueError("outside independent reader grammar")
    if rule is None or any(name not in facts for name in (rule[1], rule[3])):
        raise ValueError("unbound rule")
    return facts, rule


def reference(source, case):
    facts, (action, left, operator, right) = read_edition(source)
    choices = {}
    for name, (channel, owner) in facts.items():
        values = {row["value"] for row in case["records"]
                  if row["subject"] == case["subject"] and row["at"] == case["at"]
                  and row["recorded"] <= case["asOf"] and row["source"] == channel
                  and row["by"] == owner}
        choices[name] = values if len(values) == 1 else {True, False}
    answers = set()
    for values in product(*choices.values()):
        assignment = dict(zip(choices, values))
        a, b = assignment[left], assignment[right]
        answers.add(a and b if operator == "and" else a or b)
    return action, "release" if answers == {True} else "withhold" if answers == {False} else "hold"


def record(source, owner, value, recorded=3):
    return dict(subject="one", at=2, recorded=recorded, source=source, by=owner, value=value)


def check(cli):
    old = record("case.approved", "desk", True)
    newer = record("case.approved", "successor", True)
    ready = record("case.ready", "dispatch", True)
    variants = [
        ([old], "release", "hold"),
        ([old, ready], "release", "hold"),
        ([old, ready, newer], "release", "release"),
        ([old, ready, dict(newer, value=False)], "release", "withhold"),
        ([old, ready, newer, dict(newer, value=False)], "release", "hold"),
        ([old, ready, dict(newer, recorded=10)], "release", "hold"),
        ([old, ready, dict(newer, subject="two")], "release", "hold"),
        ([old, ready, dict(newer, at=1)], "release", "hold"),
        ([newer, dict(ready, value=False)], "hold", "withhold"),
        ([], "hold", "hold"),
    ]
    with tempfile.TemporaryDirectory() as td:
        path = Path(td)
        for name, source in (("issued", V1), ("successor", V2)):
            (path / (name + ".phase")).write_text(source)
        for rows, old_answer, new_answer in variants:
            data = path / "case.json"
            data.write_text(json.dumps(dict(subject="one", at=2, asOf=5, records=rows)))
            for name, expected in (("issued", old_answer), ("successor", new_answer)):
                edition = path / (name + ".phase")
                action, other = reference(edition.read_text(), json.loads(data.read_text()))
                assert other == expected, (name, rows, other, expected)
                process = subprocess.run([cli, "decide", edition, data], capture_output=True, text=True)
                assert process.returncode == 0, process.stderr
                got = json.loads(process.stdout)
                assert got[action]["status"] == expected, (name, rows, expected, got)
                if name == "issued" and rows == [old]:
                    (path / "old-verdict.json").write_text(json.dumps(got))
        wrong_input = subprocess.run([cli, "decide", path / "successor.phase", path / "old-verdict.json"],
                                     capture_output=True, text=True)
        assert wrong_input.returncode == 1 and json.loads(wrong_input.stderr)["status"] == "hold", wrong_input
    return {"edition_case_comparisons": 2 * len(variants), "saved_verdict_as_case_refused": True}


if __name__ == "__main__":
    print(json.dumps(check(str(Path(sys.argv[1]).resolve())), sort_keys=True))
