"""What a published Phaseline command prints, recorded once and replayed against a candidate.

    python3 established.py record CLI OUT.json [--grammar 0.4|0.5]
    python3 established.py replay CLI RECORDED.json

record runs every invocation of a fixed corpus in a newly created directory and stores the
arguments, exit code, stdout and stderr of each. The recordings in this directory were made from
the packages installed by name from npm, at the versions and integrity values they state.

replay runs the same invocations against another installed command and requires the same exit
code and the same bytes on stdout and stderr. Each place a candidate may differ from a recording
is named in ACCOUNTED below with the exact relation that must then hold. Any other difference
fails, and so does a named difference that no longer occurs, so the list cannot go stale.

The corpus uses only its own rule and case files and the samples the command copies with init.
Nothing here imports the implementation.
"""
import itertools
import json
from pathlib import Path
import subprocess
import sys
import tempfile

FACT_04 = " missing hold_dependents"  # 0.4.1 requires these words on every fact line


def boolean_rules(expr, owner_a="lead", source_a="desk.a", extra=""):
    return (f"fact a from {source_a} owner {owner_a}{FACT_04}\n"
            f"fact b from desk.b owner lead{FACT_04}\n"
            f"guarantee admit when {expr}\n{extra}")


def amount_rules(expr, unit="USD_cents"):
    return f"fact amount in {unit} from order.total owner billing{FACT_04}\nguarantee refund when {expr}\n"


PLANS = ("fact paid from billing.active owner billing_ops" + FACT_04 + "\n"
         "fact grandfathered from terms.legacy owner contracts" + FACT_04 + "\n"
         "fact seat_count in seats from billing.seats owner billing_ops" + FACT_04 + "\n"
         "guarantee exports when paid and (grandfathered or seat_count {op} 10 seats)\n"
         "guarantee scheduled_export when exports\n"
         "guarantee view_records when true\n")

# Rule files in the grammar 0.4.1 reads. Each name is used as NAME.phase.
RULES = {
    "and": boolean_rules("a and b"),
    "and-reordered": boolean_rules("b and a"),
    "and-demorgan": boolean_rules("not (not a or not b)"),
    "and-unless": boolean_rules("a unless not b"),
    "and-nested": boolean_rules("both", extra="guarantee both when a and b\n"),
    "or": boolean_rules("a or b"),
    "xor": boolean_rules("(a and not b) or (not a and b)"),
    "same": boolean_rules("(a and b) or (not a and not b)"),
    "only-a": boolean_rules("a"),
    "only-b": boolean_rules("b"),
    "always": boolean_rules("true"),
    "never": boolean_rules("false"),
    "owner": boolean_rules("a and b", owner_a="successor"),
    "source": boolean_rules("a and b", source_a="desk.alt"),
    "added-never": boolean_rules("a and b", extra="guarantee archive when false\n"),
    "added-sometimes": boolean_rules("a and b", extra="guarantee archive when a\n"),
    "added-always": boolean_rules("a and b", extra="guarantee archive when true\n"),
    "renamed-fact": boolean_rules("a and b").replace("fact a from", "fact approved from").replace("when a and b", "when approved and b"),
    "typo": boolean_rules("a and bb"),
    "amount-le-100": amount_rules("amount <= 100 USD_cents"),
    "amount-lt-101": amount_rules("amount < 101 USD_cents"),
    "amount-not-gt-100": amount_rules("not (amount > 100 USD_cents)"),
    "amount-le-200": amount_rules("amount <= 200 USD_cents"),
    "amount-eq-100": amount_rules("amount = 100 USD_cents"),
    "amount-band": amount_rules("amount >= 50 USD_cents and amount < 150 USD_cents"),
    "amount-euro": amount_rules("amount <= 100 EUR_cents", unit="EUR_cents"),
    "legacy-total": "guarantee review when order_total > 5000 USD_cents\n",
    "legacy-total-declared": "fact order_total in USD_cents from order.total owner billing" + FACT_04 + "\nguarantee review when order_total > 5000 USD_cents\n",
    "legacy-total-raised": "guarantee review when order_total >= 5000 USD_cents\n",
    "plans-ge": PLANS.format(op=">="),
    "plans-gt": PLANS.format(op=">"),
    "undeclared": "guarantee save_draft when signed_in\nguarantee offer_resume when save_draft\n",
    "undeclared-never": "guarantee save_draft when false\nguarantee offer_resume when save_draft\n",
    "crlf": boolean_rules("a and b").replace("\n", "\r\n"),
    "blank-lines": "\n" + boolean_rules("a and b").replace("\n", "\n\n"),
    # Refused by every version.
    "bad-uppercase": boolean_rules("a AND b"),
    "bad-not-equal": amount_rules("amount != 100 USD_cents"),
    "bad-arithmetic": amount_rules("amount + 1 <= 100 USD_cents"),
    "bad-fact-vs-fact": amount_rules("amount <= limit"),
    "bad-no-unit": amount_rules("amount <= 100"),
    "bad-wrong-unit": amount_rules("amount <= 100 EUR_cents"),
    "bad-boolean-compared": boolean_rules("a <= 1 items"),
    "bad-quantity-bare": amount_rules("amount"),
    "bad-repeated-guarantee": boolean_rules("a and b", extra="guarantee admit when a\n"),
    "bad-repeated-fact": boolean_rules("a and b").replace("fact b from desk.b", "fact a from desk.c"),
    "bad-shared-name": boolean_rules("a and b", extra="guarantee a when b\n"),
    "bad-circular": boolean_rules("other", extra="guarantee other when admit\n"),
    "bad-open-parenthesis": boolean_rules("(a and b"),
    "bad-double-unless": boolean_rules("a unless b unless a"),
    "bad-keyword": "promise admit when a\n",
    "bad-no-guarantee": f"fact a from desk.a owner lead{FACT_04}\n",
    "bad-empty": "\n",
    "bad-reserved-name": boolean_rules("a and true").replace("guarantee admit", "guarantee when"),
    "bad-same-record": boolean_rules("a and b").replace("fact b from desk.b", "fact b from desk.a"),
    "bad-negative-threshold": "fact temp in deg from sensor.temp owner operator" + FACT_04 + "\nguarantee alarm when temp < -5 deg\n",
    # Refused by 0.4.1 and read by 0.5: these are named in ACCOUNTED.
    "later-optional-missing": boolean_rules("a and b").replace(FACT_04, ""),
    "later-note": "# who may be admitted\n" + boolean_rules("a and b"),
    "later-long-condition": boolean_rules(" or ".join(["(a and b)"] * 80)),
    "later-large-edition": boolean_rules("a and b") + "".join(f"guarantee g{i} when a or b\n" for i in range(100)) + "\n" * 9000,
}

