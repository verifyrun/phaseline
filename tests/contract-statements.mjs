// CONTRACT.md, statement by statement, against an installed package. The examiners in
// tests/qualification cover the grammar, the record rules and the result shapes at length; this
// file covers the stated limits and edge statements they do not reach.
//   node contract-statements.mjs /path/to/consumer/node_modules/.bin/phaseline
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {compare, decide, directions, gate, serve} from "@verifyrun/phaseline";

const cli = resolve(process.argv[2]);
const work = mkdtempSync(join(tmpdir(), "phaseline-contract-"));
let files = 0;
const save = (text, suffix) => { const path = join(work, "f" + (++files) + suffix); writeFileSync(path, typeof text === "string" ? text : JSON.stringify(text)); return path; };
const run = (...words) => spawnSync(cli, words, {encoding: "utf8"});
const plain = value => JSON.parse(JSON.stringify(value));
const reads = text => { try { compare(text, text); return true; } catch { return false; } };
let statements = 0;
const stated = (holds, what) => { assert.ok(holds, what); statements++; };

// A refusal: nothing on stdout, one line of JSON on stderr with status hold and a reason, exit 1.
function refusal(done, what) {
  assert.equal(done.status, 1, what);
  assert.equal(done.stdout, "", what);
  assert.ok(done.stderr.endsWith("\n") && done.stderr.trim().split("\n").length === 1, what);
  const body = JSON.parse(done.stderr);
  assert.deepEqual(Object.keys(body), ["status", "reason"], what);
  assert.ok(body.status === "hold" && typeof body.reason === "string" && body.reason.length > 0, what);
  statements++;
}

const facts = "fact a from desk.a owner lead\nfact b from desk.b owner lead\n";
const rule = condition => facts + "guarantee admit when " + condition + "\n";

// Rule files: size, names, units, counts.
stated(reads("guarantee g when true\n" + " ".repeat(200000 - 22)) && !reads("guarantee g when true\n" + " ".repeat(200000 - 21)), "a rule file is 1 to 200,000 characters");
stated(!reads("") && !reads("   \n"), "an empty rule file is refused");
const name40 = "n" + "x".repeat(39);
stated(reads(`fact ${name40} from desk.a owner lead\nguarantee g when ${name40}\n`) && !reads(`fact ${name40}x from desk.a owner lead\nguarantee g when ${name40}x\n`), "a name has at most 40 characters");
stated(!reads("fact Approved from desk.a owner lead\nguarantee g when Approved\n") && !reads("fact 1a from desk.a owner lead\nguarantee g when a\n"), "a name starts with a lowercase letter");
for (const word of ["true", "false", "when", "unless", "or", "and", "not", "fact", "guarantee"]) {
  assert.ok(!reads(`fact ${word} from desk.a owner lead\nguarantee g when a\n`), word + " as a fact name");
  assert.ok(!reads(`fact a from desk.a owner lead\nguarantee ${word} when a\n`), word + " as a guarantee name");
  assert.ok(!reads(`fact a from desk.a owner ${word}\nguarantee g when a\n`), word + " as a role");
}
statements++;
stated(reads("fact n in USD_Cents2 from desk.n owner lead\nguarantee g when n < 3 USD_Cents2\n") && !reads("fact n in USD_Cents2 from desk.n owner lead\nguarantee g when n < 3 usd_cents2\n"), "the case of a unit matters");
stated(!reads("fact a  from desk.a owner lead\nguarantee g when a\n") && !reads("guarantee  g when true\n") && reads("guarantee g when   true\n") && reads(rule("a   and(b)")),
  "single spaces in a fact line and before when; any spacing inside a condition");
stated(reads("  fact a from desk.a owner lead  \n\n  # note\n\tguarantee g when a\n"), "surrounding spaces, empty lines and notes are read");
stated(!reads("guarantee g when a # note\n"), "a note does not follow a rule on its line");
const many = count => Array.from({length: count}, (_, i) => `guarantee g${i} when true`).join("\n") + "\n";
stated(reads(many(128)) && !reads(many(129)), "at most 128 guarantees");
stated(!reads(facts) && !reads("guarantee g when a\nguarantee g when b\n") && !reads("guarantee g when h\nguarantee h when g\n") && !reads(facts + "guarantee a when b\n"),
  "at least one guarantee, each once, none depending on itself, no name shared with a fact");
