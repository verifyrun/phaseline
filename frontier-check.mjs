// The frontier command against a separate brute-force program (frontier-brute.mjs).
// node frontier-check.mjs         the packaged check: all lists on two kinds, most settings on three
// node frontier-check.mjs --all   every list on two and three kinds, with counts (see the seconds it prints)
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const path = name => fileURLToPath(new URL(name, import.meta.url));
const run = (...words) => spawnSync(process.execPath, [path("phase.mjs"), "frontier", ...words], {encoding: "utf8"});

// The command on the packaged observer: three worlds of rank 1, three memory states.
const sample = run(path("frontier-observer.phase"), "--mistakes", "1");
assert.equal(sample.status, 2, sample.stderr);
const answered = JSON.parse(sample.stdout);
assert.equal(answered.status, "not_attainable");
assert.deepEqual(answered.limits, {rank: 1, fewestMistakes: 2});
assert.equal(answered.frontier.memory.needs, 4);
assert.equal(answered.frontier.questions.needs, 1);
assert.equal(answered.frontier.list.onlyBy, "store_manager");
assert.equal(run(path("frontier-observer.phase"), "--mistakes", "2").status, 2);   // one spare allows one mistake
assert.equal(run(path("frontier-observer.phase"), "--mistakes", "-1").status, 1);
assert.equal(run(path("frontier-observer.phase")).status, 1);

const {frontier} = await import("./frontier.mjs");
const brute = await import("./frontier-brute.mjs");
const {MORE} = brute;
const file = readFileSync(path("frontier-observer.phase"), "utf8");
const change = (...pairs) => pairs.reduce((text, [from, to]) => {
  assert(text.includes(from), from);
  return text.replace(from, to);
}, file);

// The known instance: "yes on exactly one of three kinds" has rank 1, needs four states to stay
// at one mistake, and with three states two mistakes are the least.
assert.equal(frontier(change(["memory 3", "memory free"]), 1).status, "attainable");
assert.equal(frontier(change(["memory 3", "memory 4"]), 1).status, "attainable");
assert.equal(frontier(change(["memory 3", "memory 4"]), 1).least.memory.least, 4);
assert.equal(frontier(change(["spares 1", "spares 2"]), 2).status, "attainable");
assert.equal(frontier(change(["spares 1", "spares 2"]), 1).status, "not_attainable");
assert.equal(brute.someMachine(3, 3, [1, 2, 4], 1, 1, true), false);
assert.equal(brute.someMachine(3, 3, [1, 2, 4], 2, 1, true), true);
assert.equal(brute.someMachine(3, 4, [1, 2, 4], 1, 1, true), true);
// A question cannot take the memory below one state per world, but it can save the fourth state.
assert.equal(frontier(change(["questions 0", "questions 1"]), 1).status, "attainable");
assert.equal(brute.someMachine(3, 3, [1, 2, 4], 1, 2, true), true);
const twoStates = frontier(change(["questions 0", "questions 9"], ["memory 3", "memory 2"]), 1);
assert.equal(twoStates.limits.fewestMistakes, null);
assert.equal(twoStates.frontier.questions.needs, null);

// What cannot be read is refused, and so is a world that leaves a kind out.
for (const pairs of [[["credit no\n", "\n"]], [["memory 3", ""]], [["memory 3", "memory 0"]], [["given by store_manager", ""]],
    [["kinds return", ""]], [["spares 1", "spares 1\nspares 2"]], [["spares 1", "spares -1"]], [["spares 1", "budget 1"]],
    [["exchange_only: refund no", "exchange_only: refund yes"], ["exchange yes", "exchange no"]], [["credit_only", "refund_only"]],
    [["kinds refund,", "kinds refund, refund,"]], [["world credit_only: refund no", "world credit_only: refund maybe"]]])
  assert.throws(() => frontier(change(...pairs), 1), Error, JSON.stringify(pairs));
for (const mistakes of [-1, 0.5, "1", undefined, Infinity]) assert.throws(() => frontier(file, mistakes));
assert.throws(() => frontier(file.replace(/^world .+$/gm, ""), 1));
const many = n => "kinds a, b, c, d, e\n" + Array.from({length: n}, (_, i) => "world w" + i + ": " + [..."abcde"].map((k, x) => k + (i >> x & 1 ? " yes" : " no")).join(", ")).join("\n") +
  "\nspares 1\nquestions 0\nmemory 6\nkinds come once\ngiven by owner\n";