RECORD_STATES = ("yes", "no", "absent", "other-owner", "conflict")


def boolean_records(fact, state, source=None):
    if state == "absent":
        return []
    values = (True, False) if state == "conflict" else (state != "no",)
    return [dict(subject="desk", at=3, recorded=4, source=source or f"desk.{fact}",
                 by="other" if state == "other-owner" else "lead", value=v) for v in values]


def case(records, subject="desk", at=3, as_of=5):
    return dict(subject=subject, at=at, asOf=as_of, records=records)


def amount_case(*values, by="billing", recorded=4, at=3):
    return case([dict(subject="desk", at=at, recorded=recorded, source="order.total", by=by, value=v) for v in values])


CASES = {f"pair-{a}-{b}": case(boolean_records("a", a) + boolean_records("b", b))
         for a, b in itertools.product(RECORD_STATES, repeat=2)}
CASES.update({
    "empty": case([]),
    "after-cutoff": case([dict(subject="desk", at=3, recorded=9, source="desk.a", by="lead", value=True)] + boolean_records("b", "yes")),
    "before-event": case([dict(subject="desk", at=3, recorded=2, source="desk.a", by="lead", value=True)] + boolean_records("b", "yes")),
    "other-event": case([dict(subject="desk", at=2, recorded=4, source="desk.a", by="lead", value=True)] + boolean_records("b", "yes")),
    "other-subject": case([dict(subject="else", at=3, recorded=4, source="desk.a", by="lead", value=True)] + boolean_records("b", "yes")),
    "alt-source": case(boolean_records("a", "yes", source="desk.alt") + boolean_records("b", "yes")),
    "successor": case([dict(subject="desk", at=3, recorded=4, source="desk.a", by="successor", value=True)] + boolean_records("b", "yes")),
    "undeclared-source": case(boolean_records("a", "yes") + boolean_records("b", "yes") + boolean_records("c", "yes")),
    "repeated-agreeing": case(boolean_records("a", "yes") * 2 + boolean_records("b", "yes")),
    "amount-0": amount_case(0), "amount-50": amount_case(50), "amount-100": amount_case(100), "amount-101": amount_case(101),
    "amount-149": amount_case(149), "amount-150": amount_case(150), "amount-200": amount_case(200), "amount-201": amount_case(201),
    "amount-huge": amount_case(9007199254740991),
    "amount-absent": case([]),
    "amount-conflict": amount_case(100, 101),
    "amount-agreeing": amount_case(100, 100),
    "amount-other-owner": amount_case(100, by="clerk"),
    "amount-negative": amount_case(-1),
    "amount-fraction": amount_case(100.5),
    "amount-text": amount_case("100"),
    "amount-boolean": amount_case(True),
    "boolean-as-number": case([dict(subject="desk", at=3, recorded=4, source="desk.a", by="lead", value=1)] + boolean_records("b", "yes")),
    "plans-sample": dict(subject="account_14", at=10, asOf=12, records=[
        dict(subject="account_14", at=10, recorded=10, source="billing.active", by="billing_ops", value=True),
        dict(subject="account_14", at=10, recorded=11, source="billing.seats", by="billing_ops", value=10)]),
    "total-5000": case([dict(subject="desk", at=3, recorded=4, source="order.total", by="billing", value=5000)]),
    "total-5001": case([dict(subject="desk", at=3, recorded=4, source="order.total", by="billing", value=5001)]),
    "total-0": case([dict(subject="desk", at=3, recorded=4, source="order.total", by="billing", value=0)]),
})
# Malformed cases, written as text so a repeated key or a broken document survives.
RAW_CASES = {
    "bad-not-json": '{"subject":"desk","at":3,"asOf":5,"records":[',
    "bad-array": "[]",
    "bad-no-subject": json.dumps(dict(at=3, asOf=5, records=[])),
    "bad-empty-subject": json.dumps(dict(subject="", at=3, asOf=5, records=[])),
    "bad-as-of-before-at": json.dumps(dict(subject="desk", at=5, asOf=3, records=[])),
    "bad-records-object": json.dumps(dict(subject="desk", at=3, asOf=5, records={})),
    "bad-time-text": json.dumps(dict(subject="desk", at="3", asOf=5, records=[])),
    "bad-time-fraction": json.dumps(dict(subject="desk", at=3.5, asOf=5, records=[])),
    "bad-verdict-as-case": json.dumps(dict(admit=dict(status="release"))),
    "later-unknown-case-field": json.dumps(dict(subject="desk", at=3, asOf=5, records=[], recrods=[])),
    "later-repeated-key": '{"subject":"desk","at":3,"asOf":5,"records":[],"subject":"else"}',
    "later-record-date-text": json.dumps(case([dict(subject="desk", at="2026-12-01", recorded=4, source="desk.a", by="lead", value=True)])),
    "later-record-recorded-fraction": json.dumps(case([dict(subject="desk", at=3, recorded=4.5, source="desk.a", by="lead", value=True)])),
    "later-record-extra-field": json.dumps(case([dict(subject="desk", at=3, recorded=4, source="desk.a", by="lead", value=True, note="x")])),
    "later-record-no-by": json.dumps(case([dict(subject="desk", at=3, recorded=4, source="desk.a", value=True)])),
    "later-record-null": json.dumps(case([None])),
}

