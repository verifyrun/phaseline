// A strict TypeScript consumer of the installed package. It compiles only while the published
// types describe every real compare result, and it then runs each branch: a guarantee added and
// withdrawn with and without a witness, a changed guarantee, an equivalent rewording and an
// owner-only change. The expected values are the established compare output, compared as JSON text.
import {compare, directions, type BindingChange, type Change, type Comparison, type Directions, type GuaranteeDirections, type Witness} from "@verifyrun/phaseline";

function same(actual: unknown, expected: unknown, label: string): void {
  const got = JSON.stringify(actual), want = JSON.stringify(expected);
  if (got !== want) throw new Error(label + "\n  got      " + got + "\n  expected " + want);
}

// The safe reading. Every field is used only after its branch is established, and the final
// assignment to never fails to compile if the type ever gains a branch this does not handle.
function describe(change: Change): string {
  switch (change.kind) {
    case "changed": {
      const facts: string[] = Object.keys(change.witness);
      const before: boolean = change.before, after: boolean = change.after;
      return change.id + " changed on " + JSON.stringify(facts) + ": " + before + " -> " + after;
    }
    case "added": {
      const before: "absent" = change.before;
      if (change.witness === null) { const after: false = change.after; return change.id + " added, " + before + " -> " + after + ", true on no input"; }
      const after: true = change.after, witness: Witness = change.witness;
      return change.id + " added, " + before + " -> " + after + " on " + JSON.stringify(witness);
    }
    case "withdrawn": {
      const after: "absent" = change.after;
      if (change.witness === null) { const before: false = change.before; return change.id + " withdrawn, " + before + " -> " + after + ", was true on no input"; }
      const before: true = change.before, witness: Witness = change.witness;
      return change.id + " withdrawn, " + before + " -> " + after + " on " + JSON.stringify(witness);
    }
    default: { const unhandled: never = change; return unhandled; }
  }
}

function owners(change: BindingChange): string {
  const name = (side: BindingChange["before"]) => side === null ? "undeclared" : side.owner;
  return change.id + ": " + name(change.before) + " -> " + name(change.after);
}

// The same edit read one way. A count is decimal text, and its witness is null when it is "0".
function oneWay(entry: GuaranteeDirections): string {
  const first = (witness: Witness | null) => witness === null ? "" : " first on " + JSON.stringify(witness);
  return entry.id + " " + entry.kind + " over " + entry.inputs + ": lost " + BigInt(entry.lost.count) + first(entry.lost.witness) +
    ", gained " + BigInt(entry.gained.count) + first(entry.gained.witness);
}
// Every promise of the old file survives when no guarantee loses an input.
const survives = (report: Directions): boolean => report.guarantees.every(entry => entry.lost.witness === null);

// The unsafe narrowings the 0.5.0-rc.54 types allowed. Each directive fails the build if the
// line below it ever compiles again. This function is never called.
export function unsafe(change: Change, binding: BindingChange, entry: GuaranteeDirections): void {
  // @ts-expect-error a direction in which nothing changed has a null witness.
  Object.keys(entry.lost.witness);
  // @ts-expect-error a count is decimal text, not a number.
  const total: number = entry.gained.count; void total;
  // @ts-expect-error witness is null when there is no input, so a test for undefined does not make it an object.
  if (change.witness !== undefined) Object.keys(change.witness);
  // @ts-expect-error before is "absent" for an added guarantee, so it is not a boolean.
  if (change.before !== undefined) { const before: boolean = change.before; void before; }
  // @ts-expect-error after is "absent" for a withdrawn guarantee, so it is not a boolean.
  if (change.after !== undefined) { const after: boolean = change.after; void after; }
  // @ts-expect-error a fact declared in only the new rule file has no earlier binding.
  void binding.before.owner;
  // @ts-expect-error a fact declared in only the old rule file has no later binding.
  void binding.after.owner;
}

const issued = "fact a from desk.a owner lead\nfact b from desk.b owner lead\nguarantee admit when a and b\n";
const neverTrue = issued + "guarantee archive when false\n";
const sometimesTrue = issued + "guarantee archive when a\n";
const alwaysTrue = issued + "guarantee archive when true\n";
// The rule text of the frozen public reproducer (issue #22 and tests/standalone-qualification/old-types.mts).
const reported = "fact ok from desk.ok owner lead missing hold_dependents\nguarantee admit when ok";
const reportedAmended = reported + "\nguarantee archive when false";