stated(!reads(facts + "fact c from desk.a owner lead\nguarantee g when a\n") && reads(facts + "fact c from desk.a owner other\nguarantee g when a\n"), "one record, field and role names one fact");
const words = count => Array.from({length: (count + 1) / 2}, () => "a").join(" or ");
stated(reads(rule(words(4095))) && !reads(rule(words(4097))), "a condition has at most 4,096 words and symbols");
stated(plain(compare(rule("a and b"), rule("a and b").replaceAll(" owner lead", " owner lead missing hold_dependents"))).status === "preserved", "missing hold_dependents changes nothing");

// Conditions: what binds tighter, and what is not read.
const table = condition => [[false, false], [false, true], [true, false], [true, true]].map(([a, b]) =>
  gate(rule(condition), {subject: "s", at: 1, asOf: 1, records: [["a", a], ["b", b]].map(([f, value]) => ({subject: "s", at: 1, recorded: 1, source: "desk." + f, by: "lead", value}))}, "admit"));
stated(key(table("not a and b")) === key(table("(not a) and b")) && key(table("a or b and not a")) === key(table("a or (b and (not a))")), "not binds tighter than and, and than or");
stated(key(table("a unless b")) === key(table("a and not (b)")) && key(table("a or b unless a and b")) === key(table("(a or b) and not (a and b)")), "unless is and not of everything after it");
stated(!reads(rule("a unless b unless a")) && reads(rule("(a unless b) or (b unless a)")), "at most one unless per condition or pair of parentheses");
for (const bad of ["a != b", "a + b", "a, b", "n <= m", "a = b"]) assert.ok(!reads(rule(bad)), bad);
statements++;
function key(value) { return JSON.stringify(value); }

// Quantities: default range, declared range, thresholds.
const amount = (line, condition) => line + "\nguarantee g when " + condition + "\n";
stated(reads(amount("fact n in items from desk.n owner lead", "n <= 9007199254740991 items")) && !reads(amount("fact n in items from desk.n owner lead", "n <= 9007199254740992 items")) &&
  !reads(amount("fact n in items from desk.n owner lead", "n < -1 items")), "without a range a threshold lies from 0 to 9007199254740991");
stated(reads(amount("fact n in items range -5..5 from desk.n owner lead", "n < -9 items")) && reads(amount("fact n in items range -5..5 from desk.n owner lead", "n > 100 items")) &&
  !reads(amount("fact n in items range 5..-5 from desk.n owner lead", "n < 1 items")), "with a range a threshold may lie outside it, and the range is in order");
const outside = plain(compare(amount("fact n in items range 0..9 from desk.n owner lead", "n < 100 items"), amount("fact n in items range 0..9 from desk.n owner lead", "true")));
stated(outside.status === "preserved", "a comparison whose threshold lies outside the range is constant");
const quantityCase = value => ({subject: "s", at: 1, asOf: 1, records: [{subject: "s", at: 1, recorded: 1, source: "desk.n", by: "lead", value}]});
const ranged = amount("fact n in items range 0..9 from desk.n owner lead", "n < 5 items");
stated(decide(ranged, quantityCase(9)).g.status === "withhold" && decide(ranged, quantityCase(10)).g.needs[0].reason === "invalid_evidence" &&
  decide(ranged, quantityCase(2.5)).g.needs[0].reason === "invalid_evidence" && decide(ranged, quantityCase("3")).g.needs[0].reason === "invalid_evidence", "a quantity is a whole number in its range");
const legacy = (operator, amount) => "guarantee review when order_total " + operator + " " + amount + " USD_cents\n";
stated(plain(compare(legacy(">", 5000), legacy(">=", 5000))).changes[0].witness.order_total === 5000 && !reads(legacy(">", 1000000000)), "order_total is read without a fact line, up to 999999999");
assert.throws(() => decide(legacy(">", 5000), quantityCase(1)), /order_total/); statements++;
stated(plain(compare("guarantee g when signed_in\n", "guarantee g when false\n")).changes[0].witness.signed_in === true, "a name with no fact line is a yes/no fact to compare");
assert.throws(() => decide("guarantee g when signed_in\n", quantityCase(1)), /signed_in/); statements++;

