// Every result compare, directions and decide actually return must be one of the shapes index.d.ts declares.
// The validators below are written from the declared types, not from the implementation, and the
// run fails unless every declared branch was reached, so it cannot pass by never meeting one.
// Run in a directory with the package installed: node output-shapes.mjs
import assert from "node:assert/strict";
import {compare, decide, directions} from "@verifyrun/phaseline";

let seed = 20261202;
const rand = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed * n / 2 ** 32); };
const pick = list => list[rand(list.length)];
const keysOf = value => JSON.stringify(Object.keys(value));
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isValue = value => typeof value === "boolean" || Number.isSafeInteger(value);

// type Witness = Record<string, boolean | number>
const isWitness = value => isObject(value) && Object.values(value).every(isValue);

// type Change: five variants, all five fields always present in this order.
function changeVariant(change) {
  if (!isObject(change) || keysOf(change) !== '["id","kind","witness","before","after"]' || typeof change.id !== "string") return undefined;
  const {kind, witness, before, after} = change;
  if (kind === "changed" && isWitness(witness) && typeof before === "boolean" && typeof after === "boolean")
    return before === after ? undefined : "changed";
  if (kind === "added" && isWitness(witness) && before === "absent" && after === true) return "added with a witness";
  if (kind === "added" && witness === null && before === "absent" && after === false) return "added, witness null";
  if (kind === "withdrawn" && isWitness(witness) && before === true && after === "absent") return "withdrawn with a witness";
  if (kind === "withdrawn" && witness === null && before === false && after === "absent") return "withdrawn, witness null";
  return undefined;
}

// type GuaranteeDirections: three kinds; count is decimal text and witness is null exactly when it is "0".
function directionVariant(entry) {
  if (!isObject(entry) || keysOf(entry) !== '["id","kind","inputs","lost","gained"]' || typeof entry.id !== "string" || !/^[1-9][0-9]*$/.test(entry.inputs)) return undefined;
  const side = part => {
    if (!isObject(part) || keysOf(part) !== '["count","witness"]') return undefined;
    if (part.count === "0") return part.witness === null ? "none" : undefined;
    return typeof part.count === "string" && /^[1-9][0-9]*$/.test(part.count) && isWitness(part.witness) ? "some" : undefined;
  };
  const lost = side(entry.lost), gained = side(entry.gained);
  if (!lost || !gained) return undefined;
  if (entry.kind === "changed") return lost === "none" && gained === "none" ? undefined : "changed, lost " + lost + ", gained " + gained;
  if (entry.kind === "added") return lost === "none" ? "added, gained " + gained : undefined;
  if (entry.kind === "withdrawn") return gained === "none" ? "withdrawn, lost " + lost : undefined;
  return undefined;
}

// interface Binding: source and owner, then only the optional words that were written.
const bindingFields = ["source", "owner", "unit", "range", "latest", "standing", "atEvent", "within"];
function isBinding(binding, extra = []) {
  if (!isObject(binding) || typeof binding.source !== "string" || typeof binding.owner !== "string") return false;
  if (Object.keys(binding).some(key => ![...bindingFields, ...extra].includes(key))) return false;
  if ("unit" in binding && typeof binding.unit !== "string") return false;
  if ("range" in binding && !(Array.isArray(binding.range) && binding.range.length === 2 && binding.range.every(Number.isSafeInteger))) return false;
  if (["latest", "standing", "atEvent"].some(key => key in binding && binding[key] !== true)) return false;
  if ("atEvent" in binding && !("standing" in binding)) return false;
  return !("within" in binding) || Number.isSafeInteger(binding.within);
}

// type BindingChange: three variants, never both null.
function bindingVariant(change) {
  if (!isObject(change) || keysOf(change) !== '["id","before","after"]' || typeof change.id !== "string") return undefined;
  if (change.before === null) return isBinding(change.after) ? "declared only in the new file" : undefined;
  if (change.after === null) return isBinding(change.before) ? "declared only in the old file" : undefined;
  return isBinding(change.before) && isBinding(change.after) ? "declared in both files" : undefined;
}

// interface Need and type Action.
function needVariant(need) {
  if (!isBinding(need, ["fact", "reason", "observations"]) || typeof need.fact !== "string") return undefined;
  if (!("reason" in need)) return "observations" in need ? undefined : "no record";
  if (need.reason === "invalid_evidence" || need.reason === "expired_evidence") return "observations" in need ? undefined : need.reason;
  if (need.reason !== "conflicting_evidence" || !Array.isArray(need.observations) || need.observations.length !== 2) return undefined;
  const timed = need.standing === true;
  const fits = need.observations.every(seen => isObject(seen) && keysOf(seen) === (timed ? '["at","recorded","value"]' : '["recorded","value"]') &&
    Number.isSafeInteger(seen.recorded) && (!timed || Number.isSafeInteger(seen.at)) && isValue(seen.value));
  return fits && need.observations[0].value !== need.observations[1].value ? "conflicting_evidence" : undefined;
}
function actionVariant(action, reached) {
  if (!isObject(action)) return undefined;
  if (action.status === "release" || action.status === "withhold") return keysOf(action) === '["status"]' ? action.status : undefined;
  if (action.status !== "hold" || keysOf(action) !== '["status","needs"]' || !Array.isArray(action.needs) || !action.needs.length) return undefined;
  for (const need of action.needs) {
    const variant = needVariant(need);
    if (variant === undefined) return undefined;
    reached.add("need: " + variant);
  }
  return "hold";
}

