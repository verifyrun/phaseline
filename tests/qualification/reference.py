"""An independent reader for Phaseline rule files and cases, written from the public documentation.

It shares no code with the package. It reads the documented rule grammar, evaluates a condition on a
complete input, works out what a case's records establish under each documented way of selecting
records, and decides a guarantee by trying every value the records leave open. Comparing two rule
files means deciding both on every input that could tell them apart.

Quantities are whole numbers. A comparison with a threshold has the same answer on every number
between two neighbouring thresholds, so it is enough to try the ends of the declared range and the
numbers just below, at and just above each threshold; counts weight each such stretch by its length.
"""
from itertools import product
import re

DEFAULT_RANGE = (0, 2 ** 53 - 1)
LEGACY = {"order_total": ("USD_cents", (1, 999_999_999))}  # read without a fact line by editions older than 0.5
NAME = r"[a-z][a-z0-9_]{0,39}"
FACT = re.compile(
    rf"fact ({NAME})(?: in ([A-Za-z][A-Za-z0-9_]{{0,39}})(?: range (-?\d+)\.\.(-?\d+))?)? from ({NAME})\.({NAME}) owner ({NAME})"
    r"(?: missing hold_dependents)?(?: (latest|standing)( at event)?)?(?: within (\d+))?")
GUARANTEE = re.compile(rf"guarantee ({NAME}) when (.+)")
TOKEN = re.compile(r"\s*(>=|<=|[()=<>]|[A-Za-z_][A-Za-z_0-9]*|-?[0-9]+)")
RESERVED = {"true", "false", "when", "unless", "or", "and", "not", "fact", "guarantee"}


class Refused(Exception):
    """The reference does not read this text. A refusal by the package is expected too."""


class Fact:
    def __init__(self, name, unit, limits, source, owner, mode, at_event, within):
        self.name, self.unit, self.source, self.owner = name, unit, source, owner
        self.mode, self.at_event, self.within = mode, at_event, within
        self.limits = limits

    def binding(self):
        """The declared evidence binding, in the form compare reports it."""
        shown = {"source": self.source, "owner": self.owner}
        if self.unit:
            shown["unit"] = self.unit
        if self.limits:
            shown["range"] = list(self.limits)
        if self.mode:
            shown[self.mode] = True
        if self.at_event:
            shown["atEvent"] = True
        if self.within is not None:
            shown["within"] = self.within
        return shown


class Edition:
    def __init__(self, text):
        self.facts, self.rules = {}, {}
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            fact, rule = FACT.fullmatch(line), GUARANTEE.fullmatch(line)
            if fact:
                name, unit, low, high, record, field, owner, mode, at_event, within = fact.groups()
                if name in self.facts or RESERVED & {name, record, field, owner} or (at_event and mode != "standing"):
                    raise Refused(line)
                limits = (int(low), int(high)) if low is not None else None
                if limits and limits[0] > limits[1]:
                    raise Refused(line)
                if within is not None and int(within) < 1:
                    raise Refused(line)
                self.facts[name] = Fact(name, unit, limits, f"{record}.{field}", owner, mode, bool(at_event), int(within) if within is not None else None)
            elif rule and rule[1] not in self.rules and rule[1] not in RESERVED:
                self.rules[rule[1]] = parse(rule[2])
            else:
                raise Refused(line)
        if not self.rules or set(self.rules) & set(self.facts):
            raise Refused("no guarantee, or a name used for both a fact and a guarantee")
        if len({(fact.source, fact.owner) for fact in self.facts.values()}) != len(self.facts):
            raise Refused("one record and owner named by two facts")
        for name in self.rules:
            self.reads(name)  # refuses a circular reference and a unit that does not match

    def mentioned(self):
        """Every fact the edition declares or reads."""
        return set(self.facts) | {fact for name in self.rules for fact in self.reads(name)}

    def unit(self, name):
        if name in self.facts:
            return self.facts[name].unit
        return LEGACY[name][0] if name in LEGACY else None

    def limits(self, name):
        fact = self.facts.get(name)
        if fact and fact.limits:
            return fact.limits
        if name in LEGACY and (not fact or fact.unit == LEGACY[name][0]):
            return LEGACY[name][1]
        return DEFAULT_RANGE

    def reads(self, name, active=()):
        """The facts a guarantee reads, with the thresholds each is compared with."""
        if name in active:
            raise Refused("circular reference at " + name)
        found = {}

        def visit(node):
            kind = node[0]
            if kind == "name":
                if node[1] in self.rules:
                    for fact, cuts in self.reads(node[1], active + (name,)).items():
                        found.setdefault(fact, set()).update(cuts)
                elif self.unit(node[1]):
                    raise Refused("a quantity used as yes/no: " + node[1])
                else:
                    found.setdefault(node[1], set())
            elif kind == "compare":
                _, fact, _, amount, unit = node
                if fact in self.rules or self.unit(fact) != unit:
                    raise Refused("unit does not match the declaration of " + fact)
                declared = self.facts.get(fact)
                if not (declared and declared.limits) and not 0 <= amount <= self.limits(fact)[1]:
                    raise Refused("without a declared range a threshold lies between 0 and the largest supported amount")
                found.setdefault(fact, set()).add(amount)
            else:
                for child in node[1:]:
                    if isinstance(child, tuple):
                        visit(child)
        visit(self.rules[name])
        return found

    def answer(self, name, values):
        """True or False for one guarantee on a complete input. An undeclared guarantee releases nothing."""
        if name not in self.rules:
            return False

        def value(node):
            kind = node[0]
            if kind == "literal":
                return node[1]
            if kind == "not":
                return not value(node[1])
            if kind == "and":
                return value(node[1]) and value(node[2])
            if kind == "or":
                return value(node[1]) or value(node[2])
            if kind == "name":
                return self.answer(node[1], values) if node[1] in self.rules else values[node[1]]
            _, fact, operator, amount, _ = node
            held = values[fact]
            return {"<": held < amount, "<=": held <= amount, ">": held > amount, ">=": held >= amount, "=": held == amount}[operator]
        return value(self.rules[name])