COMPARISONS = [
    ("and", "and"), ("and", "and-reordered"), ("and", "and-demorgan"), ("and", "and-unless"), ("and", "and-nested"),
    ("and", "crlf"), ("and", "blank-lines"),
    ("and", "or"), ("or", "and"), ("and", "xor"), ("same", "xor"), ("xor", "same"), ("only-a", "only-b"), ("and", "only-a"),
    ("and", "always"), ("and", "never"), ("always", "never"), ("never", "always"),
    ("and", "owner"), ("owner", "and"), ("and", "source"), ("source", "owner"),
    ("and", "added-never"), ("added-never", "and"), ("and", "added-sometimes"), ("added-sometimes", "and"),
    ("and", "added-always"), ("added-always", "and"), ("added-never", "added-always"),
    ("and", "renamed-fact"), ("and", "typo"),
    ("amount-le-100", "amount-lt-101"), ("amount-le-100", "amount-not-gt-100"), ("amount-le-100", "amount-le-200"),
    ("amount-le-200", "amount-le-100"), ("amount-le-100", "amount-eq-100"), ("amount-le-100", "amount-band"),
    ("amount-le-100", "amount-euro"), ("legacy-total", "legacy-total-declared"), ("legacy-total", "legacy-total-raised"),
    ("plans-ge", "plans-gt"), ("plans-gt", "plans-ge"), ("plans-ge", "plans-ge"),
    ("undeclared", "undeclared-never"), ("undeclared-never", "undeclared"), ("and", "amount-le-100"),
] + [("and", name) for name in RULES if name.startswith(("bad-", "later-"))] + [("bad-uppercase", "and"), ("later-note", "later-note")]

DECISIONS = (
    [(rule, f"pair-{a}-{b}") for rule in ("and", "and-reordered", "or", "xor", "and-nested", "owner") for a, b in itertools.product(RECORD_STATES, repeat=2)]
    + [(rule, name) for rule in ("and", "source", "owner", "always", "never") for name in
       ("empty", "after-cutoff", "before-event", "other-event", "other-subject", "alt-source", "successor", "undeclared-source", "repeated-agreeing", "boolean-as-number")]
    + [(rule, name) for rule in ("amount-le-100", "amount-band", "amount-eq-100") for name in CASES if name.startswith("amount-")]
    + [("plans-ge", "plans-sample"), ("plans-gt", "plans-sample"), ("plans-ge", "empty")]
    + [(rule, name) for rule in ("legacy-total", "legacy-total-declared") for name in ("total-5000", "total-5001", "total-0", "empty")]
    + [("undeclared", "empty"), ("undeclared-never", "empty"), ("typo", "pair-yes-yes")]
    + [("and", name) for name in RAW_CASES]
    + [(name, "pair-yes-yes") for name in RULES if name.startswith(("bad-", "later-"))]
)

SAMPLES = ("inquiry", "plant", "course", "plans")


