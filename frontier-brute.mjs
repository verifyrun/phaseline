// Brute force for the frontier calculator. It imports nothing from it and uses none of its
// shortcuts: no rank, no covering count, no pigeonhole, no rule about when to change state.
// A world is an integer; bit x is the right answer for kind x. A list is an array of worlds.
// Mistakes are counted up to MORE, which stands for "MORE or more, or without limit".
export const MORE = 5;

// 1. Memory costs nothing: play the whole game. A strategy is any function of the history, so
// the best strategy is found by letting the observer choose afresh after every history.
// The opponent may stop, may bring back a kind when kinds return, and shows any answer that
// at least one listed world still allows. "cases" is how many cases it may send.
export function playCases(kinds, worlds, cases, returning, shown = 0, memo = new Map()) {
  if (!cases) return 0;
  const key = worlds.join() + "/" + cases + "/" + (returning ? "" : shown);
  if (memo.has(key)) return memo.get(key);
  let worst = 0;
  for (let kind = 0; kind < kinds; kind++) {
    if (!returning && shown >> kind & 1) continue;
    let best = Infinity;
    for (const answer of [0, 1]) {
      let forced = 0;
      for (const truth of [0, 1]) {
        const left = worlds.filter(world => (world >> kind & 1) === truth);
        if (left.length) forced = Math.max(forced, (answer !== truth) + playCases(kinds, left, cases - 1, returning, shown | 1 << kind, memo));
      }
      best = Math.min(best, forced);
    }
    worst = Math.max(worst, best);
  }
  memo.set(key, worst);
  return worst;
}
// Every yes/no question there is: any set of the listed worlds, useless ones included.
export function playQuestions(kinds, worlds, questions, cases, returning, memo = new Map(), asked = new Map()) {
  if (!questions) return playCases(kinds, worlds, cases, returning, 0, memo);
  const key = questions + "/" + worlds.join();
  if (asked.has(key)) return asked.get(key);
  let best = Infinity;
  for (let question = 0; question < 2 ** worlds.length; question++) {
    let forced = 0;
    for (const reply of [0, 1]) {
      const left = worlds.filter((_, index) => (question >> index & 1) === reply);
      if (left.length) forced = Math.max(forced, playQuestions(kinds, left, questions - 1, cases, returning, memo, asked));
    }
    best = Math.min(best, forced);
  }
  asked.set(key, best);
  return best;
}
// The same for two kinds that each come once, with every strategy written out as a table.
// First case: an answer per kind. Second case: an answer per (first kind, answer shown).
export function everyStrategyTwoKinds(worlds) {
  let best = Infinity;
  for (let table = 0; table < 64; table++) {
    let worst = 0;
    for (const world of worlds) for (const first of [0, 1]) {
      const a = world >> first & 1, b = world >> 1 - first & 1;
      worst = Math.max(worst, ((table >> first & 1) !== a) + ((table >> 2 + 2 * first + a & 1) !== b));
    }
    best = Math.min(best, worst);
  }
  return best;
}

// 2. Memory is counted: a procedure is a machine. In each state it has an answer for each kind,
// and a next state for each kind and each answer shown, whether or not it was right.
// The most mistakes an opponent can cause in this world from each state.
function mistakes(kinds, states, answer, next, world, returning, out) {
  if (returning) {
    out.fill(0);
    for (let changed = true; changed;) {
      changed = false;
      for (let s = 0; s < states; s++) for (let x = 0; x < kinds; x++) {
        const truth = world >> x & 1, i = s * kinds + x;
        const value = Math.min(MORE, out[next[2 * i + truth]] + (answer[i] !== truth ? 1 : 0));
        if (value > out[s]) { out[s] = value; changed = true; }
      }
    }
  } else {
    const from = (s, shown) => {
      let most = 0;
      for (let x = 0; x < kinds; x++) if (!(shown >> x & 1)) {
        const truth = world >> x & 1, i = s * kinds + x;
        most = Math.max(most, (answer[i] !== truth ? 1 : 0) + from(next[2 * i + truth], shown | 1 << x));
      }
      return most;
    };
    for (let s = 0; s < states; s++) out[s] = from(s, 0);
  }
}
// Write out every machine with this many states. For every list at once, the least worst number
// of mistakes, by how many different states the answers to questions may lead to:
// table[starts][list], where a list is a set of worlds written as bits.
export function everyMachine(kinds, states, returning) {
  const worldCount = 1 << kinds, lists = 1 << worldCount, cells = states * kinds;
  const answer = new Uint8Array(cells), next = new Uint8Array(2 * cells), out = new Uint8Array(states);
  const least = Array.from({length: states + 1}, () => new Uint8Array(lists).fill(MORE));
  const kept = new Uint32Array(states * MORE);   // kept[s*MORE+e]: worlds with at most e mistakes from s
  const groups = Array.from({length: 1 << states}, (_, set) => [...Array(states).keys()].filter(s => set >> s & 1)).slice(1);
  let machines = 0;
  for (;;) {
    machines++;
    kept.fill(0);
    for (let world = 0; world < worldCount; world++) {
      mistakes(kinds, states, answer, next, world, returning, out);
      for (let s = 0; s < states; s++) for (let e = out[s]; e < MORE; e++) kept[s * MORE + e] |= 1 << world;
    }
    for (const group of groups) for (let e = 0; e < MORE; e++) {
      let covered = 0;
      for (const s of group) covered |= kept[s * MORE + e];
      if (least[group.length][covered] > e) least[group.length][covered] = e;
    }
    let i = 0;
    while (i < 2 * cells && ++next[i] === states) next[i++] = 0;
    if (i < 2 * cells) continue;
    i = 0;
    while (i < cells && ++answer[i] === 2) answer[i++] = 0;
    if (i === cells) break;
  }
  // A machine that serves a list serves every shorter one, and need not use every start.
  for (let starts = 1; starts <= states; starts++) for (let list = lists - 1; list >= 0; list--) {
    if (starts > 1) least[starts][list] = Math.min(least[starts][list], least[starts - 1][list]);
    for (let w = 0; w < worldCount; w++) if (!(list >> w & 1)) least[starts][list] = Math.min(least[starts][list], least[starts][list | 1 << w]);
  }
  return {machines, least};
}