def parse(text):
    tokens, at = [], 0
    while at < len(text):
        found = TOKEN.match(text, at)
        if not found:
            if text[at:].strip():
                raise Refused("unreadable condition: " + text[at:])
            break
        tokens.append(found[1])
        at = found.end()
    place = [0]

    def peek():
        return tokens[place[0]] if place[0] < len(tokens) else None

    def take(word=None):
        token = peek()
        if token is None or (word is not None and token != word):
            raise Refused("unexpected end or word in condition: " + text)
        place[0] += 1
        return token

    def atom():
        token = take()
        if token == "not":
            return ("not", atom())
        if token == "(":
            inner = condition()
            take(")")
            return inner
        if token in ("true", "false"):
            return ("literal", token == "true")
        if not re.fullmatch(NAME, token) or token in RESERVED:
            raise Refused("not a name: " + token)
        if peek() in ("<", "<=", ">", ">=", "="):
            operator, amount, unit = take(), take(), take()
            if not re.fullmatch(r"-?[0-9]+", amount) or not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,39}", unit):
                raise Refused("a comparison needs a whole number and a unit")
            return ("compare", token, operator, int(amount), unit)
        return ("name", token)

    def joined(part, word):
        node = part()
        while peek() == word:
            take()
            node = (word, node, part())
        return node

    def condition():
        node = joined(lambda: joined(atom, "and"), "or")
        if peek() == "unless":
            take()
            node = ("and", node, ("not", joined(lambda: joined(atom, "and"), "or")))
        return node

    tree = condition()
    if place[0] != len(tokens):
        raise Refused("words left over in condition: " + text)
    return tree


def stretches(editions, fact, cuts):
    """Whole-number stretches on which every comparison of this fact keeps one answer: (first number, how many)."""
    typed = next(e for e in editions if e.unit(fact))
    low, high = typed.limits(fact)
    starts = sorted({low} | {c for cut in cuts for c in (cut, cut + 1) if low < c <= high})
    return [(start, (starts[i + 1] if i + 1 < len(starts) else high + 1) - start) for i, start in enumerate(starts)]


def domain(editions, guarantee):
    """Every input that can tell the editions apart on one guarantee: a list of (values, weight)."""
    reads = {}
    for edition in editions:
        if guarantee in edition.rules:
            for fact, cuts in edition.reads(guarantee).items():
                reads.setdefault(fact, set()).update(cuts)
    facts = sorted(reads)
    axes = []
    for fact in facts:
        if any(e.unit(fact) for e in editions):
            axes.append(stretches(editions, fact, reads[fact]))
        else:
            axes.append([(False, 1), (True, 1)])
    inputs = []
    for combination in product(*axes):
        weight = 1
        for _, size in combination:
            weight *= size
        inputs.append((dict(zip(facts, (value for value, _ in combination))), weight))
    return facts, inputs


