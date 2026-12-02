"""Black-box examiner for an installed Phaseline command, with expectations it derives itself.

    python3 examine.py CLI [--grammar 0.4|0.5]

Every expected result comes from reference.py, a separate reader of the documented grammar, or from
SQLite executing a rule written in SQL. Nothing is copied from the package's own output, and the
meaning of a twin is judged by deciding every input, never by how the twin was produced.

  twins      a rule file against rewordings of itself and against material edits: the status, the
             changed guarantees, a witness that really separates the two files, exit codes, and
             an edit that changes only an owner or only a source
  records    one rule file, with only the case records varied: true, false, absent, another owner,
             conflicting, another subject, another event, written after the review, not a valid value
  dated      standing approvals and withdrawals with their original dates (grammar 0.5)
  sql        two editions of one rule, each also written in SQL and executed by SQLite on every
             input of the declared finite domain

--grammar 0.4 keeps to what 0.4.1 reads: every fact line ends in "missing hold_dependents", and there
are no ranges, notes or record-selection words. Run it with 0.4 against 0.4.1 and with 0.5 against
later versions; the same expectations then hold on two releases.
"""
from itertools import product
import json
from pathlib import Path
import random
import sqlite3
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import reference  # noqa: E402

BOOLEANS = ("a", "b", "c")