def invocations(grammar):
    """(id, arguments, file that keeps this invocation's stdout for later ones or None)."""
    steps = []
    for first, second in COMPARISONS:
        steps.append((f"compare {first} {second}", ["compare", first + ".phase", second + ".phase"], None))
        steps.append((f"check {first} {second}", ["check", first + ".phase", second + ".phase"], None))
    for rule, name in DECISIONS:
        steps.append((f"decide {rule} {name}", ["decide", rule + ".phase", name + ".json"], None))
    for sample in SAMPLES:
        steps.append((f"init {sample}", ["init", "w-" + sample, sample], None))
        edition = "issued" if sample == "plant" else "proposed"
        d = "w-" + sample
        steps += [
            (f"sample compare {sample}", ["compare", f"{d}/issued.phase", f"{d}/proposed.phase"], None),
            (f"sample check {sample}", ["check", f"{d}/issued.phase", f"{d}/proposed.phase"], None),
            (f"sample check same {sample}", ["check", f"{d}/issued.phase", f"{d}/issued.phase"], None),
            (f"sample decide {sample}", ["decide", f"{d}/proposed.phase", f"{d}/records.json"], None),
            (f"sample decide issued {sample}", ["decide", f"{d}/issued.phase", f"{d}/records.json"], None),
            (f"sample analyze {sample}", ["analyze", f"{d}/{edition}.phase", f"{d}/observer.phase", f"{d}/histories.json"], None),
        ]
    steps += [
        ("init default", ["init", "w-default"], None),
        ("init twice", ["init", "w-default"], None),
        ("init unknown sample", ["init", "w-unknown", "nothing"], None),
        ("init retention", ["init", "w-records", "retention"], None),
        ("retain issued", ["retain", "w-records/issued.phase", "w-records/regime.json"], None),
        ("retain revised", ["retain", "w-records/issued.phase", "w-records/regime.json", "w-records/proposed.phase"], None),
        ("challenge consistent", ["challenge", "w-records/proposed.phase", "w-records/regime.json", "w-records/trace.json"], None),
        ("challenge issued", ["challenge", "w-records/issued.phase", "w-records/regime.json", "w-records/trace.json"], None),
        ("init carry", ["init", "w-carry", "carry"], None),
        ("book old", ["book", "w-carry/old.phase", "w-carry/old.json"], "old-book.json"),
        ("book new", ["book", "w-carry/new.phase", "w-carry/new.json"], "new-book.json"),
        ("capture at issue", ["capture", "old-book.json", "w-carry/at-issue.json"], "receipt.json"),
        ("capture without records", ["capture", "old-book.json", "empty-scope.json"], None),
        ("carry", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "w-carry/at-review.json"], None),
        ("carry without records", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-empty.json"], None),
        ("carry closed desk", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-closed.json"], None),
        ("carry wrong owner", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-other.json"], None),
        ("carry conflict", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-conflict.json"], None),
        ("carry expired", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-late.json"], None),
        ("carry wrong subject", ["carry", "old-book.json", "new-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "review-subject.json"], None),
        ("carry swapped books", ["carry", "new-book.json", "old-book.json", "receipt.json", "w-carry/bridge.json", "w-carry/trust.json", "w-carry/at-review.json"], None),
        ("no command", [], None),
        ("help", ["--help"], None),
        ("version", ["--version"], None),
        ("unknown command", ["bogus"], None),
        ("compare no files", ["compare"], None),
        ("compare one file", ["compare", "and.phase"], None),
        ("compare three files", ["compare", "and.phase", "or.phase", "xor.phase"], None),
        ("decide no files", ["decide"], None),
        ("compare missing file", ["compare", "no-such.phase", "and.phase"], None),
        ("decide missing case", ["decide", "and.phase", "no-such.json"], None),
        ("compare a directory", ["compare", "and.phase", "w-default"], None),
        ("decide rules as case", ["decide", "and.phase", "and.phase"], None),
    ]
    if grammar == "0.5":
        steps += later_invocations()
    return steps


# The grammar and commands 0.5.0-rc.54 added. Recorded from rc.54 only.
LATER_RULES = {
    "plain": "fact ok from hr.ok owner hr\nguarantee go when ok\n",
    "latest": "fact ok from hr.ok owner hr latest\nguarantee go when ok\n",
    "within": "fact ok from hr.ok owner hr within 10\nguarantee go when ok\n",
    "latest-within": "fact ok from hr.ok owner hr latest within 10\nguarantee go when ok\n",
    "standing": "fact ok from hr.ok owner hr standing\nguarantee go when ok\n",
    "standing-at-event": "fact ok from hr.ok owner hr standing at event\nguarantee go when ok\n",
    "standing-within": "fact ok from hr.ok owner hr standing within 10\nguarantee go when ok\n",
    "range": "fact temp in deg range -40..85 from sensor.temp owner operator\nguarantee alarm when temp < 0 deg\n",
    "range-wider": "fact temp in deg range -40..90 from sensor.temp owner operator\nguarantee alarm when temp < 0 deg\n",
    "range-threshold": "fact temp in deg range -40..85 from sensor.temp owner operator\nguarantee alarm when temp <= 0 deg\n",
    "two-guarantees": "fact ok from hr.ok owner hr\nfact paid from till.paid owner clerk\nguarantee go when ok\nguarantee refund when ok and paid\n",
    "bad-at-event": "fact ok from hr.ok owner hr latest at event\nguarantee go when ok\n",
    "bad-within-zero": "fact ok from hr.ok owner hr within 0\nguarantee go when ok\n",
    "bad-range-order": "fact temp in deg range 5..1 from sensor.temp owner operator\nguarantee alarm when temp < 0 deg\n",
    "bad-trailing-note": "fact ok from hr.ok owner hr\nguarantee go when ok # note\n",
}


def hr(at, recorded, value, by="hr", subject="alice"):
    return dict(subject=subject, at=at, recorded=recorded, source="hr.ok", by=by, value=value)


# One history with its original dates: approved for the event at 100, re-approved, a standing
# approval effective 50, a withdrawal effective 120 that was written at 115, and a late
# correction to the period that began at 50.
HISTORY = [hr(100, 105, True), hr(100, 110, False), hr(100, 130, True), hr(50, 60, True), hr(120, 115, False), hr(50, 140, False),
           hr(100, 112, True, by="mgr"), hr(100, 108, True, subject="bob")]
LATER_CASES = {f"history-at-{at}-asof-{as_of}": dict(subject="alice", at=at, asOf=as_of, records=HISTORY)
               for at, as_of in ((100, 100), (100, 106), (100, 111), (100, 119), (100, 125), (100, 135), (100, 150), (60, 70), (120, 125), (130, 150), (40, 45))}
LATER_CASES.update({
    "temp-below": dict(subject="unit", at=1, asOf=2, records=[dict(subject="unit", at=1, recorded=1, source="sensor.temp", by="operator", value=-5)]),
    "temp-zero": dict(subject="unit", at=1, asOf=2, records=[dict(subject="unit", at=1, recorded=1, source="sensor.temp", by="operator", value=0)]),
    "temp-outside": dict(subject="unit", at=1, asOf=2, records=[dict(subject="unit", at=1, recorded=1, source="sensor.temp", by="operator", value=86)]),
    "two-released": dict(subject="alice", at=100, asOf=200, records=[hr(100, 150, True), dict(subject="alice", at=100, recorded=150, source="till.paid", by="clerk", value=True)]),
    "two-partly": dict(subject="alice", at=100, asOf=200, records=[hr(100, 150, True)]),
})


def later_invocations():
    steps = []
    for rule in ("plain", "latest", "within", "latest-within", "standing", "standing-at-event", "standing-within"):
        for name in LATER_CASES:
            if name.startswith("history-"):
                steps.append((f"decide later-{rule} {name}", ["decide", f"later-{rule}.phase", name + ".json"], None))
    for name in ("temp-below", "temp-zero", "temp-outside"):
        steps.append((f"decide range {name}", ["decide", "later-range.phase", name + ".json"], None))
    for first, second in (("plain", "latest"), ("latest", "plain"), ("plain", "standing"), ("standing", "standing-at-event"), ("plain", "within"),
                          ("within", "latest-within"), ("range", "range-wider"), ("range", "range-threshold"), ("plain", "two-guarantees"),
                          ("plain", "bad-at-event"), ("plain", "bad-within-zero"), ("range", "bad-range-order"), ("plain", "bad-trailing-note")):
        steps.append((f"compare later {first} {second}", ["compare", f"later-{first}.phase", f"later-{second}.phase"], None))
        steps.append((f"check later {first} {second}", ["check", f"later-{first}.phase", f"later-{second}.phase"], None))
    steps += [
        ("explain", ["decide", "--explain", "and.phase", "undeclared-source.json"], None),
        ("gate released", ["decide", "--gate", "go", "later-two-guarantees.phase", "two-released.json"], None),
        ("gate held", ["decide", "--gate", "refund", "later-two-guarantees.phase", "two-partly.json"], None),
        ("gate released of two", ["decide", "--gate", "go", "later-two-guarantees.phase", "two-partly.json"], None),
        ("gate undeclared", ["decide", "--gate", "nothing", "later-two-guarantees.phase", "two-partly.json"], None),
        ("gate without a name", ["decide", "--gate"], None),
        ("explain twice", ["decide", "--explain", "--explain", "and.phase", "empty.json"], None),
        ("help all", ["--help", "all"], None),
        ("solver enumerate", ["compare", "--solver", "enumerate", "and.phase", "or.phase"], None),
        ("solver diagram", ["compare", "--solver", "diagram", "and.phase", "or.phase"], None),
        ("solver unknown", ["compare", "--solver", "magic", "and.phase", "or.phase"], None),
        ("check solver diagram", ["check", "--solver", "diagram", "plans-ge.phase", "plans-gt.phase"], None),
    ]
    for sample in ("knowledge", "archive", "receiver"):
        steps.append((f"init {sample}", ["init", "w-" + sample, sample], None))
    steps += [
        ("knowledge always", ["knowledge", "w-knowledge/rules.phase", "w-knowledge/system.json", "Guest"], None),
        ("knowledge owner", ["knowledge", "w-knowledge/rules.phase", "w-knowledge/system.json", "Owner"], None),
        ("knowledge trace", ["knowledge", "w-knowledge/rules.phase", "w-knowledge/system.json", "Guest", "w-knowledge/trace.json"], None),
        ("knowledge plan", ["knowledge", "w-knowledge/rules.phase", "w-knowledge/system.json", "Guest", "--plan", "w-knowledge/demands.json"], None),
        ("archive retain", ["retain", "w-archive/rules.phase", "w-archive/model.json"], None),
        ("archive encode", ["encode", "w-archive/rules.phase", "w-archive/model.json", "w-archive/case.json"], None),
        ("archive challenge", ["challenge", "w-archive/rules.phase", "w-archive/model.json", "w-archive/trace.json"], None),
        ("retain fields", ["retain", "--fields", "w-records/proposed.phase", "w-records/regime.json"], None),
    ]
    return steps


def write_inputs(work, grammar):
    for name, text in RULES.items():
        (work / (name + ".phase")).write_text(text, newline="")
    for name, body in CASES.items():
        (work / (name + ".json")).write_text(json.dumps(body))
    for name, text in RAW_CASES.items():
        (work / (name + ".json")).write_text(text)
    review = dict(subject="scope_7", at=10, asOf=11, records=[])
    evening = dict(subject="scope_7", at=10, recorded=11, source="rota.evening", by="scheduler", value=True)
    (work / "empty-scope.json").write_text(json.dumps(dict(subject="scope_7", at=10, asOf=10, records=[])))
    (work / "review-empty.json").write_text(json.dumps(review))
    (work / "review-closed.json").write_text(json.dumps(dict(review, records=[dict(evening, value=False)])))
    (work / "review-other.json").write_text(json.dumps(dict(review, records=[dict(evening, by="other")])))
    (work / "review-conflict.json").write_text(json.dumps(dict(review, records=[evening, dict(evening, value=False)])))
    (work / "review-late.json").write_text(json.dumps(dict(review, asOf=13, records=[evening])))
    (work / "review-subject.json").write_text(json.dumps(dict(review, subject="other", records=[evening])))
    if grammar == "0.5":
        for name, text in LATER_RULES.items():
            (work / f"later-{name}.phase").write_text(text)
        for name, body in LATER_CASES.items():
            (work / (name + ".json")).write_text(json.dumps(body))


def run_corpus(cli, grammar):
    """Every invocation, in a newly created directory that is kept afterwards."""
    cli = Path(cli).resolve()
    work = Path(tempfile.mkdtemp(prefix="phaseline-established-"))
    write_inputs(work, grammar)
    results = []
    for name, arguments, keep in invocations(grammar):
        done = subprocess.run([str(cli), *arguments], cwd=work, capture_output=True, text=True, check=False)
        if keep:
            (work / keep).write_text(done.stdout)
        results.append(dict(id=name, args=arguments, exit=done.returncode, stdout=done.stdout, stderr=done.stderr))
    return work, results


def is_refusal(run):
    """The refusal path: exit 1, nothing on stdout, one JSON line on stderr with status hold and a reason."""
    if run["exit"] != 1 or run["stdout"]:
        return False
    try:
        body = json.loads(run["stderr"])
    except ValueError:
        return False
    return set(body) == {"status", "reason"} and body["status"] == "hold" and isinstance(body["reason"], str) and bool(body["reason"])


def without_need_detail(value, inside=False):
    """A copy of a result with reason and observations removed from each need it names, and from nothing else."""
    if isinstance(value, list):
        return [without_need_detail(item, inside) for item in value]
    if isinstance(value, dict):
        return {k: without_need_detail(v, k == "needs") for k, v in value.items() if not (inside and k in ("reason", "observations"))}
    return value


def same_bytes(old, new):
    return (old["exit"], old["stdout"], old["stderr"]) == (new["exit"], new["stdout"], new["stderr"])


# Relations a named difference must satisfy.
def refusal_reworded(old, new):
    "Both refuse. Only the wording of the reason differs."
    return is_refusal(old) and is_refusal(new) and old["stderr"] != new["stderr"]


def now_refused(old, new):
    "The recording answered; the candidate refuses by name instead of reading a broken input as missing."
    return old["exit"] == 0 and not old["stderr"] and is_refusal(new)


def now_read(old, new):
    "The recording refused; the candidate reads the input and answers."
    return is_refusal(old) and new["exit"] in (0, 2) and not new["stderr"] and bool(new["stdout"])


def need_explained(old, new):
    "The same exit code and the same result once reason and observations are removed from each need."
    if old["exit"] != new["exit"] or old["stderr"] != new["stderr"] or old["stdout"] == new["stdout"]:
        return False
    try:
        return json.loads(old["stdout"]) == without_need_detail(json.loads(new["stdout"]))
    except ValueError:
        return False


def version_text(old, new):
    "Both print one version line and exit 0."
    return old["exit"] == new["exit"] == 0 and not old["stderr"] and not new["stderr"] and old["stdout"] != new["stdout"] and \
        all(text.endswith("\n") and text.count("\n") == 1 for text in (old["stdout"], new["stdout"]))


def help_text(old, new):
    "Both print help on stdout and exit 0, and both list compare, check and decide."
    return old["exit"] == new["exit"] == 0 and not old["stderr"] and not new["stderr"] and old["stdout"] != new["stdout"] and \
        all("phaseline " + word in text for text in (old["stdout"], new["stdout"]) for word in ("compare", "check", "decide"))


# What may differ from each recording. Every entry lists the invocations by id, the relation that must
# hold for each of them, and what a consumer needs to know. The lists were derived from the recordings:
# 510 invocations on 0.4.1, of which 378 print the same bytes, and 639 on 0.5.0-rc.54, of which 631 do.
ACCOUNTED = {
    "0.4.1": [
        (["version"], version_text, "The version."),
        (["help", "no command"], help_text, "--help lists the everyday commands; --help all lists every command."),
        ([
            "compare and bad-uppercase", "check and bad-uppercase", "compare and bad-not-equal",
            "check and bad-not-equal", "compare and bad-arithmetic", "check and bad-arithmetic",
            "compare and bad-fact-vs-fact", "check and bad-fact-vs-fact", "compare and bad-no-unit",
            "check and bad-no-unit", "compare and bad-repeated-guarantee", "check and bad-repeated-guarantee",
            "compare and bad-keyword", "check and bad-keyword", "compare and bad-empty", "check and bad-empty",
            "compare and bad-negative-threshold", "check and bad-negative-threshold", "compare bad-uppercase and",
            "check bad-uppercase and", "decide and bad-not-json", "decide and bad-array", "decide and bad-no-subject",
            "decide and bad-empty-subject", "decide and bad-as-of-before-at", "decide and bad-records-object",
            "decide and bad-time-text", "decide and bad-time-fraction", "decide and bad-verdict-as-case",
            "decide bad-uppercase pair-yes-yes", "decide bad-not-equal pair-yes-yes",
            "decide bad-arithmetic pair-yes-yes", "decide bad-fact-vs-fact pair-yes-yes",
            "decide bad-no-unit pair-yes-yes", "decide bad-repeated-guarantee pair-yes-yes",
            "decide bad-keyword pair-yes-yes", "decide bad-empty pair-yes-yes",
            "decide bad-negative-threshold pair-yes-yes", "init unknown sample", "unknown command", "compare no files",
            "compare one file", "compare three files", "decide no files", "compare missing file", "decide missing case",
            "compare a directory", "decide rules as case",
        ], refusal_reworded,
         "A refusal says more precisely what is wrong. Exit 1, an empty stdout and status hold on stderr are unchanged. "
         "Do not match on the reason text. 44 other refusals in this corpus print the same bytes as 0.4.1."),
        ([
            "compare and later-optional-missing", "check and later-optional-missing", "compare and later-note",
            "check and later-note", "compare and later-long-condition", "check and later-long-condition",
            "compare and later-large-edition", "check and later-large-edition", "compare later-note later-note",
            "check later-note later-note", "decide later-optional-missing pair-yes-yes",
            "decide later-note pair-yes-yes", "decide later-long-condition pair-yes-yes",
            "decide later-large-edition pair-yes-yes",
        ], now_read,
         "Read now, refused by 0.4.1: a fact line without \"missing hold_dependents\", a # note line, a condition "
         "past 256 words and a rule file past 10,000 characters."),
        ([
            "decide and later-unknown-case-field", "decide and later-repeated-key", "decide and later-record-date-text",
            "decide and later-record-recorded-fraction", "decide and later-record-extra-field",
            "decide and later-record-no-by", "decide and later-record-null",
        ], now_refused,
         "Changed behavior. A case with an unknown or repeated field, and a record with a date string, a fraction, "
         "another field, a missing field or no object, is refused with exit 1 and named. 0.4.1 skipped it and held."),
        ([
            "decide and pair-yes-conflict", "decide and pair-absent-conflict", "decide and pair-other-owner-conflict",
            "decide and pair-conflict-yes", "decide and pair-conflict-absent", "decide and pair-conflict-other-owner",
            "decide and pair-conflict-conflict", "decide and-reordered pair-yes-conflict",
            "decide and-reordered pair-absent-conflict", "decide and-reordered pair-other-owner-conflict",
            "decide and-reordered pair-conflict-yes", "decide and-reordered pair-conflict-absent",
            "decide and-reordered pair-conflict-other-owner", "decide and-reordered pair-conflict-conflict",
            "decide or pair-no-conflict", "decide or pair-absent-conflict", "decide or pair-other-owner-conflict",
            "decide or pair-conflict-no", "decide or pair-conflict-absent", "decide or pair-conflict-other-owner",
            "decide or pair-conflict-conflict", "decide xor pair-yes-conflict", "decide xor pair-no-conflict",
            "decide xor pair-absent-conflict", "decide xor pair-other-owner-conflict", "decide xor pair-conflict-yes",
            "decide xor pair-conflict-no", "decide xor pair-conflict-absent", "decide xor pair-conflict-other-owner",
            "decide xor pair-conflict-conflict", "decide and-nested pair-yes-conflict",
            "decide and-nested pair-absent-conflict", "decide and-nested pair-other-owner-conflict",
            "decide and-nested pair-conflict-yes", "decide and-nested pair-conflict-absent",
            "decide and-nested pair-conflict-other-owner", "decide and-nested pair-conflict-conflict",
            "decide owner pair-yes-conflict", "decide owner pair-no-conflict", "decide owner pair-absent-conflict",
            "decide owner pair-other-owner-conflict", "decide owner pair-conflict-conflict",
            "decide and boolean-as-number", "decide amount-le-100 amount-conflict",
            "decide amount-le-100 amount-negative", "decide amount-le-100 amount-fraction",
            "decide amount-le-100 amount-text", "decide amount-le-100 amount-boolean",
            "decide amount-band amount-conflict", "decide amount-band amount-negative",
            "decide amount-band amount-fraction", "decide amount-band amount-text", "decide amount-band amount-boolean",
            "decide amount-eq-100 amount-conflict", "decide amount-eq-100 amount-negative",
            "decide amount-eq-100 amount-fraction", "decide amount-eq-100 amount-text",
            "decide amount-eq-100 amount-boolean", "decide legacy-total-declared total-0", "carry conflict",
        ], need_explained,
         "A need says why the supplied records did not settle the fact: conflicting_evidence with the two records, or "
         "invalid_evidence. 0.4.1 named the fact, source and owner only. The status and the facts named are unchanged."),
    ],
    "0.5.0-rc.54": [
        (["version"], version_text, "The version."),
        (["help", "no command", "help all"], help_text, "Help gains the compare --directions line."),
        (["compare no files", "compare one file", "compare three files"], refusal_reworded,
         "The usage shown for a mistaken compare gains the --directions line."),
        (["carry conflict"], need_explained,
         "A carry hold on conflicting records says so and shows the two records, as decide already did."),
    ],
}


def accounted_for(version, name):
    for ids, relation, note in ACCOUNTED.get(version, []):
        if name in ids:
            return ids[0], relation, note
    return None


def replay(cli, recorded_path):
    recorded = json.loads(Path(recorded_path).read_text())
    version, grammar = recorded["version"], recorded["grammar"]
    work, results = run_corpus(cli, grammar)
    assert [r["id"] for r in results] == [r["id"] for r in recorded["invocations"]], "the corpus changed since this recording was made"
    identical, differences, failures = 0, {}, []
    for old, new in zip(recorded["invocations"], results):
        assert old["args"] == new["args"], old["id"]
        entry = accounted_for(version, old["id"])
        if same_bytes(old, new):
            if entry:
                failures.append((old["id"], "is listed as a difference from " + version + " but prints the same bytes", old, new))
            identical += 1
            continue
        if not entry:
            failures.append((old["id"], "differs from " + version + " and is not accounted for", old, new))
            continue
        pattern, relation, note = entry
        if not relation(old, new):
            failures.append((old["id"], "differs from " + version + " but not in the accounted way: " + relation.__doc__, old, new))
            continue
        differences[relation.__name__] = differences.get(relation.__name__, 0) + 1
    known = {r["id"] for r in results}
    for ids, _, _ in ACCOUNTED.get(version, []):
        for name in ids:
            if name not in known:
                failures.append((name, "is listed as a difference from " + version + " but is not an invocation of the corpus", None, None))
    for name, problem, old, new in failures[:12]:
        print(f"FAILED {name}: {problem}", file=sys.stderr)
        for label, run in (("recorded ", old), ("candidate", new)):
            if run:
                print(f"  {label} exit {run['exit']} stdout {run['stdout'][:400]!r} stderr {run['stderr'][:400]!r}", file=sys.stderr)
    print(json.dumps(dict(recorded_version=version, candidate=next(r["stdout"].strip() for r in results if r["id"] == "version"),
                          invocations=len(results), identical=identical, accounted=differences,
                          unaccounted=len(failures), work_directory=str(work)), sort_keys=True), flush=True)
    return failures, differences


def main(arguments):
    if len(arguments) >= 3 and arguments[0] == "record":
        grammar = arguments[arguments.index("--grammar") + 1] if "--grammar" in arguments else "0.4"
        work, results = run_corpus(arguments[1], grammar)
        version = next(r["stdout"].strip() for r in results if r["id"] == "version")
        Path(arguments[2]).write_text(json.dumps(dict(version=version, grammar=grammar, invocations=results), indent=0, sort_keys=True) + "\n")
        print(json.dumps(dict(recorded=version, grammar=grammar, invocations=len(results), work_directory=str(work))))
        return 0
    if len(arguments) == 3 and arguments[0] == "replay":
        failures, _ = replay(arguments[1], arguments[2])
        return 1 if failures else 0
    print(__doc__, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