def compare(old_text, new_text):
    """What the edit changes, guarantee by guarantee, and which declared evidence bindings differ."""
    old, new = Edition(old_text), Edition(new_text)
    for fact in old.mentioned() & new.mentioned():
        if old.unit(fact) != new.unit(fact) or (old.unit(fact) and old.limits(fact) != new.limits(fact)):
            raise Refused("unit or range of " + fact + " changed without a migration")
    sources = {}
    for edition in (old, new):
        for fact in edition.facts.values():
            key = (fact.source, fact.owner)
            if sources.setdefault(key, fact.name) != fact.name:
                raise Refused("the same record names two facts")
    report = {}
    for guarantee in list(old.rules) + [g for g in new.rules if g not in old.rules]:
        facts, inputs = domain((old, new), guarantee)
        lost = [(v, w) for v, w in inputs if old.answer(guarantee, v) and not new.answer(guarantee, v)]
        gained = [(v, w) for v, w in inputs if new.answer(guarantee, v) and not old.answer(guarantee, v)]
        kind = "changed" if guarantee in old.rules and guarantee in new.rules else "added" if guarantee in new.rules else "withdrawn"
        if lost or gained or kind != "changed":
            report[guarantee] = dict(kind=kind, facts=facts, inputs=sum(w for _, w in inputs), lost=lost, gained=gained)
    bindings = {}
    for fact in sorted(set(old.facts) | set(new.facts)):
        before = old.facts[fact].binding() if fact in old.facts else None
        after = new.facts[fact].binding() if fact in new.facts else None
        if before != after:
            bindings[fact] = (before, after)
    return dict(status="review" if report or bindings else "preserved", guarantees=report, bindings=bindings, old=old, new=new)


def established(fact, case):
    """What the case's records establish for one fact: ("known", value) or ("open", reason)."""
    rows = [r for r in case["records"]
            if r["subject"] == case["subject"] and r["source"] == fact.source and r["by"] == fact.owner and r["recorded"] <= case["asOf"]]
    if fact.mode == "standing":
        # at is when the approval takes effect. Plain standing asks what is in force at the review;
        # "at event" asks what was in force at the request, reading every record written by the review.
        rows = [r for r in rows if r["at"] <= (case["at"] if fact.at_event else case["asOf"])]
        if rows:
            newest = max(r["at"] for r in rows)
            rows = [r for r in rows if r["at"] == newest]
    else:
        rows = [r for r in rows if r["at"] == case["at"] and r["recorded"] >= case["at"]]
    if fact.within is not None and rows:
        rows = [r for r in rows if case["asOf"] - r["recorded"] <= fact.within]
        if not rows:
            return ("open", "expired_evidence")
    if fact.mode in ("latest", "standing") and rows:
        last = max(r["recorded"] for r in rows)
        rows = [r for r in rows if r["recorded"] == last]
    if not rows:
        return ("open", None)
    return ("known", rows[0]["value"]) if all(valid(fact, r["value"]) for r in rows) and len({repr(r["value"]) for r in rows}) == 1 \
        else ("open", "conflicting_evidence" if all(valid(fact, r["value"]) for r in rows) else "invalid_evidence")


def valid(fact, value, limits=None):
    if not fact.unit:
        return isinstance(value, bool)
    low, high = limits or fact.limits or (LEGACY[fact.name][1] if fact.name in LEGACY and fact.unit == LEGACY[fact.name][0] else DEFAULT_RANGE)
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def decide(text, case):
    """Each guarantee: release, withhold or hold, and for a hold the facts that still decide it."""
    edition = Edition(text)
    actions = {}
    for guarantee in edition.rules:
        reads = edition.reads(guarantee)
        for fact in reads:
            if fact not in edition.facts:
                raise Refused("no evidence source declared for " + fact)
        known, open_facts, reasons = {}, [], {}
        for fact in sorted(reads):
            state, detail = established(edition.facts[fact], case)
            if state == "known":
                known[fact] = detail
            else:
                open_facts.append(fact)
                reasons[fact] = detail
        axes = []
        for fact in open_facts:
            axes.append([start for start, _ in stretches((edition,), fact, reads[fact])] if edition.unit(fact) else [False, True])
        answers = {}
        for combination in product(*axes):
            answers[combination] = edition.answer(guarantee, {**known, **dict(zip(open_facts, combination))})
        outcomes = set(answers.values())
        if outcomes == {True}:
            actions[guarantee] = dict(status="release")
        elif outcomes == {False}:
            actions[guarantee] = dict(status="withhold")
        else:
            # A fact still decides the guarantee when changing it alone changes the answer somewhere.
            needed = [fact for i, fact in enumerate(open_facts)
                      if any(answers[c] != answers[c[:i] + (other,) + c[i + 1:]] for c in answers for other in axes[i])]
            actions[guarantee] = dict(status="hold", needs={fact: reasons[fact] for fact in needed})
    return actions