class Examiner:
    def __init__(self, cli, grammar):
        self.cli, self.grammar = str(Path(cli).resolve()), grammar
        self.work = Path(tempfile.mkdtemp(prefix="phaseline-examine-"))
        self.files, self.calls, self.counts = 0, 0, {}
        self.directions = "--directions" in self.run("--help", "all")[1] if grammar == "0.5" else False

    def run(self, *arguments):
        self.calls += 1
        done = subprocess.run([self.cli, *map(str, arguments)], cwd=self.work, capture_output=True, text=True, check=False)
        return done.returncode, done.stdout, done.stderr

    def save(self, content, suffix):
        self.files += 1
        path = self.work / f"f{self.files}{suffix}"
        path.write_text(content if isinstance(content, str) else json.dumps(content))
        return path.name

    def count(self, key, by=1):
        self.counts[key] = self.counts.get(key, 0) + by

    def answered(self, run, *exits):
        code, out, err = run
        assert code in exits and not err.strip() and out.endswith("\n"), ("expected an answer on stdout", run)
        return json.loads(out)

    def refused(self, run):
        """The refusal path: exit 1, nothing on stdout, one line of JSON on stderr with status hold and a reason."""
        code, out, err = run
        assert code == 1 and out == "" and err.endswith("\n") and err.count("\n") == 1, ("expected a refusal", run)
        body = json.loads(err)
        assert set(body) == {"status", "reason"} and body["status"] == "hold" and isinstance(body["reason"], str) and body["reason"], run

    # ---- compare: twins --------------------------------------------------------------------

    def compare(self, old_text, new_text, label):
        old_file, new_file = self.save(old_text, ".phase"), self.save(new_text, ".phase")
        shown = self.run("compare", old_file, new_file)
        try:
            expected = reference.compare(old_text, new_text)
        except reference.Refused:
            self.refused(shown)
            self.refused(self.run("check", old_file, new_file))
            self.count("pairs refused by both")
            return None
        result = self.answered(shown, 0)
        assert set(result) <= {"status", "changes", "bindings", "warnings"}, (label, result)
        assert result["status"] == expected["status"], (label, result, old_text, new_text)
        changes = {change["id"]: change for change in result["changes"]}
        assert len(changes) == len(result["changes"]) and set(changes) == set(expected["guarantees"]), (label, result, sorted(expected["guarantees"]), old_text, new_text)
        for name, want in expected["guarantees"].items():
            change = changes[name]
            assert set(change) == {"id", "kind", "witness", "before", "after"} and change["kind"] == want["kind"], (label, change)
            differs = want["lost"] or want["gained"]
            if not differs:
                assert change["witness"] is None, (label, change)
                assert (change["before"], change["after"]) == (("absent", False) if want["kind"] == "added" else (False, "absent")), (label, change)
                self.count("added or withdrawn guarantees that are never true")
                continue
            # The witness is one value for each fact either file reads, and it really separates them.
            witness = change["witness"]
            assert isinstance(witness, dict) and set(witness) == set(want["facts"]), (label, change, want["facts"])
            before = expected["old"].answer(name, witness) if name in expected["old"].rules else "absent"
            after = expected["new"].answer(name, witness) if name in expected["new"].rules else "absent"
            assert (change["before"], change["after"]) == (before, after), (label, change, before, after)
            assert (before is True) != (after is True), (label, "the witness does not separate the two files", change)
            self.count("witnesses that separate the two files")
        shown_bindings = {item["id"]: (item["before"], item["after"]) for item in result["bindings"]}
        assert len(shown_bindings) == len(result["bindings"]) and all(set(item) == {"id", "before", "after"} for item in result["bindings"]), (label, result)
        assert shown_bindings == expected["bindings"], (label, shown_bindings, expected["bindings"])
        # check prints the same bytes and turns the status into an exit code.
        checked = self.run("check", old_file, new_file)
        assert checked == (0 if expected["status"] == "preserved" else 2, shown[1], ""), (label, checked)
        if self.directions:
            counted = self.answered(self.run("compare", "--directions", old_file, new_file), 0)
            assert set(counted) == {"status", "guarantees", "bindings"} and counted["status"] == expected["status"], (label, counted)
            assert counted["bindings"] == result["bindings"], (label, counted)
            assert [(g["id"], g["kind"]) for g in counted["guarantees"]] == [(c["id"], c["kind"]) for c in result["changes"]], (label, counted)
            for entry in counted["guarantees"]:
                want = expected["guarantees"][entry["id"]]
                assert entry["inputs"] == str(want["inputs"]), (label, entry, want["inputs"])
                for side, taken in (("lost", True), ("gained", False)):
                    assert entry[side]["count"] == str(sum(weight for _, weight in want[side])), (label, side, entry, old_text, new_text)
                    first = entry[side]["witness"]
                    assert (first is None) == (not want[side]), (label, side, entry)
                    if first is not None:
                        was = expected["old"].answer(entry["id"], first)
                        now = expected["new"].answer(entry["id"], first)
                        assert (was, now) == (taken, not taken), (label, side, entry)
                self.count("guarantees counted in both directions")
        self.count("pairs " + expected["status"])
        return expected, result

    def fact_line(self, name, source=None, owner="lead", unit=None, limits=None, words=""):
        text = f"fact {name}" + (f" in {unit}" if unit else "") + (f" range {limits[0]}..{limits[1]}" if limits else "")
        text += f" from {source or 'desk.' + name} owner {owner}"
        return text + (reference_words(self.grammar) if not words else words)

    def edition(self, guarantees, order=None, changed=None):
        """Fact lines for a, b, c and the quantity n, then the guarantees. changed overrides one fact's line."""
        lines = {name: self.fact_line(name) for name in BOOLEANS}
        lines["n"] = self.fact_line("n", unit="items", limits=(0, 9) if self.grammar == "0.5" else None)
        lines.update(changed or {})
        names = list(order or lines)
        return "\n".join([lines[name] for name in names] + [f"guarantee {name} when {text}" for name, text in guarantees]) + "\n"

    def twins(self, pairs=70, seed=20261202):
        rng = random.Random(seed)
        for trial in range(pairs):
            guarantees = [("admit", tree(rng, 0))]
            if rng.random() < 0.5:
                guarantees.append(("archive", tree(rng, 0)))
            if rng.random() < 0.3:
                guarantees.append(("refund", ("and", ("name", "admit"), tree(rng, 1))))
            issued = self.edition([(name, render(node, random.Random(1))) for name, node in guarantees])
            # (a) The same meaning in other words: operands reordered, De Morgan, a doubled not,
            #     unless for and not, thresholds restated, and the fact lines in another order.
            style = random.Random(rng.random())
            order = rng.sample(list(BOOLEANS) + ["n"], 4)
            reworded = self.edition([(name, render(node, style, restate=True)) for name, node in guarantees], order=order)
            outcome = self.compare(issued, reworded, f"reworded {trial}")
            assert outcome and outcome[0]["status"] == "preserved", ("a rewording changed the meaning", issued, reworded)
            self.count("reworded twins")
            # (b) A material edit to one guarantee. The reference decides what it changed.
            edited = list(guarantees)
            target = rng.randrange(len(edited))
            edited[target] = (edited[target][0], mutate(edited[target][1], rng))
            kind = rng.random()
            if kind < 0.15:
                edited.append(("extra", tree(rng, 1)))
            elif kind < 0.3 and len(edited) > 1:
                del edited[-1]
            changed = self.edition([(name, render(node, random.Random(2))) for name, node in edited])
            outcome = self.compare(issued, changed, f"edited {trial}")
            if outcome:
                self.count("edits that changed an answer" if outcome[0]["guarantees"] else "edits that changed no answer")
            # (c) Only the owner, or only the source, of one fact changes: no answer moves.
            fact = rng.choice(BOOLEANS)
            for what, line in (("owner", self.fact_line(fact, owner="successor")), ("source", self.fact_line(fact, source="archive." + fact))):
                rebound = self.edition([(name, render(node, random.Random(1))) for name, node in guarantees], changed={fact: line})
                expected, result = self.compare(issued, rebound, f"{what} only {trial}")
                assert result["status"] == "review" and result["changes"] == [] and [b["id"] for b in result["bindings"]] == [fact], (what, result)
                before, after = result["bindings"][0]["before"], result["bindings"][0]["after"]
                assert before[what] != after[what] and {k: v for k, v in before.items() if k != what} == {k: v for k, v in after.items() if k != what}, result
                self.count(what + "-only changes reported with no changed answer")
        # Text the documented grammar does not read is refused by both, on either side.
        good = self.edition([("admit", "a and b")])
        for bad in ("a AND b", "a and (b", "a unless b unless c", "n != 3 items", "n <= 3", "n <= 3 boxes", "a <= 3 items", "n", "admit", "a + b", "n <= c"):
            for pair in ((good, self.edition([("admit", bad)])), (self.edition([("admit", bad)]), good)):
                assert self.compare(*pair, "refused " + bad) is None, bad
        assert self.compare(good, good.replace("fact a from desk.a", "fact a in items from desk.a"), "type changed") is None
        assert self.compare(good, "guarantee admit when a\nguarantee admit when b\n", "repeated guarantee") is None
        assert self.compare(good, "", "empty file") is None
        missing = self.run("compare", "no-such-file.phase", self.save(good, ".phase"))
        self.refused(missing)

    # ---- decide: one rule file, only the records varied ------------------------------------

    def decide(self, rules_text, case, label):
        shown = self.run("decide", self.save(rules_text, ".phase"), self.save(case, ".json"))
        try:
            expected = reference.decide(rules_text, case)
        except reference.Refused:
            self.refused(shown)
            self.count("decisions refused by both")
            return None
        result = self.answered(shown, 0)
        assert set(result) == set(expected), (label, result, expected)
        for name, want in expected.items():
            action = result[name]
            assert action["status"] == want["status"], (label, name, action, want, case)
            self.count("decisions " + want["status"])
            if want["status"] != "hold":
                assert set(action) == {"status"}, (label, action)
                continue
            # A hold names exactly the facts that still decide it, each once.
            assert set(action) == {"status", "needs"}, (label, name, action)
            assert sorted(need["fact"] for need in action["needs"]) == sorted(want["needs"]), (label, name, action, want, case)
            edition = reference.Edition(rules_text)
            for need in action["needs"]:
                fact = edition.facts[need["fact"]]
                assert (need["source"], need["owner"]) == (fact.source, fact.owner), (label, need)
                if self.grammar == "0.5":
                    # A need says why the records did not settle the fact; a missing record gives no reason.
                    assert need.get("reason") == want["needs"][need["fact"]], (label, need, want)
                    assert ("observations" in need) == (need.get("reason") == "conflicting_evidence"), (label, need)
                    self.count("needs " + (need.get("reason") or "with no record"))
        return expected, result

    def records(self):
        states = ("yes", "no", "absent", "other-owner", "conflict", "other-subject", "other-event", "after-review", "before-event", "not-a-value")

        def rows(fact, state):
            base = dict(subject="desk", at=3, recorded=4, source="desk." + fact, by="lead", value=True)
            return {"yes": [base], "no": [dict(base, value=False)], "absent": [], "other-owner": [dict(base, by="other")],
                    "conflict": [base, dict(base, value=False)], "other-subject": [dict(base, subject="else")],
                    "other-event": [dict(base, at=2)], "after-review": [dict(base, recorded=9)], "before-event": [dict(base, recorded=2)],
                    "not-a-value": [dict(base, value=1)]}[state]
        rules = self.edition([("both", "a and b"), ("either", "a or b"), ("differ", "(a and not b) or (not a and b)"),
                              ("first", "a"), ("unless_b", "a unless b"), ("fixed", "true")])
        for a, b in product(states, repeat=2):
            self.decide(rules, dict(subject="desk", at=3, asOf=5, records=rows("a", a) + rows("b", b)), f"records {a} {b}")
        # A quantity: every number near a threshold, both ends of the range, and values that are not amounts.
        amounts = self.edition([("small", "n <= 3 items"), ("band", "n >= 2 items and n < 6 items"), ("exact", "n = 4 items"),
                                ("small_or_a", "a or n < 2 items")])
        for value in (0, 1, 2, 3, 4, 5, 6, 9, -1, 10, 2.5, "3", True, None):
            for with_a in ("yes", "absent"):
                amount = dict(subject="desk", at=3, recorded=4, source="desk.n", by="lead", value=value)
                self.decide(amounts, dict(subject="desk", at=3, asOf=5, records=[amount] + rows("a", with_a)), f"amount {value!r} {with_a}")
        for pair in ((3, 3), (3, 4)):
            self.decide(amounts, dict(subject="desk", at=3, asOf=5, records=[
                dict(subject="desk", at=3, recorded=4, source="desk.n", by="lead", value=v) for v in pair]), f"amounts {pair}")
        # A saved verdict, a broken document and a missing file are not cases.
        rules_file = self.save(rules, ".phase")
        for text in (json.dumps(dict(both=dict(status="release"))), "[]", '{"subject":"desk","at":3,"asOf":5,"records":[', json.dumps(dict(subject="desk", at=5, asOf=3, records=[]))):
            self.refused(self.run("decide", rules_file, self.save(text, ".json")))
            self.count("inputs refused as a case")
        self.refused(self.run("decide", rules_file, "no-such-case.json"))
        self.refused(self.run("decide", self.save("guarantee both when missing_fact\n", ".phase"), self.save(dict(subject="desk", at=3, asOf=5, records=[]), ".json")))

    # ---- decide: dated standing approvals and withdrawals ----------------------------------

    def dated(self):
        modes = {"plain": "", "latest": " latest", "within": " within 10", "latest_within": " latest within 10",
                 "standing": " standing", "standing_at_event": " standing at event", "standing_within": " standing within 10"}
        rules = "".join(f"fact {name} from hr.{name} owner hr{words}\n" for name, words in modes.items()) + \
            "".join(f"guarantee go_{name} when {name}\n" for name in modes)

        def spread(history):
            """The same dated records for each way of selecting them."""
            return [dict(row, source="hr." + name) for name in modes for row in history]

        def entry(at, recorded, value, by="hr", subject="alice"):
            return dict(subject=subject, at=at, recorded=recorded, value=value, by=by)
        # Original dates: approved for the request at 100; a standing approval effective 50; a
        # withdrawal effective 120 written at 115; a late correction to the period that began at 50.
        pool = [entry(100, 105, True), entry(100, 110, False), entry(100, 130, True), entry(50, 60, True), entry(120, 115, False),
                entry(50, 140, False), entry(100, 112, True, by="mgr"), entry(100, 108, True, subject="bob")]
        histories = [[]] + [[row] for row in pool] + [[first, second] for i, first in enumerate(pool) for second in pool[i + 1:]]
        histories += [pool, pool[:4], pool[3:6], [pool[3], pool[4]], [pool[0], pool[1], pool[2]],
                      [entry(100, 105, True), entry(100, 105, False)], [entry(90, 95, True), entry(90, 99, False), entry(95, 96, True)]]
        for history in histories:
            for at, as_of in ((100, 106), (100, 118), (100, 135), (100, 150), (60, 70), (125, 130)):
                self.decide(rules, dict(subject="alice", at=at, asOf=as_of, records=spread(history)), f"dated {at} {as_of}")
        self.count("dated histories", len(histories))

    # ---- a rule written in SQL, executed by SQLite, in two editions ------------------------

    def sql(self):
        limits = (0, 100) if self.grammar == "0.5" else None
        facts = "\n".join([self.fact_line("paid", "billing.paid", "billing"), self.fact_line("flagged", "risk.flagged", "risk"),
                           self.fact_line("vip", "crm.vip", "sales"), self.fact_line("total", "order.total", "billing", unit="cents", limits=limits)]) + "\n"
        # Each edition is stated twice by hand: once as a Phaseline condition and once as SQL.
        editions = {
            "v1": ("paid and not flagged and total <= 50 cents", "paid = 1 AND flagged = 0 AND total <= 50"),
            # The second edition serves flagged VIP orders and larger totals, and stops serving totals under 5.
            "v2": ("paid and (not flagged or vip) and total >= 5 cents and total <= 75 cents",
                   "paid = 1 AND (flagged = 0 OR vip = 1) AND total BETWEEN 5 AND 75"),
        }
        phase = {name: facts + f"guarantee refund when {condition}\n" for name, (condition, _) in editions.items()}
        both = facts + "".join(f"guarantee refund_{name} when {condition}\n" for name, (condition, _) in editions.items())
        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE inputs(paid INTEGER, flagged INTEGER, vip INTEGER, total INTEGER)")
        db.executemany("INSERT INTO inputs VALUES (?,?,?,?)", product((0, 1), (0, 1), (0, 1), range(0, 101)))
        answers = "SELECT paid, flagged, vip, total, " + ", ".join(f"({sql}) AS {name}" for name, (_, sql) in editions.items()) + " FROM inputs"
        db.execute("CREATE VIEW answers AS " + answers)
        sources = dict(paid=("billing.paid", "billing"), flagged=("risk.flagged", "risk"), vip=("crm.vip", "sales"), total=("order.total", "billing"))

        def case(row):
            return dict(subject="order_7", at=3, asOf=5, records=[
                dict(subject="order_7", at=3, recorded=4, source=sources[name][0], by=sources[name][1], value=value if name == "total" else bool(value))
                for name, value in row.items() if value is not None])
        # Complete inputs near every threshold: the command decides what SQLite computes, in both editions.
        for paid, flagged, vip, total in product((0, 1), (0, 1), (0, 1), (0, 4, 5, 50, 51, 75, 76, 100)):
            v1, v2 = db.execute("SELECT v1, v2 FROM answers WHERE paid=? AND flagged=? AND vip=? AND total=?", (paid, flagged, vip, total)).fetchone()
            result = self.answered(self.run("decide", self.save(both, ".phase"), self.save(case(dict(paid=paid, flagged=flagged, vip=vip, total=total)), ".json")), 0)
            assert (result["refund_v1"], result["refund_v2"]) == tuple({"status": "release" if answer else "withhold"} for answer in (v1, v2)), (paid, flagged, vip, total, result)
            self.count("complete inputs decided as SQLite computes", 2)
        # The edit between the editions: the witness is a row on which SQLite's two answers differ.
        compared = self.answered(self.run("compare", self.save(phase["v1"], ".phase"), self.save(phase["v2"], ".phase")), 0)
        lost, gained = (db.execute(f"SELECT COUNT(*) FROM answers WHERE {q}").fetchone()[0] for q in ("v1 AND NOT v2", "v2 AND NOT v1"))
        assert compared["status"] == ("review" if lost or gained else "preserved") and [c["id"] for c in compared["changes"]] == ["refund"], compared
        witness = compared["changes"][0]["witness"]
        row = db.execute("SELECT v1, v2 FROM answers WHERE paid=? AND flagged=? AND vip=? AND total=?",
                         (int(witness["paid"]), int(witness["flagged"]), int(witness["vip"]), witness["total"])).fetchone()
        assert row is not None and (bool(row[0]), bool(row[1])) == (compared["changes"][0]["before"], compared["changes"][0]["after"]) and row[0] != row[1], (witness, row)
        self.count("SQL edit witnesses confirmed by SQLite")
        if self.directions:
            counted = self.answered(self.run("compare", "--directions", self.save(phase["v1"], ".phase"), self.save(phase["v2"], ".phase")), 0)["guarantees"][0]
            assert (counted["inputs"], counted["lost"]["count"], counted["gained"]["count"]) == (str(8 * 101), str(lost), str(gained)), (counted, lost, gained)
            self.count("directional counts equal to SQLite COUNT(*)")
        self.counts["SQL rows lost and gained between editions"] = [lost, gained]
        # Holding the rule fixed and removing records: release only if SQLite releases every way of
        # filling what is missing, withhold only if it releases none. A SQL CASE with NULL says
        # withhold wherever the command holds, so the two are counted apart.
        partial, default_false_differs = 0, 0
        for paid, flagged, vip, total in ((1, 0, None, 40), (1, None, 0, 40), (1, None, 1, 60), (None, 0, 0, 40), (1, 0, 0, None), (0, None, None, None),
                                          (1, 1, None, 60), (1, 1, None, 80), (None, None, None, None), (1, None, None, 90), (1, 0, None, None), (1, None, 1, None)):
            given = dict(paid=paid, flagged=flagged, vip=vip, total=total)
            where = " AND ".join(f"{name} = {value}" for name, value in given.items() if value is not None) or "1"
            result = self.answered(self.run("decide", self.save(both, ".phase"), self.save(case(given), ".json")), 0)
            for name, (_, sql) in editions.items():
                low, high = db.execute(f"SELECT MIN({name}), MAX({name}) FROM answers WHERE {where}").fetchone()
                expected = "release" if low == 1 else "withhold" if high == 0 else "hold"
                assert result["refund_" + name]["status"] == expected, (given, name, result, low, high)
                # What a SQL CASE over the same row answers when a missing value is NULL.
                naive = db.execute("SELECT CASE WHEN " + sql + " THEN 'release' ELSE 'withhold' END FROM (SELECT ? AS paid, ? AS flagged, ? AS vip, ? AS total)",
                                   (paid, flagged, vip, total)).fetchone()[0]
                partial += 1
                default_false_differs += naive != expected
                assert naive == expected or (naive, expected) == ("withhold", "hold"), (given, name, naive, expected)
        self.counts["partial inputs decided as every SQLite completion requires"] = partial
        self.counts["of those, held where SQL with NULL says withhold"] = default_false_differs


