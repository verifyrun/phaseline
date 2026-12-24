// Every hold says why it is held, and the reason can be checked from the case alone.
// A fact with no usable record is one of three things: nothing was offered, something was offered
// by someone other than the declared owner, or the owner's record cannot be read at this review.
// decide(..., {witness:true}) also gives two ways of filling the open facts that decide differently.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {decide} from "./index.mjs";

// The four smallest cases. One rule, one fact, one subject, an event at 100 reviewed at 200.
const rules = "fact approved from hr.approval owner hr\nguarantee ship when approved";
const record = (changes = {}) => ({subject: "alice", at: 100, recorded: 150, source: "hr.approval", by: "hr", value: true, ...changes});
const review = records => ({subject: "alice", at: 100, asOf: 200, records});
const plain = {fact: "approved", source: "hr.approval", owner: "hr"};
const held = records => {
  const {ship} = decide(rules, review(records));
  assert.equal(ship.status, "hold");
  assert.equal(ship.needs.length, 1);
  return ship.needs[0];
};

// 1. Nothing offered: the ordinary request for the fact, its source and its owner.
assert.deepEqual(held([]), plain);
// 2. Two records from the owner that disagree.
assert.deepEqual(held([record(), record({value: false})]), {...plain, reason: "conflicting_evidence",
  observations: [{recorded: 150, value: false}, {recorded: 150, value: true}]});
// 3. A record from the declared source, signed by someone who is not its owner.
assert.deepEqual(held([record({by: "mallory"})]), {...plain, reason: "wrong_owner_evidence",
  setAside: [{by: "mallory", at: 100, recorded: 150, why: "wrong_owner"}]});
// 4. The owner's record, written after the review time.
assert.deepEqual(held([record({recorded: 250})]), {...plain, reason: "untimely_evidence",
  setAside: [{by: "hr", at: 100, recorded: 250, why: "recorded_after_review"}]});
// The same four give four different answers.
assert.equal(new Set([[], [record(), record({value: false})], [record({by: "mallory"})], [record({recorded: 250})]]
  .map(records => JSON.stringify(held(records)))).size, 4);

// A record written before the event it claims to be about is also the owner's and also unreadable.
assert.deepEqual(held([record({recorded: 50})]), {...plain, reason: "untimely_evidence",
  setAside: [{by: "hr", at: 100, recorded: 50, why: "recorded_before_event"}]});
// The owner's unreadable record outranks a stranger's, and every record set aside is listed.
assert.deepEqual(held([record({by: "mallory"}), record({recorded: 250}), record({by: "zed", recorded: 120})]),
  {...plain, reason: "untimely_evidence", setAside: [
    {by: "zed", at: 100, recorded: 120, why: "wrong_owner"},
    {by: "mallory", at: 100, recorded: 150, why: "wrong_owner"},
    {by: "hr", at: 100, recorded: 250, why: "recorded_after_review"}]});