// 3. Too many machines to write out: build them entry by entry. An entry is chosen only when
// some listed world can reach it, and every value is tried for it, so nothing is skipped. The
// one saving is that states have no names: a state never used before is tried once, not once
// per unused state. True when some machine keeps every listed world within e mistakes.
export function someMachine(kinds, states, worlds, e, starts, returning, count = {positions: 0}) {
  const cells = states * kinds, answer = new Int8Array(cells).fill(-1), next = new Int8Array(2 * cells).fill(-1);
  const shownSets = returning ? 1 : 1 << kinds, seen = new Int8Array(states * shownSets);
  const begin = worlds.map(() => 0);
  // Follow every world as far as the machine is fixed. Returns -2 on too many mistakes, -1 when
  // nothing is open, otherwise an open entry: an answer if one is open, else the state after a
  // mistake, else the state after a right answer. The order saves time and skips nothing.
  function follow() {
    let open = -1, rank = 3;
    const note = (entry, kind) => { if (kind < rank) { open = entry; rank = kind; } };
    for (let i = 0; i < worlds.length; i++) {
      const world = worlds[i];
      seen.fill(-1);
      const at = begin[i] * shownSets;
      seen[at] = 0;
      const queue = [at];
      while (queue.length) {
        const here = queue.pop(), s = Math.floor(here / shownSets), shown = here % shownSets;
        for (let x = 0; x < kinds; x++) {
          if (shown >> x & 1) continue;
          const truth = world >> x & 1, cell = s * kinds + x;
          if (answer[cell] < 0) { note(cell, 0); continue; }
          const total = seen[here] + (answer[cell] !== truth ? 1 : 0);
          if (total > e) return -2;
          const to = next[2 * cell + truth];
          if (to < 0) { note(cells + 2 * cell + truth, answer[cell] !== truth ? 1 : 2); continue; }
          const there = to * shownSets + (returning ? 0 : shown | 1 << x);
          if (total > seen[there]) { seen[there] = total; queue.push(there); }
        }
      }
    }
    return open;
  }
  function fill(used) {
    if (++count.positions > (count.limit ?? Infinity)) throw RangeError("Search limit");
    const open = follow();
    if (open === -2) return false;
    if (open === -1) return true;
    if (open < cells) {
      for (const value of [0, 1]) { answer[open] = value; if (fill(used)) return true; }
      answer[open] = -1;
    } else {
      for (let to = 0; to < Math.min(used + 1, states); to++) { next[open - cells] = to; if (fill(Math.max(used, to + 1))) return true; }
      next[open - cells] = -1;
    }
    return false;
  }
  // Every way the answers to questions can sort the worlds into starting states.
  function place(index, used) {
    if (index === worlds.length) return fill(used);
    for (let s = 0; s < Math.min(used + 1, starts, states); s++) {
      begin[index] = s;
      if (place(index + 1, Math.max(used, s + 1))) return true;
    }
    return false;
  }
  return place(0, 0);
}

// The same for every list over these kinds: least[list] mistakes, or highest + 1 for more. Two
// plain facts save repeated searches. A machine that serves a list serves every part of it, so
// what a part cannot keep the list cannot keep. And what fails with more starting states allowed
// (table "easier") fails with fewer. With a limit, a search that needs more positions leaves the
// entry undefined, and atLeast[list] still says how many mistakes were shown to be too few.
export function everyList(kinds, states, starts, returning, highest, {limit = Infinity, easier} = {}) {
  const lists = 2 ** (1 << kinds), least = Array(lists), atLeast = Array(lists).fill(0);
  const totals = {searched: 0, positions: 0, open: 0};
  const bits = list => [...Array(1 << kinds).keys()].filter(w => list >> w & 1);
  const order = [...Array(lists).keys()].slice(1).sort((a, b) => bits(a).length - bits(b).length);
  for (const list of order) {
    const worlds = bits(list), parts = worlds.map(w => list & ~(1 << w)).filter(part => part);
    let e = Math.max(0, easier?.atLeast[list] ?? 0, ...parts.map(part => atLeast[part])), open = false;
    for (; e <= highest; e++) {
      const count = {positions: 0, limit};
      totals.searched++;
      try { if (someMachine(kinds, states, worlds, e, starts, returning, count)) break; }
      catch (error) { if (!(error instanceof RangeError)) throw error; open = true; break; }
      finally { totals.positions += Math.min(count.positions, limit); }
    }
    atLeast[list] = e;
    if (open) totals.open++; else least[list] = e;
  }
  return {least, atLeast, ...totals};
}