def reference_words(grammar):
    return " missing hold_dependents" if grammar == "0.4" else ""


# Conditions as trees, so a twin can be worded differently without consulting the package.
def tree(rng, depth):
    roll = rng.random()
    if depth >= 3 or roll < 0.3:
        return ("name", rng.choice(BOOLEANS)) if rng.random() < 0.7 else ("compare", rng.choice(("<", "<=", ">", ">=", "=")), rng.randrange(1, 9))
    if roll < 0.45:
        return ("not", tree(rng, depth + 1))
    return (rng.choice(("and", "or")), tree(rng, depth + 1), tree(rng, depth + 1))


def render(node, style, restate=False):
    """One wording of a condition. With restate, equivalent forms are chosen at random."""
    kind = node[0]
    if kind == "name":
        text = node[1]
        return f"not not {text}" if restate and style.random() < 0.15 else text
    if kind == "compare":
        _, operator, amount = node
        if restate and style.random() < 0.6:
            # The same set of whole numbers, said another way.
            operator, amount, negated = {"<": ("<=", amount - 1, False), "<=": ("<", amount + 1, False), ">": (">=", amount + 1, False),
                                         ">=": ("<", amount, True), "=": ("=", amount, False)}[operator]
            text = f"n {operator} {amount} items"
            return f"not ({text})" if negated else text
        return f"n {operator} {amount} items"
    if kind == "not":
        return f"not ({render(node[1], style, restate)})"
    left, right = render(node[1], style, restate), render(node[2], style, restate)
    if restate and style.random() < 0.5:
        left, right = right, left
    if restate and style.random() < 0.25:
        other = "or" if kind == "and" else "and"
        return f"not (not ({left}) {other} not ({right}))"  # De Morgan
    if restate and kind == "and" and node[2][0] == "not" and style.random() < 0.5:
        return f"(({render(node[1], style, restate)}) unless ({render(node[2][1], style, restate)}))"
    return f"(({left}) {kind} ({right}))"