assert.throws(() => frontier(many(17), 1), /1 to 16/);

// Compare with the brute force.
const all = process.argv.includes("--all"), started = Date.now();
const letters = ["a", "b", "c"], tally = {};
const add = (name, n = 1) => { tally[name] = (tally[name] ?? 0) + n; };
const bits = list => [...Array(8).keys()].filter(w => list >> w & 1);
const tables = new Map();
// Least mistakes for every list, from the brute force alone. MORE - 1 stands for 4 or more.
function table(kinds, returning, memory, starts) {
  if (memory === "free") {
    const key = kinds + "free" + returning + starts;
    if (!tables.has(key)) {
      const memo = new Map(), asked = new Map(), least = [];
      const cases = returning ? kinds + 2 : kinds;
      for (let list = 1; list < 2 ** (1 << kinds); list++) least[list] = brute.playQuestions(kinds, bits(list), Math.log2(starts), cases, returning, memo, asked);
      tables.set(key, least);
    }
    return tables.get(key);
  }
  starts = Math.min(starts, memory);
  const key = [kinds, returning, memory, starts].join();
  if (!tables.has(key)) {
    if (memory <= 2) {
      const {machines, least} = brute.everyMachine(kinds, memory, returning);
      add("machines written out in full", machines);
      least.forEach((row, n) => { if (n) tables.set([kinds, returning, memory, n].join(), row); });
    } else {
      const easier = starts < memory && all ? table(kinds, returning, memory, starts === 1 ? 2 : memory) : undefined;
      const {least, atLeast, searched, positions, open} = brute.everyList(kinds, memory, starts, returning, 3,
        {limit: memory > 4 ? 10_000_000 : Infinity, easier: easier && {atLeast: easier.atLeast}});
      least.atLeast = atLeast;
      add("lists searched machine by machine", searched);
      add("positions in those searches", positions);
      if (open) add("lists left open by the brute force: " + memory + " states, " + starts + " starts", open);
      if (all) console.error(key, searched, positions, "open", open, Math.round((Date.now() - started) / 1000) + " s");
      tables.set(key, least);
    }
  }
  return tables.get(key);
}
const beats = new Map();