const facts = ["a", "b", "c"], words = ["", "", " latest", " standing", " standing at event", " within 2", " latest within 2", " standing within 2"];
function condition(depth = 0) {
  const roll = rand(depth > 2 ? 4 : 9);
  if (roll === 0) return pick(["true", "false"]);
  if (roll <= 2) return pick(facts);
  if (roll === 3) return "n " + pick(["<", "<=", ">", ">=", "="]) + " " + rand(6) + " items";
  if (roll === 4) return "not " + (rand(2) ? pick(facts) : "(" + condition(depth + 1) + ")");
  if (roll <= 6) return "(" + condition(depth + 1) + " " + pick(["and", "or"]) + " " + condition(depth + 1) + ")";
  if (roll === 7) return "((" + condition(depth + 1) + ") unless " + pick(facts) + ")"; // one unless per condition
  return pick(facts) + " " + pick(["and", "or"]) + " " + pick(facts);
}
function edition() {
  const lines = facts.map(fact => `fact ${fact} from desk.${fact} owner ${pick(["lead", "lead", "lead", "successor"])}${pick(words)}`);
  lines.push("fact n in items range 0..9 from desk.n owner lead" + pick(words));
  if (rand(3) === 0) lines.push("fact spare from desk.spare owner lead");
  const guarantees = ["admit", "archive", "refund"].filter(() => rand(4) !== 0);
  if (!guarantees.length) guarantees.push("admit");
  for (const guarantee of guarantees) lines.push(`guarantee ${guarantee} when ${condition()}`);
  return lines.join("\n") + "\n";
}
function record() {
  const fact = pick([...facts, "n"]);
  const value = rand(12) === 0 ? pick(["yes", 99, null]) : fact === "n" ? rand(10) : Boolean(rand(2));
  return {subject: pick(["s", "s", "s", "t"]), at: rand(7), recorded: rand(12), source: "desk." + fact, by: pick(["lead", "lead", "lead", "other"]), value};
}

const reached = new Set();
let comparisons = 0, decisions = 0;
for (let i = 0; i < 6000; i++) {
  const older = edition(), newer = rand(8) === 0 ? older : edition();
  const result = compare(older, newer);
  comparisons++;
  assert.equal(keysOf(result), '["status","changes","bindings"]');
  assert.equal(result.status, result.changes.length || result.bindings.length ? "review" : "preserved");
  reached.add("status: " + result.status + (result.status === "review" && !result.changes.length ? " with only bindings" : ""));
  for (const change of result.changes) {
    const variant = changeVariant(change);
    assert.ok(variant, "compare returned a change outside the declared type: " + JSON.stringify(change));
    reached.add("change: " + variant);
  }
  for (const change of result.bindings) {
    const variant = bindingVariant(change);
    assert.ok(variant, "compare returned a binding change outside the declared type: " + JSON.stringify(change));
    reached.add("binding: " + variant);
  }
  // interface Directions: compare's status and bindings, and one entry for each change in the same order.
  const counted = directions(older, newer);
  assert.equal(keysOf(counted), '["status","guarantees","bindings"]');
  assert.deepEqual([counted.status, counted.bindings], [result.status, result.bindings]);
  assert.deepEqual(counted.guarantees.map(entry => [entry.id, entry.kind]), result.changes.map(change => [change.id, change.kind]));
  for (const entry of counted.guarantees) {
    const variant = directionVariant(entry);
    assert.ok(variant, "directions returned an entry outside the declared type: " + JSON.stringify(entry));
    reached.add("direction: " + variant);
  }
}
for (let i = 0; i < 6000; i++) {
  const at = rand(7), subjectCase = {subject: "s", at, asOf: at + rand(9), records: Array.from({length: rand(7)}, record)};
  const explain = rand(4) === 0, answer = decide(edition(), subjectCase, {explain});
  decisions++;
  if (explain) {
    assert.equal(keysOf(answer), '["actions","undeclaredSourceRecords"]');
    assert.ok(Number.isSafeInteger(answer.undeclaredSourceRecords) && answer.undeclaredSourceRecords >= 0);
  }
  for (const action of Object.values(explain ? answer.actions : answer)) {
    const variant = actionVariant(action, reached);
    assert.ok(variant, "decide returned an action outside the declared type: " + JSON.stringify(action));
    reached.add("action: " + variant);
  }
}

const declared = [
  "status: preserved", "status: review", "status: review with only bindings",
  "change: changed", "change: added with a witness", "change: added, witness null", "change: withdrawn with a witness", "change: withdrawn, witness null",
  "binding: declared in both files", "binding: declared only in the new file", "binding: declared only in the old file",
  "direction: changed, lost some, gained none", "direction: changed, lost none, gained some", "direction: changed, lost some, gained some",
  "direction: added, gained some", "direction: added, gained none", "direction: withdrawn, lost some", "direction: withdrawn, lost none",
  "action: release", "action: withhold", "action: hold",
  "need: no record", "need: conflicting_evidence", "need: invalid_evidence", "need: expired_evidence",
];
assert.deepEqual([...reached].sort(), [...declared].sort(), "every declared branch, and no other, must be reached");
console.log(JSON.stringify({output_shapes: "passed", comparisons, decisions, branches_reached: declared.length}));