// In every added and withdrawn case below admit is retained: it is declared the same way in both
// rule files, so it must not appear in changes. The exact comparison of the whole result checks that.
const cases: {label: string; old: string; new: string; expected: Comparison; reads: string[]}[] = [
  {label: "the reported edit: added, true on no input", old: reported, new: reportedAmended, reads: ["archive added, absent -> false, true on no input"],
    expected: {status: "review", changes: [{id: "archive", kind: "added", witness: null, before: "absent", after: false}], bindings: []}},
  {label: "the reported edit reversed: withdrawn, was true on no input", old: reportedAmended, new: reported, reads: ["archive withdrawn, false -> absent, was true on no input"],
    expected: {status: "review", changes: [{id: "archive", kind: "withdrawn", witness: null, before: false, after: "absent"}], bindings: []}},
  {label: "retained: the same rule file twice", old: issued, new: issued, reads: [],
    expected: {status: "preserved", changes: [], bindings: []}},
  {label: "added, true on no input", old: issued, new: neverTrue, reads: ["archive added, absent -> false, true on no input"],
    expected: {status: "review", changes: [{id: "archive", kind: "added", witness: null, before: "absent", after: false}], bindings: []}},
  {label: "withdrawn, was true on no input", old: neverTrue, new: issued, reads: ["archive withdrawn, false -> absent, was true on no input"],
    expected: {status: "review", changes: [{id: "archive", kind: "withdrawn", witness: null, before: false, after: "absent"}], bindings: []}},
  {label: "added with a witness", old: issued, new: sometimesTrue, reads: ["archive added, absent -> true on {\"a\":true}"],
    expected: {status: "review", changes: [{id: "archive", kind: "added", witness: {a: true}, before: "absent", after: true}], bindings: []}},
  {label: "withdrawn with a witness", old: sometimesTrue, new: issued, reads: ["archive withdrawn, true -> absent on {\"a\":true}"],
    expected: {status: "review", changes: [{id: "archive", kind: "withdrawn", witness: {a: true}, before: true, after: "absent"}], bindings: []}},
  {label: "added, reads no fact", old: issued, new: alwaysTrue, reads: ["archive added, absent -> true on {}"],
    expected: {status: "review", changes: [{id: "archive", kind: "added", witness: {}, before: "absent", after: true}], bindings: []}},
  {label: "withdrawn, read no fact", old: alwaysTrue, new: issued, reads: ["archive withdrawn, true -> absent on {}"],
    expected: {status: "review", changes: [{id: "archive", kind: "withdrawn", witness: {}, before: true, after: "absent"}], bindings: []}},
  {label: "changed", old: issued, new: issued.replace("a and b", "a or b"), reads: ["admit changed on [\"a\",\"b\"]: false -> true"],
    expected: {status: "review", changes: [{id: "admit", kind: "changed", witness: {a: false, b: true}, before: false, after: true}], bindings: []}},
  {label: "changed, reads no fact", old: alwaysTrue, new: neverTrue, reads: ["archive changed on []: true -> false"],
    expected: {status: "review", changes: [{id: "archive", kind: "changed", witness: {}, before: true, after: false}], bindings: []}},
  {label: "equivalent rewording", old: issued, new: issued.replace("a and b", "b and a"), reads: [],
    expected: {status: "preserved", changes: [], bindings: []}},
  {label: "owner-only change", old: issued, new: issued.replace("desk.a owner lead", "desk.a owner successor"), reads: [],
    expected: {status: "review", changes: [], bindings: [{id: "a", before: {source: "desk.a", owner: "lead"}, after: {source: "desk.a", owner: "successor"}}]}},
];

for (const item of cases) {
  const result: Comparison = compare(item.old, item.new);
  same(result, item.expected, item.label);
  same(result.changes.map(describe), item.reads, item.label + ", read through the safe narrowing");
}
const ownerOnly = compare(issued, issued.replace("desk.a owner lead", "desk.a owner successor"));
same(ownerOnly.bindings.map(owners), ["a: lead -> successor"], "owner-only change, read through the safe narrowing");
const declared = compare(issued, issued + "fact c from desk.c owner lead\n");
same(declared.bindings.map(owners), ["c: undeclared -> lead"], "a fact declared only in the new rule file");
const removed = compare(issued + "fact c from desk.c owner lead\n", issued);
same(removed.bindings.map(owners), ["c: lead -> undeclared"], "a fact declared only in the old rule file");

// One-way readings of the same edits. and to or keeps every promise and adds two releases; the
// reverse takes two away; the reported edit adds a guarantee that releases nothing.
const widened = directions(issued, issued.replace("a and b", "a or b")), narrowed = directions(issued.replace("a and b", "a or b"), issued);
same(widened, {status: "review", guarantees: [{id: "admit", kind: "changed", inputs: "4", lost: {count: "0", witness: null},
  gained: {count: "2", witness: {a: false, b: true}}}], bindings: []}, "and to or, counted");
same(narrowed, {status: "review", guarantees: [{id: "admit", kind: "changed", inputs: "4", lost: {count: "2", witness: {a: false, b: true}},
  gained: {count: "0", witness: null}}], bindings: []}, "or to and, counted");
same([survives(widened), survives(narrowed)], [true, false], "which edit keeps every existing promise");
same(widened.guarantees.map(oneWay), ["admit changed over 4: lost 0, gained 2 first on {\"a\":false,\"b\":true}"], "and to or, read one way");
same(directions(reported, reportedAmended), {status: "review", guarantees: [{id: "archive", kind: "added", inputs: "1",
  lost: {count: "0", witness: null}, gained: {count: "0", witness: null}}], bindings: []}, "the reported edit, counted");
const reboundCount = directions(issued, issued.replace("desk.a owner lead", "desk.a owner successor"));
same([reboundCount.status, reboundCount.guarantees.length, reboundCount.bindings.map(owners)], ["review", 0, ["a: lead -> successor"]], "owner-only change, counted");
same(directions(issued, issued.replace("a and b", "b and a")), {status: "preserved", guarantees: [], bindings: []}, "equivalent rewording, counted");

// The reported loop, written safely: absence and a null witness are handled, not assumed away.
const handled: string[] = [];
for (const [older, newer] of [[reported, reportedAmended], [reportedAmended, reported]] as const) {
  for (const change of compare(older, newer).changes) {
    const previous: boolean | "absent" = change.before;
    const inputs: string[] = change.witness === null ? [] : Object.keys(change.witness);
    handled.push(change.kind + ": previous " + previous + ", inputs " + JSON.stringify(inputs));
  }
}
same(handled, ["added: previous absent, inputs []", "withdrawn: previous false, inputs []"], "the reported loop, written safely");

console.log(JSON.stringify({strict_compare_consumer: "passed", comparisons: cases.length + 5, one_way_readings: 5,
  added_without_witness: cases[0]!.expected.changes[0], withdrawn_without_witness: cases[1]!.expected.changes[0]}));