function compare(kinds, list, returning, memory, questions, e, changes) {
  const names = letters.slice(0, kinds), worlds = bits(list), word = (w, x) => w >> x & 1 ? "yes" : "no";
  const truth = Object.fromEntries(worlds.map(w => ["w" + w, Object.fromEntries(names.map((k, x) => [k, word(w, x)]))]));
  const source = ["kinds " + names, ...worlds.map(w => "world w" + w + ": " + names.map((k, x) => k + " " + word(w, x)).join(", ")),
    "spares " + e, "questions " + questions, "memory " + memory, returning ? "kinds return" : "kinds come once", "given by owner"].join("\n");
  const at = [source, "promise " + e].join("\n"), same = (a, b, what) => assert.deepEqual(a, b, what + "\n" + at);
  const starts = 2 ** questions, expected = table(kinds, returning, memory, starts)[list];
  if (expected === undefined) { add("settings the brute force could not settle"); return; }
  changes ||= memory === "free" && expected > e;   // these need no large machine tables
  const got = frontier(source, e, {changes});
  add("settings compared");
  same(got.status, expected <= e ? "attainable" : "not_attainable", "verdict");
  const fewest = got.limits.fewestMistakes;
  if (expected <= 3) same(fewest, expected, "fewest mistakes"); else assert(fewest === null || fewest > 3, at);
  if (expected <= e) {
    add("attainable");
    const most = brute.replayProcedure(got.procedure, truth, returning, {questions, memory: memory === "free" ? Infinity : memory});
    assert(most <= e, "procedure\n" + at);
    add("procedures replayed");
  } else {
    add("not attainable");
    const {against, anyProcedure: any} = got.play;
    assert(brute.replayTranscript(against.procedure, against, truth, returning, e), "transcript\n" + at);
    add("breaking sequences replayed");
    if (any.how === "forcing_tree") {
      for (const set of any.sets) assert(brute.replayTree(set.tree, Object.fromEntries(set.worlds.map(w => [w, truth[w]])), e), "tree\n" + at);
      assert(brute.everySplitKeeps(any.worlds, any.parts, any.sets.map(set => set.worlds)), "splits\n" + at);
      add("forcing trees replayed", any.sets.length);
    } else if (any.how === "rounds" && (kinds * memory <= 4 || (all && kinds * memory <= 6))) {
      const key = [kinds, memory, any.worlds, e].join();
      if (!beats.has(key)) {
        const sequence = Array.from({length: any.rounds}, () => any.repeat.map(k => names.indexOf(k))).flat();
        const {beaten, machines} = brute.sequenceBeatsEveryMachine(kinds, memory, any.worlds.map(w => Number(w.slice(1))), e, sequence);
        beats.set(key, beaten);
        add("fixed sequences played against every machine");
        add("machines beaten by them", machines);
      }
      assert(beats.get(key), "rounds\n" + at);
    }
  }
  if (!changes) return;
  // Every change, one resource at a time, from the brute-force tables.
  const fits = (value, memory, questions, sub = list) => { const t = table(kinds, returning, memory, 2 ** questions);
    return t[sub] !== undefined ? t[sub] <= value : t.atLeast[sub] > value ? false : undefined; };
  const first = (low, high, ok) => { for (let v = low; v <= high; v++) { const yes = ok(v); if (yes === undefined) return undefined; if (yes) return v; } return null; };
  const check = (mine, theirs, what) => {
    if (theirs === undefined) { add("single changes the brute force could not settle"); return; }
    same(mine, theirs, what);
    add("single changes compared");
  };
  const most = Math.ceil(Math.log2(worlds.length));
  const memories = low => first(low, 8, m => fits(e, m, questions));
  if (expected <= e) {
    same(got.least.spares.least, expected, "least spares");
    check(got.least.questions.least, first(0, questions, q => fits(e, memory, q)), "least questions");
    check(got.least.memory.least, memories(1), "least memory");
  } else {
    same(got.frontier.spares.needs, null, "spares alone, when the promise already allows no more");
    check(got.frontier.questions.needs, first(questions + 1, Math.max(most, questions + 1), q => fits(e, memory, q)), "questions needed");
    if (memory !== "free") check(got.frontier.memory.needs, fits(e, "free", questions) ? memories(memory + 1) : null, "memory needed");
    let best = 0, ways = 0;
    for (let sub = list - 1 & list; sub; sub = sub - 1 & list) if (fits(e, memory, questions, sub)) {
      const n = bits(sub).length;
      if (n > best) { best = n; ways = 0; }
      if (n === best) ways++;
    }
    check([got.frontier.list.ruleOut, got.frontier.list.ways], [worlds.length - best, ways], "worlds to rule out");
    // The spares that would do, once the promise allows as many mistakes.
    if (expected <= 3) same(frontier(source, 3).frontier.spares.needs, expected, "spares needed under a promise of three");
  }
}

for (let list = 1; list < 16; list++) assert.equal(brute.everyStrategyTwoKinds(bits(list)), brute.playCases(2, bits(list), 2, false));
if (all) for (const returning of [true, false]) {
  // Two ways of brute force agree with each other where both can run.
  for (const [kinds, memory] of [[2, 1], [2, 2], [2, 3], [3, 1], [3, 2]]) {
    const {machines, least} = brute.everyMachine(kinds, memory, returning);
    add("machines written out in full, agreement of the two methods", machines);
    for (let starts = 1; starts <= memory; starts++) {
      const built = brute.everyList(kinds, memory, starts, returning, 3).least;
      for (let list = 1; list < built.length; list++) assert.equal(Math.min(least[starts][list], 4), built[list]);
      add("lists where the two methods of brute force agree", built.length - 1);
    }
    console.error("both methods agree", kinds, memory, returning, Math.round((Date.now() - started) / 1000) + " s");
  }
}
for (const kinds of [2, 3]) for (const returning of [true, false])
  for (const memory of kinds === 2 || all ? [1, 2, 3, 4, "free"] : [2, 3, "free"])
    for (const questions of all ? [0, 1, 2, 3] : kinds === 2 ? [0, 1, 2] : memory === 3 ? [0] : [0, 1])
      for (let e = 0; e < 4; e++) for (let list = 1; list < 2 ** (1 << kinds); list++)
        if (all || kinds === 2 || (list * 7 + e) % 5 === 0) compare(kinds, list, returning, memory, questions, e, all || kinds === 2);
if (all) console.log(JSON.stringify({...tally, seconds: Math.round((Date.now() - started) / 1000)}, null, 2));
else assert(tally["settings compared"] > 2500, JSON.stringify(tally));
console.log("frontier: " + tally["settings compared"] + " settings agree with the brute force");
