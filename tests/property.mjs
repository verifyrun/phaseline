// Property tests with fast-check. They check decide against a reference written
// from the README, and that malformed input is refused rather than read as missing.
import fc from "fast-check";
import assert from "node:assert/strict";
import {decide} from "../index.mjs";

const owners = fc.constantFrom("hr", "mgr");
const sources = fc.constantFrom("hr.ok", "hr.other");
const record = fc.record({
  subject: fc.constantFrom("s", "t"), at: fc.nat(1000), recorded: fc.nat(1000),
  source: sources, by: owners, value: fc.boolean(),
});
const mode = fc.constantFrom("", " standing", " standing at event", " latest");

// What the README says each mode reads.
function reference(records, packet, mode, within) {
  const standing = mode.startsWith(" standing"), atEvent = mode === " standing at event";
  let rows = records.filter(r => r.subject === packet.subject && r.source === "hr.ok" && r.by === "hr" &&
    r.recorded <= packet.asOf && (standing ? r.at <= (atEvent ? packet.at : packet.asOf)
                                           : r.at === packet.at && r.recorded >= packet.at));
  if (standing && rows.length) { const effective = Math.max(...rows.map(r => r.at)); rows = rows.filter(r => r.at === effective); }
  if (within !== undefined && rows.length) { rows = rows.filter(r => packet.asOf - r.recorded <= within); if (!rows.length) return "hold"; }
  if (rows.length && (standing || mode === " latest")) { const last = Math.max(...rows.map(r => r.recorded)); rows = rows.filter(r => r.recorded === last); }
  if (!rows.length || new Set(rows.map(r => r.value)).size > 1) return "hold";
  return rows[0].value ? "release" : "withhold";
}

fc.assert(fc.property(fc.array(record, {maxLength: 6}), fc.nat(1000), fc.nat(1000), mode,
  fc.option(fc.integer({min: 1, max: 400}), {nil: undefined}),
  (records, at, span, mode, within) => {
    const packet = {subject: "s", at, asOf: at + span, records};
    const rule = `fact ok from hr.ok owner hr${mode}${within === undefined ? "" : " within " + within}\nguarantee go when ok\n`;
    assert.equal(decide(rule, packet).go.status, reference(records, packet, mode, within));
  }), {numRuns: 5000, seed: 20261125});

// Any non-whole time or unknown field in a record is refused, never treated as missing.
fc.assert(fc.property(record, fc.oneof(
    fc.record({key: fc.constantFrom("at", "recorded"), value: fc.oneof(fc.string(), fc.double({noInteger: true}), fc.constant(null))}),
    fc.record({key: fc.string({minLength: 1}).filter(k => !["subject","at","recorded","source","by","value","__proto__"].includes(k)), value: fc.jsonValue()})),
  (base, {key, value}) => {
    const broken = {...base, [key]: value};
    assert.throws(() => decide("fact ok from hr.ok owner hr\nguarantee go when ok\n", {subject: "s", at: 0, asOf: 1000, records: [broken]}));
  }), {numRuns: 2000, seed: 20261125});

// Relations between values: constraints, a fact against a fact, the sum of two facts.
// decide is checked against the reading rules of the README written out again here, with
// no part of the checker's own reader: which records count for each fact, then every way
// of filling the facts left unsettled. A release must hold for every such way.
const flags = ["a", "b"], amounts = ["x", "y", "z"], top = 3;
const cmp = (l, o, r) => o === "<" ? l < r : o === "<=" ? l <= r : o === "=" ? l === r : o === ">=" ? l >= r : l > r;
const op = fc.constantFrom("<", "<=", "=", ">=", ">");
const some = n => fc.shuffledSubarray(amounts, {minLength: n, maxLength: n});
const atom = fc.oneof(
  fc.constantFrom(...flags).map(f => ({text: f, test: v => v[f]})),
  fc.tuple(fc.constantFrom(...amounts), op, fc.integer({min: -1, max: top + 1})).map(([n, o, k]) => ({text: `${n} ${o} ${k} u`, test: v => cmp(v[n], o, k)})),
  fc.tuple(some(2), op).map(([[p, q], o]) => ({text: `${p} ${o} ${q}`, test: v => cmp(v[p], o, v[q])})),
  fc.tuple(some(2), op, fc.integer({min: -1, max: 2 * top + 1})).map(([[p, q], o, k]) => ({text: `${p} + ${q} ${o} ${k} u`, test: v => cmp(v[p] + v[q], o, k)})),
  fc.tuple(some(3), op).map(([[p, q, r], o]) => ({text: `${p} + ${q} ${o} ${r}`, test: v => cmp(v[p] + v[q], o, v[r])})));