// Witness order: quantities, then yes/no facts the old file does not read, then the others, by name.
const ordered = "fact n in items range 0..9 from desk.n owner lead\nfact a from desk.a owner lead\nfact b from desk.b owner lead\nfact z from desk.z owner lead\n";
const witness = plain(compare(ordered + "guarantee g when b and z\n", ordered + "guarantee g when (b and z) or (a and n >= 4 items)\n")).changes[0];
stated(key(Object.keys(witness.witness)) === key(["n", "a", "b", "z"]) && key(witness.witness) === key({n: 4, a: true, b: false, z: false}),
  "the witness lists quantities first, then new yes/no facts, then the rest by name, and is the first such input");
stated(plain(compare(amount("fact n in items range 0..99 from desk.n owner lead", "n >= 40 items"), amount("fact n in items range 0..99 from desk.n owner lead", "n >= 60 items"))).changes[0].witness.n === 40,
  "a quantity is shown at the first number of its stretch");
stated(key(plain(compare("guarantee g when true\n", "guarantee g when false\n")).changes[0].witness) === "{}", "the input is {} when the guarantee reads no fact");

// Bindings, refused pairs and warnings.
const lineA = "fact a from desk.a owner lead", base = lineA + "\nguarantee g when a\n";
const words5 = plain(compare(base, base.replace(lineA, lineA + " latest within 5")));
stated(words5.status === "review" && words5.changes.length === 0 && key(words5.bindings) === key([{id: "a", before: {source: "desk.a", owner: "lead"}, after: {source: "desk.a", owner: "lead", latest: true, within: 5}}]),
  "a change of record-selection words alone is a binding change");
stated(key(plain(compare(base, base + "fact c from desk.c owner lead\n")).bindings) === key([{id: "c", before: null, after: {source: "desk.c", owner: "lead"}}]), "a fact only the new file declares has before null");
assert.throws(() => compare(amount("fact n in items from desk.n owner lead", "n < 3 items"), amount("fact n in boxes from desk.n owner lead", "n < 3 boxes")), /n/);
assert.throws(() => compare(amount("fact n in items range 0..9 from desk.n owner lead", "n < 3 items"), amount("fact n in items range 0..8 from desk.n owner lead", "n < 3 items")), /range/);
assert.throws(() => compare(base, "fact renamed from desk.a owner lead\nguarantee g when renamed\n"), /fact name/);
statements++;
const approved = "fact approved from hr.approval owner hr\nguarantee ship when approved\n", misspelt = approved.replace("when approved", "when aproved");
const printed = JSON.parse(run("compare", save(approved, ".phase"), save(misspelt, ".phase")).stdout);
stated(key(printed.warnings) === key([{fact: "aproved", previousGuarantee: false, suggestions: ["approved"]}]) && !("warnings" in compare(approved, misspelt)), "the command adds warnings; the library does not");
const short = JSON.parse(run("compare", save(rule("a and b"), ".phase"), save(rule("a and bb"), ".phase")).stdout);
stated(!("warnings" in short), "a name under three characters gets no spelling warning");
const demoted = JSON.parse(run("compare", save(facts + "guarantee admit when a\nguarantee extra when admit\n", ".phase"), save(facts + "guarantee extra when admit\n", ".phase")).stdout);
stated(key(demoted.warnings) === key([{fact: "admit", previousGuarantee: true, suggestions: []}]), "a name that was a guarantee and is now read as a fact is warned about");

// decide: explain, gate and exit codes.
const two = facts + "guarantee admit when a and b\nguarantee note when a\n";
const partial = {subject: "s", at: 1, asOf: 3, records: [{subject: "s", at: 1, recorded: 2, source: "desk.a", by: "lead", value: true},
  {subject: "s", at: 1, recorded: 2, source: "desk.other", by: "lead", value: true}, {subject: "s", at: 2, recorded: 2, source: "desk.other", by: "lead", value: true}]};