// A record set aside never carries its value, and never settles or blocks anything.
for (const value of [true, false, "yes", 7]) {
  assert.deepEqual(held([record({by: "mallory", value})]), held([record({by: "mallory"})]));
  assert.deepEqual(decide(rules, review([record(), record({by: "mallory", value}), record({recorded: 250, value})])).ship, {status: "release"});
}
// Records about another subject or another event are not about this case: nothing is set aside.
assert.deepEqual(held([record({subject: "bob"}), record({at: 90, recorded: 95}), record({by: "mallory", at: 101})]), plain);
// A reason the checker already gave is unchanged by records set aside next to it.
assert.deepEqual(held([record(), record({value: false}), record({by: "mallory"})]), held([record(), record({value: false})]));
// A value the owner wrote that the fact cannot take, and records too old for "within", are named the same way.
assert.deepEqual(held([record({value: "yes"}), record({recorded: 250})]), {...plain, reason: "invalid_evidence",
  setAside: [{by: "hr", at: 100, recorded: 150, why: "invalid_value"}]});
{
  const fresh = "fact approved from hr.approval owner hr within 10\nguarantee ship when approved";
  assert.deepEqual(decide(fresh, review([record(), record({recorded: 120, value: false}), record({by: "mallory"})])).ship.needs,
    [{...plain, within: 10, reason: "expired_evidence", setAside: [
      {by: "hr", at: 100, recorded: 120, why: "older_than_within"}, {by: "hr", at: 100, recorded: 150, why: "older_than_within"}]}]);
}
// Two facts may share a source under different owners. One owner's record is never the other's stranger.
{
  const shared = "fact a from desk.vote owner east\nfact b from desk.vote owner west\nguarantee go when a and b";
  const vote = (by, changes = {}) => ({subject: "alice", at: 100, recorded: 150, source: "desk.vote", by, value: true, ...changes});
  assert.deepEqual(decide(shared, review([vote("east")])).go.needs, [{fact: "b", source: "desk.vote", owner: "west"}]);
  assert.deepEqual(decide(shared, review([vote("east"), vote("north")])).go.needs, [{fact: "b", source: "desk.vote", owner: "west",
    reason: "wrong_owner_evidence", setAside: [{by: "north", at: 100, recorded: 150, why: "wrong_owner"}]}]);
}
// A standing approval is read by effective time. One that takes effect after the review is not yet in force.
{
  const standing = "fact trained from hr.training owner hr standing\nguarantee enter when trained";
  const training = (changes = {}) => ({subject: "alice", at: 80, recorded: 90, source: "hr.training", by: "hr", value: true, ...changes});
  const need = records => decide(standing, review(records)).enter.needs[0];
  const base = {fact: "trained", source: "hr.training", owner: "hr", standing: true};
  assert.deepEqual(decide(standing, review([training()])).enter, {status: "release"});
  assert.deepEqual(need([]), base);
  assert.deepEqual(need([training({at: 300})]), {...base, reason: "untimely_evidence",
    setAside: [{by: "hr", at: 300, recorded: 90, why: "not_yet_effective"}]});
  assert.deepEqual(need([training({recorded: 201})]), {...base, reason: "untimely_evidence",
    setAside: [{by: "hr", at: 80, recorded: 201, why: "recorded_after_review"}]});
  assert.deepEqual(need([training({by: "mallory", at: 5, recorded: 6})]), {...base, reason: "wrong_owner_evidence",
    setAside: [{by: "mallory", at: 5, recorded: 6, why: "wrong_owner"}]});
  const atEvent = standing.replace("standing", "standing at event");
  assert.deepEqual(decide(atEvent, review([training({at: 150, recorded: 160})])).enter.needs[0],
    {...base, atEvent: true, reason: "untimely_evidence", setAside: [{by: "hr", at: 150, recorded: 160, why: "not_yet_effective"}]});
}