const condition = fc.letrec(tie => ({node: fc.oneof({depthSize: "small", withCrossShrink: true}, atom,
  tie("node").map(n => ({text: `not (${n.text})`, test: v => !n.test(v)})),
  fc.tuple(tie("node"), fc.constantFrom("and", "or", "implies", "unless"), tie("node")).map(([l, word, r]) => ({text: `(${l.text} ${word} ${r.text})`,
    test: word === "and" ? v => l.test(v) && r.test(v) : word === "or" ? v => l.test(v) || r.test(v)
      : word === "implies" ? v => !l.test(v) || r.test(v) : v => l.test(v) && !r.test(v)})))})).node;
const reading = fc.record({mode, within: fc.option(fc.integer({min: 1, max: 40}), {nil: undefined})});
const entry = fc.record({
  subject: fc.constantFrom("s", "s", "s", "t"), at: fc.nat(60), recorded: fc.nat(60),
  source: fc.constantFrom(...[...flags, ...amounts].map(f => "src." + f), "src.other"), by: fc.constantFrom("o", "o", "o", "p"),
  value: fc.oneof(fc.boolean(), fc.integer({min: -1, max: top + 1})),
});
// Which records count for one fact, by the README: the declared owner, this subject, written
// by the review; the request's own event unless standing; then the newest period, the age
// limit, and the latest writing. No record, a value of the wrong kind or out of range, or
// two values that disagree leave the fact unsettled.
function settled(fact, {mode, within}, records, packet) {
  const standing = mode.startsWith(" standing"), atEvent = mode === " standing at event";
  let rows = records.filter(r => r.subject === packet.subject && r.source === "src." + fact && r.by === "o" && r.recorded <= packet.asOf &&
    (standing ? r.at <= (atEvent ? packet.at : packet.asOf) : r.at === packet.at && r.recorded >= packet.at));
  if (standing && rows.length) { const effective = Math.max(...rows.map(r => r.at)); rows = rows.filter(r => r.at === effective); }
  if (within !== undefined) rows = rows.filter(r => packet.asOf - r.recorded <= within);
  if (rows.length && (standing || mode === " latest")) { const last = Math.max(...rows.map(r => r.recorded)); rows = rows.filter(r => r.recorded === last); }
  const fits = value => flags.includes(fact) ? typeof value === "boolean" : Number.isInteger(value) && value >= 0 && value <= top;
  if (!rows.length || !rows.every(r => fits(r.value)) || new Set(rows.map(r => r.value)).size > 1) return undefined;
  return rows[0].value;
}
let everyCase = [{}];
for (const f of flags) everyCase = everyCase.flatMap(v => [{...v, [f]: false}, {...v, [f]: true}]);
for (const n of amounts) everyCase = everyCase.flatMap(v => Array.from({length: top + 1}, (_, x) => ({...v, [n]: x})));
const tallies = {release: 0, withhold: 0, hold: 0, contradicted: 0};
fc.assert(fc.property(condition, fc.array(condition, {maxLength: 2}), fc.array(reading, {minLength: 5, maxLength: 5}),
  fc.array(entry, {maxLength: 12}), fc.nat(40), fc.nat(20),
  (rule, constraints, readings, records, at, span) => {
    const packet = {subject: "s", at, asOf: at + span, records}, names = [...flags, ...amounts];
    const text = names.map((f, i) => `fact ${f}${flags.includes(f) ? "" : ` in u range 0..${top}`} from src.${f} owner o${readings[i].mode}${readings[i].within === undefined ? "" : " within " + readings[i].within}`).join("\n") +
      "\n" + constraints.map((c, i) => `constraint c${i} requires ${c.text}`).join("\n") + `\nguarantee go when ${rule.text}\n`;
    const known = {};
    names.forEach((f, i) => { const value = settled(f, readings[i], records, packet); if (value !== undefined) known[f] = value; });
    const ways = facts => everyCase.filter(v => Object.keys(facts).every(f => v[f] === facts[f]));
    // Records that contradict a constraint settle none of the facts it names. A constraint
    // never fills in a fact that has no record.
    const first = ways(known), unsettled = new Set();
    constraints.forEach(c => { if (!first.some(c.test)) for (const f of names) if (c.text.split(/[^a-z]+/).includes(f)) unsettled.add(f); });
    if (unsettled.size) tallies.contradicted++;
    const kept = Object.fromEntries(Object.entries(known).filter(([f]) => !unsettled.has(f)));
    const answers = new Set(ways(kept).map(rule.test));
    const expected = answers.size === 2 ? "hold" : answers.has(true) ? "release" : "withhold";
    const got = decide(text, packet).go;
    // Never a release while some way of filling an unsettled fact fails the rule.
    assert.ok(!(got.status === "release" && answers.has(false)), text);
    assert.equal(got.status, expected, text);
    for (const need of got.needs ?? []) assert.ok(!(need.fact in kept), text);
    tallies[expected]++;
  }), {numRuns: 4000, seed: 20261224});
assert.ok(Math.min(tallies.release, tallies.withhold, tallies.hold) > 300 && tallies.contradicted > 100, JSON.stringify(tallies));

console.log("property tests passed: 11,000 generated cases");