def mutate(node, rng):
    """A different condition: one operator, threshold, fact or negation changed somewhere."""
    kind = node[0]
    if kind == "name":
        return rng.choice([("not", node), ("name", rng.choice([f for f in BOOLEANS if f != node[1]])), ("compare", "<", rng.randrange(1, 9))])
    if kind == "compare":
        _, operator, amount = node
        return rng.choice([("compare", operator, amount + 1 if amount < 8 else amount - 1),
                           ("compare", rng.choice([o for o in ("<", "<=", ">", ">=", "=") if o != operator]), amount)])
    if kind == "not":
        return node[1] if rng.random() < 0.5 else ("not", mutate(node[1], rng))
    choice = rng.random()
    if choice < 0.3:
        return ("or" if kind == "and" else "and", node[1], node[2])
    if choice < 0.5:
        return node[1]
    return (kind, mutate(node[1], rng), node[2]) if rng.random() < 0.5 else (kind, node[1], mutate(node[2], rng))


def main(arguments):
    if not arguments:
        print(__doc__, file=sys.stderr)
        return 1
    grammar = arguments[arguments.index("--grammar") + 1] if "--grammar" in arguments else "0.5"
    examiner = Examiner(arguments[0], grammar)
    version = examiner.run("--version")[1].strip()
    examiner.twins()
    examiner.records()
    if grammar == "0.5":
        examiner.dated()
    examiner.sql()
    print(json.dumps(dict(version=version, grammar=grammar, commands_run=examiner.calls, directions_checked=examiner.directions,
                          work_directory=str(examiner.work), **dict(sorted(examiner.counts.items()))), sort_keys=False), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