// 4. Replays. These read the calculator's printed answers and nothing else.
// The most mistakes a printed procedure makes in any listed world, over every order of cases.
// worlds: {name: {kind: "yes"|"no"}}. Throws where the procedure does not say what to do.
export function replayProcedure(procedure, worlds, returning, limits) {
  if (Object.keys(procedure.states).length > (limits.memory ?? Infinity)) throw Error("Too many states");
  let most = 0;
  for (const [name, truth] of Object.entries(worlds)) {
    let ask = procedure.start, asked = 0;
    while (typeof ask === "object") {
      if (++asked > limits.questions) throw Error("Too many questions");
      ask = ask.isTheWorldOneOf.includes(name) ? ask.yes : ask.no;
    }
    const seen = new Map([[ask + "|", 0]]), queue = [[ask, []]];
    while (queue.length) {
      const [state, shown] = queue.pop(), total = seen.get(state + "|" + shown);
      const here = procedure.states[state];
      for (const kind of Object.keys(truth)) {
        if (shown.includes(kind)) continue;
        let to = state, now = total;
        if (here.answer[kind] !== truth[kind]) {
          now++;
          to = here.afterMistake[kind];
          if (now > 50) return Infinity;
          if (!procedure.states[to]) throw Error("No rule after a mistake on " + kind + " in " + state);
        }
        most = Math.max(most, now);
        const then = returning ? [] : [...shown, kind].sort(), key = to + "|" + then;
        if (!(seen.get(key) >= now)) { seen.set(key, now); queue.push([to, then]); }
      }
    }
  }
  return most;
}
// Does one written sequence of cases, in one world, cost this procedure more than e mistakes?
export function replayTranscript(procedure, play, worlds, returning, e) {
  const truth = worlds[play.world];
  let state = procedure.start, count = 0;
  const came = new Set();
  while (typeof state === "object") state = state.isTheWorldOneOf.includes(play.world) ? state.yes : state.no;
  for (const step of play.cases) {
    if (!returning && came.has(step.case)) return false;
    came.add(step.case);
    const answer = procedure.states[state].answer[step.case];
    if (answer !== step.answer || truth[step.case] !== step.shown) return false;
    if (answer !== step.shown) { count++; state = procedure.states[state].afterMistake[step.case]; }
    if (count !== step.mistakes) return false;
  }
  return count > e;
}
// Does a forcing tree beat every way of answering, each branch ending in a listed world it names?
export function replayTree(tree, worlds, e, count = 0, shown = {}) {
  if (count > e) return Object.entries(shown).every(([kind, value]) => worlds[tree.world]?.[kind] === value);
  if (!tree.case || Object.hasOwn(shown, tree.case)) return false;
  return replayTree(tree.ifYes, worlds, e, count + 1, {...shown, [tree.case]: "no"}) &&
         replayTree(tree.ifNo, worlds, e, count + 1, {...shown, [tree.case]: "yes"});
}
// Does every split of the worlds into this many parts leave one of these sets whole in a part?
export function everySplitKeeps(names, parts, sets) {
  const place = Array(names.length).fill(0);
  for (;;) {
    if (!sets.some(set => set.every(name => place[names.indexOf(name)] === place[names.indexOf(set[0])]))) return false;
    let i = 0;
    while (i < names.length && ++place[i] === parts) place[i++] = 0;
    if (i === names.length) return true;
  }
}
// Does one fixed sequence of cases beat every machine with this many states, from any starts?
// It must cost some world of the list more than e mistakes, however the starts are chosen.
export function sequenceBeatsEveryMachine(kinds, states, worlds, e, sequence) {
  const cells = states * kinds, answer = new Uint8Array(cells), next = new Uint8Array(2 * cells);
  let machines = 0;
  for (;;) {
    machines++;
    const survives = worlds.every(world => {
      for (let start = 0; start < states; start++) {
        let s = start, count = 0;
        for (const x of sequence) {
          const truth = world >> x & 1, cell = s * kinds + x;
          if (answer[cell] !== truth && ++count > e) break;
          s = next[2 * cell + truth];
        }
        if (count <= e) return true;
      }
      return false;
    });
    if (survives) return {beaten: false, machines};
    let i = 0;
    while (i < 2 * cells && ++next[i] === states) next[i++] = 0;
    if (i < 2 * cells) continue;
    i = 0;
    while (i < cells && ++answer[i] === 2) answer[i++] = 0;
    if (i === cells) return {beaten: true, machines};
  }
}
