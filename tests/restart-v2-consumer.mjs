// An outside consumer carries one subject from a first edition into a second, across restarts.
//   node restart-v2-consumer.mjs /path/to/consumer/node_modules/.bin/phaseline
// Every step is a separate process of the installed command. Nothing but the files in one newly
// created directory passes between them: two codebooks, a receipt, a signed bridge and cases.
// The first edition has a fact nothing offered can read, so no sequence of readings is sure to
// settle a case; the second adds a free observation. The application signs the bridge with its
// own key, which the command checks against the key the application pins.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {generateKeyPairSync, sign} from "node:crypto";
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";

const cli = resolve(process.argv[2]);
const work = mkdtempSync(join(tmpdir(), "phaseline-restart-v2-"));
let processes = 0;
function run(expected, ...words) {
  processes++;
  const done = spawnSync(cli, words, {cwd: work, encoding: "utf8"});
  assert.equal(done.status, expected, words.join(" ") + "\n" + done.stdout + done.stderr);
  return JSON.parse(done.stdout);
}
const save = (name, value) => { writeFileSync(join(work, name), typeof value === "string" ? value : JSON.stringify(value)); return name; };
const read = name => JSON.parse(readFileSync(join(work, name), "utf8"));

const facts = ["fact reserved from desk.reservation owner librarian", "fact member from desk.member owner librarian", "fact waiver from legal.waiver owner counsel"];
const first = facts.join("\n") + "\nguarantee pickup when reserved and (member or waiver)\n";
const second = [...facts, "fact evening from rota.evening owner scheduler"].join("\n") + "\nguarantee pickup when reserved and (member or waiver) and evening\n";
const bits = count => Array.from({length: 1 << count}, (_, i) => Array.from({length: count}, (_, j) => Boolean(i & (1 << j))));
const id = values => values.map(v => v ? "y" : "n").join("");
// First edition: reserved and member can be bought; nothing reads the waiver.
const firstStates = bits(3).map(([reserved, member, waiver]) => ({id: id([reserved, member, waiver]), facts: {reserved, member, waiver}, next: {close: id([reserved, member, waiver])}}));
// Second edition: the evening rota is a free observation.
const secondStates = bits(4).map(([reserved, member, waiver, evening]) => ({id: id([reserved, member, waiver, evening]), facts: {reserved, member, waiver, evening},
  next: {close: id([reserved, member, waiver, evening])}}));
save("first.phase", first); save("second.phase", second);
save("first.json", {questions: ["pickup"], actions: ["close"], observe: [], offers: {reserved: 1, member: 2}, budget: 4, states: firstStates});
save("second.json", {questions: ["pickup"], actions: ["close"], observe: ["evening"], offers: {}, budget: 4, states: secondStates});

const record = (source, by, value, recorded = 10) => ({subject: "scope_7", at: 10, recorded, source, by, value});
const atIssue = records => ({subject: "scope_7", at: 10, asOf: 10, records});
const atReview = (records, asOf = 11) => ({subject: "scope_7", at: 10, asOf, records});
const reserved = value => record("desk.reservation", "librarian", value), member = value => record("desk.member", "librarian", value);
const evening = (value, by = "scheduler") => record("rota.evening", by, value, 11);

// Process 1 and 2: issue both codebooks.
save("first-book.json", run(0, "book", "first.phase", "first.json"));
save("second-book.json", run(0, "book", "second.phase", "second.json"));
const firstBook = read("first-book.json"), secondBook = read("second-book.json");
const answerOf = (book, code) => book.classes.find(c => c.code === code).answers[0];

// Process 3: capture under the first edition. No sequence of readings is sure to settle this
// regime, yet the two records at hand settle this subject, for 1 and then 2 of a budget of 4.
const captured = run(0, "capture", "first-book.json", save("issue.json", atIssue([reserved(true), member(true)])));
assert.deepEqual([captured.status, captured.receipt.spent, captured.reads.map(r => r.fact), answerOf(firstBook, captured.receipt.code)], ["obtained", 3, ["reserved", "member"], true]);
save("receipt.json", captured);
// The same regime, another subject: reserved but not a member. The waiver decides, and nothing
// offered reads it. The hold comes after both readings and names two histories that both fit.
const open = run(2, "capture", "first-book.json", save("issue-open.json", atIssue([reserved(true), member(false)])));
assert.deepEqual([open.status, open.reason, open.spent, open.reads.length, [...open.histories].sort()], ["hold", "available observations cannot distinguish these codes", 3, 2, ["yny", "ynn"].sort()]);
// A subject with no reservation is settled by the first reading alone.
const none = run(0, "capture", "first-book.json", save("issue-none.json", atIssue([reserved(false), member(true)])));
assert.deepEqual([none.receipt.spent, none.reads.map(r => r.fact), answerOf(firstBook, none.receipt.code)], [1, ["reserved"], false]);
// With a budget of 2 the first reading is affordable and the second is not.
save("first-small.json", {...read("first.json"), budget: 2});
save("first-small-book.json", run(0, "book", "first.phase", "first-small.json"));
const short = run(2, "capture", "first-small-book.json", "issue.json");
assert.deepEqual([short.reason, short.spent, short.neededAtLeast, short.remaining, "neededWorstCase" in short], ["observation budget exhausted", 1, 2, 1, false]);