// The literal definition, written here without the checker's own reader, on generated cases.
let seed = 20261224;
const rnd = n => ((seed = (seed * 1103515245 + 12345) % 2147483648) >>> 12) % n;
function model() {
  const count = 1 + rnd(4), facts = [];
  for (let i = 0; i < count; i++) {
    const typed = rnd(4) === 0, mode = ["", "", "latest", "standing", "standing at event"][rnd(5)], within = rnd(4) === 0 ? 1 + rnd(40) : undefined;
    facts.push({name: "f" + i, source: `s${i}.v`, owner: "o" + i, typed, latest: mode === "latest", within, standing: mode.startsWith("standing"), atEvent: mode === "standing at event",
      line: `fact f${i}${typed ? " in units range 0..9" : ""} from s${i}.v owner o${i}${mode ? " " + mode : ""}${within ? " within " + within : ""}`});
  }
  const atom = () => { const f = facts[rnd(count)]; return f.typed ? `${f.name} ${["<", ">=", "="][rnd(3)]} ${rnd(10)} units` : f.name; };
  const expr = depth => !depth || rnd(3) === 0 ? (rnd(4) === 0 ? "not " + atom() : atom()) : `(${expr(depth - 1)} ${["and", "or"][rnd(2)]} ${expr(depth - 1)})`;
  const guarantees = [...Array(1 + rnd(2)).keys()].map(g => `guarantee g${g} when ${expr(1 + rnd(3))}`);
  return {facts, text: [...facts.map(f => f.line), ...guarantees].join("\n")};
}
function expectedKind(fact, packet) {
  const about = packet.records.filter(r => r.subject === packet.subject && r.source === fact.source && (fact.standing || r.at === packet.at));
  const readable = r => r.recorded <= packet.asOf && (fact.standing ? r.at <= (fact.atEvent ? packet.at : packet.asOf) : r.recorded >= packet.at);
  const owners = about.filter(r => r.by === fact.owner);
  const listed = (rows, why) => rows.map(r => ({by: r.by, at: r.at, recorded: r.recorded, why}))
    .sort((a, b) => a.recorded - b.recorded || a.at - b.at || (a.by < b.by ? -1 : a.by > b.by ? 1 : 0));
  let rows = owners.filter(readable);
  if (rows.length) {
    // README, "Which records count": the newest effective period, then "within", then the latest written.
    if (fact.standing) { const effective = Math.max(...rows.map(r => r.at)); rows = rows.filter(r => r.at === effective); }
    if (fact.within !== undefined) {
      const fresh = rows.filter(r => packet.asOf - r.recorded <= fact.within);
      if (!fresh.length) return {reason: "expired_evidence", setAside: listed(rows, "older_than_within")};
      rows = fresh;
    }
    if (fact.latest || fact.standing) { const last = Math.max(...rows.map(r => r.recorded)); rows = rows.filter(r => r.recorded === last); }
    const invalid = rows.filter(r => fact.typed ? !(Number.isSafeInteger(r.value) && r.value >= 0 && r.value <= 9) : typeof r.value !== "boolean");
    if (invalid.length) return {reason: "invalid_evidence", setAside: listed(invalid, "invalid_value")};
    if (rows.some(r => r.value !== rows[0].value)) return {reason: "conflicting_evidence", rows};
    return {known: true};
  }
  const why = r => r.by !== fact.owner ? "wrong_owner" : r.recorded > packet.asOf ? "recorded_after_review" : fact.standing ? "not_yet_effective" : "recorded_before_event";
  const setAside = about.map(r => ({by: r.by, at: r.at, recorded: r.recorded, why: why(r)}))
    .sort((a, b) => a.recorded - b.recorded || a.at - b.at || (a.by < b.by ? -1 : a.by > b.by ? 1 : 0));
  if (!setAside.length) return {};
  return {reason: owners.length ? "untimely_evidence" : "wrong_owner_evidence", setAside};
}
const seen = new Map();
let cases = 0, holds = 0, replayed = 0;
for (let t = 0; t < 4000; t++) {
  const m = model(), at = 100, asOf = 100 + rnd(60), records = [];
  for (const f of m.facts) for (let k = rnd(4); k > 0; k--) records.push({
    subject: rnd(12) ? "s" : "other", at: rnd(5) ? at : at - 20 + rnd(90), recorded: at - 15 + rnd(100),
    source: f.source, by: rnd(4) ? f.owner : ["mallory", "zed"][rnd(2)], value: f.typed ? rnd(12) : rnd(2) === 1}); // 10 and 11 are outside the declared range
  const packet = {subject: "s", at, asOf, records};
  let answer; try { answer = decide(m.text, packet); } catch { continue; }
  const certified = decide(m.text, packet, {witness: true});
  cases++;
  for (const [id, action] of Object.entries(answer)) {
    const {verdict, witness, ...rest} = certified[id];
    assert.deepEqual(rest, action); // The option adds two fields to a hold and changes nothing else.
    if (action.status !== "hold") { assert.ok(verdict === undefined && witness === undefined && action.needs === undefined); continue; }
    holds++;
    for (const need of action.needs) {
      const fact = m.facts.find(f => f.name === need.fact), expected = expectedKind(fact, packet);
      assert.ok(!expected.known, "a fact whose value was read is not needed"); // and so is never asked for again
      assert.equal(need.reason, expected.reason, JSON.stringify([m.text, packet, need]));
      assert.deepEqual(need.setAside, expected.setAside);
      if (need.reason === "conflicting_evidence") {
        // Two of the records that count, with different values.
        assert.equal(need.observations.length, 2);
        assert.notEqual(need.observations[0].value, need.observations[1].value);
        for (const seenRow of need.observations) assert.ok(expected.rows.some(r => r.recorded === seenRow.recorded && r.value === seenRow.value && (!fact.standing || r.at === seenRow.at)));
      } else assert.equal(need.observations, undefined);
      seen.set(need.reason ?? "no record offered", (seen.get(need.reason ?? "no record offered") ?? 0) + 1);
    }
    // The certificate: the hold is a refusal for want of information, shown by two completions that
    // keep every value already read and decide differently. Replay each as a fresh case of clean records.
    assert.equal(verdict, "refuse_info");
    const open = new Set(action.needs.map(need => need.fact));
    for (const side of ["release", "withhold"]) {
      const fresh = [];
      for (const f of m.facts) {
        if (Object.hasOwn(witness[side], f.name)) fresh.push({subject: "s", at, recorded: asOf, source: f.source, by: f.owner, value: witness[side][f.name]});
      }
      const again = decide(m.text, {subject: "s", at, asOf, records: fresh});
      assert.equal(again[id].status, side, JSON.stringify([m.text, packet, witness]));
      replayed++;
    }
    // The two sides differ only on facts the hold asks for.
    for (const name of Object.keys(witness.release)) if (witness.release[name] !== witness.withhold[name]) assert.ok(open.has(name));
  }
}
for (const kind of ["no record offered", "wrong_owner_evidence", "untimely_evidence", "conflicting_evidence", "invalid_evidence", "expired_evidence"])
  assert.ok((seen.get(kind) ?? 0) >= 25, `too few needs of kind ${kind}: ${seen.get(kind) ?? 0}`);