const twoFile = save(two, ".phase"), partialFile = save(partial, ".json");
stated(key(plain(decide(two, partial, {explain: true}))) === key({actions: plain(decide(two, partial)), undeclaredSourceRecords: 1}), "--explain counts records of this event from undeclared sources");
const plainRun = run("decide", twoFile, partialFile), gateNote = run("decide", "--gate", "note", twoFile, partialFile), gateAdmit = run("decide", "--gate", "admit", twoFile, partialFile);
stated(plainRun.status === 0 && gateNote.status === 0 && gateAdmit.status === 2 && gateNote.stdout === plainRun.stdout && gateAdmit.stdout === plainRun.stdout, "--gate prints the same output and exits 0 or 2");
refusal(run("decide", "--gate", "missing", twoFile, partialFile), "--gate with an undeclared guarantee");
const [sameA, sameB, changed] = [rule("a and b"), rule("b and a"), rule("a or b")].map(text => save(text, ".phase"));
stated(run("compare", sameA, changed).status === 0 && run("check", sameA, changed).status === 2 && run("check", sameA, sameB).status === 0 &&
  run("check", sameA, changed).stdout === run("compare", sameA, changed).stdout, "compare exits 0; check prints the same bytes and exits 0 or 2");
const counted = run("compare", "--directions", sameA, changed);
stated(counted.status === 0 && key(JSON.parse(counted.stdout)) === key(plain(directions(rule("a and b"), rule("a or b")))) && run("check", "--directions", sameA, changed).status === 2, "compare --directions prints what the library returns");

// within N is measured from the review under every form.
const standing = "fact ok from hr.ok owner hr standing at event within 10\nguarantee go when ok\n";
const approval = asOf => decide(standing, {subject: "s", at: 100, asOf, records: [{subject: "s", at: 90, recorded: 95, source: "hr.ok", by: "hr", value: true}]}).go;
stated(approval(105).status === "release" && approval(106).needs[0].reason === "expired_evidence", "within N counts from asOf, also for standing at event");

// Refusals.
refusal(run("compare", "no-such.phase", sameA), "a missing file");
refusal(run("compare", sameA, work), "a directory");
refusal(run("compare", sameA, save("promise g when a\n", ".phase")), "text that is not a rule file");
refusal(run("decide", sameA, save("{not json", ".json")), "a case that is not JSON");
refusal(run("decide", sameA, save('{"subject":"s","at":1,"asOf":1,"records":[],"subject":"t"}', ".json")), "a repeated field");
refusal(run("decide", sameA, save({subject: "s", at: 1, asOf: 1, records: [], extra: 1}, ".json")), "another field");
refusal(run("decide", sameA, save({subject: "s", at: 1, asOf: 1, records: [{subject: "s", at: "2026-12-01", recorded: 1, source: "desk.a", by: "lead", value: true}]}, ".json")), "a date string");
refusal(run("decide", sameA, save({subject: "s", at: 1, asOf: 1, records: [{subject: "s", at: 1, recorded: 1, source: "desk.a", value: true}]}, ".json")), "a record with a missing field");
refusal(run("bogus"), "a mistaken command");
refusal(run("compare", sameA), "a command with a file missing");
const wide = Array.from({length: 17}, (_, i) => "v" + i);
refusal(run("compare", "--solver", "enumerate", save("guarantee g when " + wide.join(" and ") + "\n", ".phase"), save("guarantee g when " + wide.join(" or ") + "\n", ".phase")), "a comparison beyond the work limit of the chosen engine");
// The optional Z3 backend: without the solver it refuses; with it, it prints what the built-in checker prints.
const z3 = spawnSync("z3", ["--version"], {encoding: "utf8"}).status === 0, viaZ3 = run("compare", "--solver", "z3", sameA, changed);
if (z3) stated(viaZ3.status === 0 && viaZ3.stdout === run("compare", sameA, changed).stdout, "--solver z3 prints the same comparison");
else refusal(viaZ3, "--solver z3 without the solver installed");
assert.throws(() => compare("promise g when a\n", rule("a")), Error); statements++;
const server = await serve(0), url = "http://127.0.0.1:" + server.address().port;
const post = (path, body) => fetch(url + path, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify(body)}).then(async reply => [reply.status, await reply.json()]);
const [status, body] = await post("/compare", {old: "promise g when a\n", new: rule("a")});
stated(status !== 200 && key(Object.keys(body)) === key(["status", "reason"]) && body.status === "hold", "the service answers a refusal with another status and the same body");
stated(key(await post("/compare", {old: rule("a and b"), new: rule("a or b")})) === key([200, plain(compare(rule("a and b"), rule("a or b")))]) &&
  key(await post("/directions", {old: rule("a and b"), new: rule("a or b")})) === key([200, plain(directions(rule("a and b"), rule("a or b")))]), "the service returns what the library returns");
server.close();

console.log(JSON.stringify({contract_statements: "passed", statements, z3_installed: z3, work_directory: work}));