// The application signs the correspondence between the editions with its own key.
const {publicKey, privateKey} = generateKeyPairSync("ed25519");
const sorted = value => Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sorted(value[k])])) : value;
const successors = Object.fromEntries(firstStates.map(s => [s.id, [s.id + "n", s.id + "y"]]));
function bridge(name, changes = {}) {
  const body = {status: "approved", owner: "library_records", reference: "edition 2 / scope 7", from: firstBook.id, to: secondBook.id,
    receipt: captured.receipt.id, effectiveFrom: 11, validThrough: 12, successors, ...changes};
  return save(name, {bridge: body, signature: sign(null, Buffer.from(JSON.stringify(sorted(["phaseline.carry-authority/1", body]))), privateKey).toString("hex")});
}
save("trust.json", {owner: "library_records", key: Buffer.from(publicKey.export({format: "jwk"}).x, "base64url").toString("hex")});
const carry = (expected, caseFile, bridgeFile = "bridge.json", books = ["first-book.json", "second-book.json"], receipt = "receipt.json", trust = "trust.json") =>
  run(expected, "carry", ...books, receipt, bridgeFile, trust, caseFile);
bridge("bridge.json");

// A later process carries the saved receipt into the second edition. The free observation settles it.
for (const value of [true, false]) {
  const carried = carry(0, save("review-" + value + ".json", atReview([evening(value)])));
  assert.deepEqual([carried.status, answerOf(secondBook, carried.receipt.code), carried.receipt.spent, carried.reads, carried.receipt.predecessor.receipt],
    ["obtained", value, 3, [], captured.receipt.id]);
}
// The second edition's free observation is not in the case: the hold asks for it by name.
const asked = {fact: "evening", source: "rota.evening", owner: "scheduler"};
const missing = carry(2, save("review-none.json", atReview([])));
assert.deepEqual(missing, {status: "hold", reason: "missing or conflicting observation", needs: asked, reads: [], spent: 3});
assert.deepEqual(carry(2, save("review-other.json", atReview([evening(true, "porter")]))).needs, asked);
const conflict = carry(2, save("review-conflict.json", atReview([evening(true), evening(false)])));
assert.deepEqual(conflict.needs, {...asked, reason: "conflicting_evidence", observations: [{recorded: 11, value: false}, {recorded: 11, value: true}]});

// A first-edition record is not carried on a stale or mismatched premise.
const current = "review-true.json";
assert.equal(carry(2, save("review-early.json", atReview([evening(true)], 10))).status, "hold");            // before the bridge takes effect
assert.equal(carry(2, save("review-late.json", atReview([evening(true)], 13))).status, "hold");             // after it lapses
assert.equal(carry(2, save("review-subject.json", {...atReview([evening(true)]), subject: "scope_8"})).status, "hold");
assert.equal(carry(2, current, "bridge.json", ["first-small-book.json", "second-book.json"]).status, "hold"); // another first codebook
assert.equal(carry(2, current, "bridge.json", ["second-book.json", "first-book.json"]).status, "hold");       // the editions swapped
assert.equal(carry(2, current, bridge("bridge-other.json", {receipt: none.receipt.id})).status, "hold");      // signed for another receipt
assert.equal(carry(2, current, bridge("bridge-withdrawn.json", {status: "withdrawn"})).status, "hold");
const forged = read("bridge.json"); forged.bridge.reference = "edited after signing";
assert.equal(carry(2, current, save("bridge-forged.json", forged)).status, "hold");
const altered = read("receipt.json"); altered.receipt.code = none.receipt.code;
assert.equal(carry(2, current, "bridge.json", undefined, save("receipt-altered.json", altered)).status, "hold");
const stranger = generateKeyPairSync("ed25519").publicKey.export({format: "jwk"}).x;
assert.equal(carry(2, current, "bridge.json", undefined, "receipt.json", save("trust-other.json", {owner: "library_records", key: Buffer.from(stranger, "base64url").toString("hex")})).status, "hold");
// A held capture is not a receipt.
assert.equal(carry(2, current, "bridge.json", undefined, save("receipt-held.json", open)).status, "hold");

// A limit, not a defect: the command checks the signature, not that the signed map is complete.
// A map that lists only the evening-open successor yields "open" with no rota record at all.
const narrowed = carry(0, "review-none.json", bridge("bridge-narrow.json", {successors: Object.fromEntries(firstStates.map(s => [s.id, [s.id + "y"]]))}));
assert.deepEqual([narrowed.status, answerOf(secondBook, narrowed.receipt.code)], ["obtained", true]);
assert.equal(answerOf(secondBook, carry(0, "review-false.json").receipt.code), false);

console.log(JSON.stringify({restart_v2_consumer: "passed", separateProcesses: processes, firstEditionSpend: captured.receipt.spent, carriedSpend: 3,
  settledWithoutASurePlan: true, heldOnEstablishedGrounds: open.reason, freeObservationAskedFor: missing.needs.fact,
  stalePremisesHeld: 11, signedIncompleteMapStillAnswers: true, independentRecordSaysOtherwise: true, externalDeliveryMeasured: false, work_directory: work}));