assert.ok(holds > 1000 && replayed === 2 * holds);

// Wide rules take the diagram path; the label and the certificate are the same there.
{
  const names = [...Array(12).keys()].map(i => "w" + i);
  const wide = names.map(n => `fact ${n} from ${n}.v owner o`).join("\n") + "\nguarantee all when " + names.join(" and ");
  const rows = [{subject: "s", at: 1, recorded: 1, source: "w3.v", by: "p", value: true}, {subject: "s", at: 1, recorded: 9, source: "w5.v", by: "o", value: true}];
  const {all} = decide(wide, {subject: "s", at: 1, asOf: 2, records: rows}, {witness: true});
  assert.equal(all.needs.length, 12);
  for (const n of all.needs) assert.equal(n.reason, n.fact === "w3" ? "wrong_owner_evidence" : n.fact === "w5" ? "untimely_evidence" : undefined);
  assert.equal(all.verdict, "refuse_info");
  assert.ok(names.every(n => all.witness.release[n] === true) && names.some(n => all.witness.withhold[n] === false));
}
assert.throws(() => decide(rules, review([]), {witness: "yes"}), /witness as true or false/);

// The command gives the same labelled answer as the library.
{
  const folder = mkdtempSync(join(tmpdir(), "phaseline-hold-"));
  try {
    writeFileSync(join(folder, "ship.phase"), rules);
    writeFileSync(join(folder, "case.json"), JSON.stringify(review([record({by: "mallory"})])));
    const run = (...flags) => spawnSync(process.execPath, ["phase.mjs", "decide", ...flags, join(folder, "ship.phase"), join(folder, "case.json")], {encoding: "utf8"});
    const ordinary = run(), certified = run("--witness", "--gate", "ship");
    assert.equal(ordinary.status, 0);
    assert.deepEqual(JSON.parse(ordinary.stdout), {...decide(rules, review([record({by: "mallory"})]))});
    assert.equal(certified.status, 2);
    assert.deepEqual(JSON.parse(certified.stdout), {...decide(rules, review([record({by: "mallory"})]), {witness: true})});
    assert.deepEqual(JSON.parse(certified.stdout).ship.witness, {release: {approved: true}, withhold: {approved: false}});
    assert.equal(run("--witness", "--witness").status, 1);
  } finally { rmSync(folder, {recursive: true, force: true}); }
}
console.log(`hold kinds: ${cases} cases, ${holds} holds, ${replayed} completions replayed; needs by kind: ${[...seen].map(([k, n]) => `${k} ${n}`).join(", ")}`);
