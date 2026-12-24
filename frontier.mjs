// What a declared observer can promise: never more than N mistakes on any world in the list it
// was given. The answer is a procedure, or an opponent's play that breaks every procedure, with
// the least change in each single resource that would turn a no into a yes.
//
// The limits used here are published results, not ours:
// - Memory free: the most mistakes an opponent can force is the rank (Littlestone 1988, "Learning
//   quickly when irrelevant attributes abound"). Questions asked first split the list; q yes/no
//   answers make at most 2^q parts (advice complexity, Boeckenhauer and others 2014).
// - Memory counted and kinds that return: more worlds than states means no bound at all, by a
//   pigeonhole argument (learning with bounded memory states, Carlucci, Case, Jain, Stephan 2007).
// Between those limits the answer is found by complete search. When the search would be too
// long the status is not_settled; a guess is never reported.

const LIMIT = {kinds: 6, worlds: 16, count: 1000, steps: 1_500_000, total: 4_000_000};
const NAME = "[a-z][a-z0-9_]*";

export function readObserver(text) {
  if (typeof text !== "string" || text.length > 10_000) throw Error("Supply the observer file (up to 10,000 characters).");
  const seen = {}, worlds = [];
  const once = (field, value) => {
    if (Object.hasOwn(seen, field)) throw Error("Declare " + field + " once.");
    seen[field] = value;
  };
  const number = (field, digits, least) => {
    const value = Number(digits);
    if (value < least || value > LIMIT.count) throw Error("Use a whole number from " + least + " to " + LIMIT.count + " for " + field + ".");
    return value;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    let match;
    if (!line || line.startsWith("#")) continue;
    if (line === "kinds return" || line === "kinds come once") once("whether kinds return", line === "kinds return");
    else if ((match = RegExp("^kinds (" + NAME + "(?:\\s*,\\s*" + NAME + ")*)$").exec(line))) once("kinds", match[1].split(/\s*,\s*/));
    else if ((match = RegExp("^world (" + NAME + ")\\s*:\\s*(.+)$").exec(line))) worlds.push([match[1], match[2]]);
    else if ((match = /^spares (\d+)$/.exec(line))) once("spares", number("spares", match[1], 0));
    else if ((match = /^questions (\d+)$/.exec(line))) once("questions", number("questions", match[1], 0));
    else if ((match = /^memory (free|\d+)$/.exec(line))) once("memory", match[1] === "free" ? Infinity : number("memory", match[1], 1));
    else if ((match = RegExp("^given by (" + NAME + "(?:\\." + NAME + ")*)$").exec(line))) once("given by", match[1]);
    else throw Error("Cannot read this observer line: " + line);
  }
  for (const [field, example] of [["kinds", "kinds refund, exchange"], ["spares", "spares 1"], ["questions", "questions 0"],
      ["memory", "memory 4 or memory free"], ["whether kinds return", "kinds return or kinds come once"], ["given by", "given by store_manager"]])
    if (!Object.hasOwn(seen, field)) throw Error("Declare " + field + ", for example: " + example);
  const kinds = seen.kinds;
  if (new Set(kinds).size !== kinds.length) throw Error("Name each kind once.");
  if (kinds.length > LIMIT.kinds) throw Error("Complete search covers up to " + LIMIT.kinds + " kinds of case.");
  if (!worlds.length || worlds.length > LIMIT.worlds) throw Error("List 1 to " + LIMIT.worlds + " possible worlds; complete search covers no more.");
  const names = [], answers = [];
  for (const [name, body] of worlds) {
    const right = new Map();
    for (const part of body.split(",")) {
      const match = RegExp("^\\s*(" + NAME + ")\\s+(yes|no)\\s*$").exec(part);
      if (!match || !kinds.includes(match[1]) || right.has(match[1])) throw Error("World " + name + ": give yes or no once for each declared kind.");
      right.set(match[1], match[2] === "yes");
    }
    // A kind left out is refused: "not written down" is not the same as "no".
    for (const kind of kinds) if (!right.has(kind)) throw Error("World " + name + " does not say what is right for " + kind + ".");
    const code = kinds.reduce((sum, kind, x) => sum | (right.get(kind) ? 1 << x : 0), 0);
    if (names.includes(name)) throw Error("World " + name + " is listed twice.");
    if (answers.includes(code)) throw Error("Worlds " + names[answers.indexOf(code)] + " and " + name + " give the same answers. List each possibility once.");
    names.push(name);
    answers.push(code);
  }
  return {kinds, names, answers, spares: seen.spares, questions: seen.questions, memory: seen.memory,
    returning: seen["whether kinds return"], givenBy: seen["given by"]};
}

class SearchLimit extends Error {}
const size = mask => { let n = 0; for (; mask; mask &= mask - 1) n++; return n; };
const partsFrom = questions => 2 ** Math.min(questions, 5);  // 32 parts is already more than 16 worlds can fill

function solver({kinds, answers, returning}) {
  const count = answers.length, N = kinds.length;
  const members = mask => answers.flatMap((_, i) => mask >> i & 1 ? [i] : []);
  const saysYes = kinds.map((_, x) => answers.reduce((mask, code, i) => mask | (code >> x & 1) << i, 0));
  // Every unit of search work is charged, to the question in hand and to the whole run.
  const budget = {left: LIMIT.steps, total: LIMIT.total, positions: 0};
  const spend = n => { budget.left -= n; budget.total -= n; if (budget.left < 0 || budget.total < 0) throw new SearchLimit(); };

  // The most mistakes an opponent can force when remembering costs nothing (Littlestone 1988).
  const ranks = new Map();
  function rank(mask) {
    if (!(mask & mask - 1)) return 0;
    if (ranks.has(mask)) return ranks.get(mask);
    let best = 0;
    for (const yes of saysYes) {
      const a = mask & yes, b = mask & ~yes;
      if (a && b) best = Math.max(best, Math.min(Math.max(rank(a), 1 + rank(b)), Math.max(rank(b), 1 + rank(a))));
    }
    ranks.set(mask, best);
    return best;
  }
  // Split the worlds into at most n parts of rank at most e, or null.
  const splits = new Map();
  function split(mask, n, e) {
    if (rank(mask) <= e) return [mask];
    if (size(mask) <= n) return members(mask).map(i => 1 << i);
    if (rank(mask) + 1 > n * (e + 1)) return null;   // joining two parts adds their ranks plus one at most
    const key = mask + "/" + n + "/" + e;
    if (splits.has(key)) return splits.get(key);
    let found = null;
    const first = mask & -mask, rest = mask ^ first;
    // The part holding the first world may be taken as large as possible.
    for (let sub = rest; !found; sub = (sub - 1) & rest) {
      const part = sub | first;
      if (rank(part) <= e && members(mask & ~part).every(i => rank(part | 1 << i) > e)) {
        const others = split(mask & ~part, n - 1, e);
        if (others) found = [part, ...others];
      }
      if (!sub) break;
    }
    splits.set(key, found);
    return found;
  }

  // Memory free: answer as the side that would leave more to go wrong; after a mistake keep only
  // the worlds that agree with what was shown. A right answer changes nothing.
  function byRank(parts) {
    const states = [], at = new Map();
    const open = mask => {
      if (!at.has(mask)) { at.set(mask, states.length); states.push({mask, answer: [], after: []}); }
      return at.get(mask);
    };
    const starts = parts.map(open);
    for (let s = 0; s < states.length; s++) saysYes.forEach((yes, x) => {
      const a = states[s].mask & yes, b = states[s].mask & ~yes;
      const say = !b || (a && rank(a) >= rank(b)) ? 1 : 0, wrong = say ? b : a;
      states[s].answer[x] = say;
      if (wrong) states[s].after[x] = open(wrong);
    });
    return {parts, starts, states};
  }

  // Memory counted: look at every machine. A right answer never needs a change of state, because
  // whatever could still happen after it could already happen before it. So a machine is an answer
  // per state and kind, and a state to go to after each mistake.
  const shownSets = returning ? 1 : 1 << N;
  const hopeless = new Map();
  // Even with free memory, could these worlds, with these mistakes already made, be kept within e?
  function hope(counts, shown, e) {
    if (counts.some(c => c > e)) return false;
    if (counts.filter(c => c >= 0).length < 2) return true;
    const key = counts.join() + "/" + shown + "/" + e;
    if (hopeless.has(key)) return hopeless.get(key);
    spend(count);
    const good = kinds.every((_, x) => {
      if (shown >> x & 1) return true;
      const side = (truth, extra) => counts.map((c, i) => c >= 0 && (answers[i] >> x & 1) === truth ? c + extra : -1);
      if ([0, 1].some(truth => side(truth, 0).every(c => c < 0))) return true;
      const then = returning ? 0 : shown | 1 << x;
      return [0, 1].some(say => hope(side(say, 0), then, e) && hope(side(1 - say, 1), then, e));
    });
    hopeless.set(key, good);
    return good;
  }
  function machine(mask, S, e, maxStarts) {
    const list = members(mask), start = new Map();
    let result = null;
    const blank = () => Array.from({length: S}, () => new Int8Array(count * shownSets).fill(-1));
    // loads[s] holds, for each world and set of kinds already used, the most mistakes on arrival in s.
    function put(loads, say, after, s, i, shown, made) {
      const pending = [[s, i, shown, made]];
      const touched = new Set();
      while (pending.length) {
        spend(1);
        const [s, i, shown, made] = pending.pop(), cell = i * shownSets + shown;
        if (made > e) return false;
        if (loads[s][cell] >= made) continue;
        loads[s][cell] = made;
        touched.add(s);
        for (let x = 0; x < N; x++) if (!(shown >> x & 1) && say[s * N + x] >= 0 && say[s * N + x] !== (answers[i] >> x & 1))
          pending.push([after[s * N + x], i, returning ? 0 : shown | 1 << x, made + 1]);
      }
      return [...touched].every(s => {
        spend(shownSets);
        for (let shown = 0; shown < shownSets; shown++) {
          const counts = answers.map((_, i) => loads[s][i * shownSets + shown]);
          if (!hope(counts, shown, e)) return false;
        }
        return true;
      });
    }
    const truths = (loads, s, x) => {
      let both = 0;
      for (const i of list) for (let shown = 0; shown < shownSets; shown++)
        if (loads[s][i * shownSets + shown] >= 0 && !(shown >> x & 1)) both |= answers[i] >> x & 1 ? 2 : 1;
      return both;
    };
    function fill(loads, say, after, used) {
      spend(1 + (used * count * shownSets >> 3));
      budget.positions++;
      let open = -1;
      for (let s = 0; s < used && open < 0; s++) for (let x = 0; x < N; x++)
        if (say[s * N + x] < 0 && truths(loads, s, x) === 3) { open = s * N + x; break; }
      if (open < 0) { result = {loads, say, after, used}; return true; }
      const s = Math.floor(open / N), x = open % N;
      for (const value of [0, 1]) for (let to = 0; to < Math.min(used + 1, S); to++) {
        const nextLoads = loads.map(load => load.slice()), nextSay = say.slice(), nextAfter = after.slice();
        nextSay[open] = value;
        nextAfter[open] = to;
        let fits = true;
        for (const i of list) for (let shown = 0; shown < shownSets && fits; shown++) {
          const made = loads[s][i * shownSets + shown];
          if (made >= 0 && !(shown >> x & 1) && (answers[i] >> x & 1) !== value)
            fits = put(nextLoads, nextSay, nextAfter, to, i, returning ? 0 : shown | 1 << x, made + 1);
        }
        if (!fits) continue;
        const done = fill(nextLoads, nextSay, nextAfter, Math.max(used, to + 1));
        if (done) return done;
      }
      return false;
    }
    // Sort the worlds into starting states by the answers to the questions.
    function place(index, parts) {
      spend(1);
      if (index === list.length) {
        const loads = blank(), say = new Int8Array(S * N).fill(-1), after = new Int8Array(S * N).fill(-1);
        for (let s = 0; s < parts.length; s++) for (const i of members(parts[s])) if (!put(loads, say, after, s, i, 0, 0)) return false;
        return fill(loads, say, after, parts.length);
      }
      for (let s = 0; s < Math.min(parts.length + 1, maxStarts, S); s++) {
        const next = parts.slice();
        next[s] = (next[s] ?? 0) | 1 << list[index];
        if (rank(next[s]) > e) continue;
        start.set(list[index], s);
        const done = place(index + 1, next);
        if (done) return done;
      }
      return false;
    }
    if (!place(0, [])) return null;
    const parts = [];
    for (const [i, s] of start) parts[s] = (parts[s] ?? 0) | 1 << i;
    const states = Array.from({length: result.used}, (_, s) => {
      const state = {mask: 0, answer: [], after: []};
      for (const i of list) for (let shown = 0; shown < shownSets; shown++) if (result.loads[s][i * shownSets + shown] >= 0) state.mask |= 1 << i;
      for (let x = 0; x < N; x++) {
        const both = truths(result.loads, s, x);
        if (result.say[s * N + x] >= 0) { state.answer[x] = result.say[s * N + x]; state.after[x] = result.after[s * N + x]; }
        else if (both) state.answer[x] = both - 1;
      }
      return state;
    });
    return {parts, starts: parts.map((_, s) => s), states};
  }

  // Can the worlds in mask be kept within e mistakes? {ok: true, plan}, {ok: false, why} or {ok: null}.
  const known = new Map();
  function attain(mask, {memory, questions, e}) {
    const n = Math.min(partsFrom(questions), memory), key = [mask, memory, n, e].join();
    if (known.has(key)) return known.get(key);
    const result = (() => {
      const parts = split(mask, n, e);
      if (!parts) return {ok: false, why: "rank"};
      if (memory !== Infinity && returning && size(mask) > memory) return {ok: false, why: "memory"};
      const plan = byRank(parts);
      if (plan.states.length <= memory) return {ok: true, plan};
      const before = budget.positions;
      budget.left = LIMIT.steps;
      let found;
      try { found = machine(mask, memory, e, n); }
      catch (error) { if (error instanceof SearchLimit) return {ok: null}; throw error; }
      return found ? {ok: true, plan: found} : {ok: false, why: "search", positions: budget.positions - before};
    })();
    if (result.ok !== null) known.set(key, result);
    return result;
  }
  return {members, saysYes, rank, split, byRank, attain, N, count};
}

export function frontier(source, mistakes, {changes = true} = {}) {
  const observer = readObserver(source);
  if (!Number.isSafeInteger(mistakes) || mistakes < 0 || mistakes > LIMIT.count) throw Error("Promise a whole number of mistakes from 0 to " + LIMIT.count + ".");
  const {kinds, names, answers, spares, questions, memory, returning, givenBy} = observer;
  const solve = solver(observer), {members, rank, attain, N} = solve;
  const all = 2 ** answers.length - 1, e = Math.min(mistakes, spares), now = {memory, questions, e};
  const word = truth => truth ? "yes" : "no", label = s => "s" + (s + 1), named = mask => members(mask).map(i => names[i]);
  const times = (n, thing) => n + " " + thing + (n === 1 ? "" : "s");

  // The fewest mistakes this observer can promise with everything else as declared.
  function fewest(terms, mask = all) {
    if (terms.memory !== Infinity && returning && size(mask) > terms.memory) return {value: null};
    for (let value = 0; ; value++) {
      const {ok, plan} = attain(mask, {...terms, e: value});
      if (ok === null) return {value: undefined, atLeast: value};
      if (ok) return {value, plan};
    }
  }
  function printed(plan) {
    // The questions halve the starting parts until one is left.
    const ask = parts => {
      if (parts.length === 1) return label(plan.starts[parts[0]]);
      const half = parts.length >> 1, yes = parts.slice(0, half), no = parts.slice(half);
      return {isTheWorldOneOf: named(yes.reduce((mask, p) => mask | plan.parts[p], 0)), yes: ask(yes), no: ask(no)};
    };
    return {
      start: ask(plan.parts.map((_, p) => p)),
      states: Object.fromEntries(plan.states.map((state, s) => [label(s), {
        possible: named(state.mask),
        answer: Object.fromEntries(kinds.flatMap((kind, x) => state.answer[x] === undefined ? [] : [[kind, word(state.answer[x])]])),
        afterMistake: Object.fromEntries(kinds.flatMap((kind, x) => state.after[x] === undefined ? [] : [[kind, label(state.after[x])]]))
      }]))
    };
  }
  // A sequence of cases, each answered wrongly, that costs this plan more than limit mistakes.
  function broken(plan, limit) {
    const walk = (i, s, shown, cases) => {
      if (cases.length > limit) return cases;
      const state = plan.states[s];
      for (let x = 0; x < N; x++) {
        const truth = answers[i] >> x & 1;
        if (shown >> x & 1 || state.answer[x] === undefined || state.answer[x] === truth) continue;
        const found = walk(i, state.after[x], returning ? 0 : shown | 1 << x,
          [...cases, {case: kinds[x], answer: word(state.answer[x]), shown: word(truth), mistakes: cases.length + 1}]);
        if (found) return found;
      }
      return null;
    };
    for (let p = 0; p < plan.parts.length; p++) for (const i of members(plan.parts[p])) {
      const cases = walk(i, plan.starts[p], 0, []);
      if (cases) return {world: names[i], cases};
    }
    throw Error("No breaking play found for a procedure that should fail.");
  }
  // Without a best procedure (none has a bound, or the search for one was stopped) take the plain
  // one: one state per world there is room for, moving to the next on a mistake.
  function plain(memory) {
    const list = members(all), states = Math.min(memory, list.length);
    return {parts: [all], starts: [0], states: Array.from({length: states}, (_, s) => ({mask: all,
      answer: kinds.map((_, x) => answers[list[s]] >> x & 1), after: kinds.map(() => (s + 1) % states)}))};
  }
  // A game tree: whatever the observer says to the case, the other answer is shown.
  function forcing(mask, depth) {
    if (!depth) return {world: named(mask)[0]};
    for (let x = 0; x < N; x++) {
      const yes = mask & solve.saysYes[x], no = mask & ~solve.saysYes[x];
      if (yes && no && rank(yes) >= depth - 1 && rank(no) >= depth - 1)
        return {case: kinds[x], ifYes: forcing(no, depth - 1), ifNo: forcing(yes, depth - 1)};
    }
    throw Error("No forcing case found where the rank promises one.");
  }
  // The opponent's side, for terms that cannot be kept.
  function play(terms) {
    const {why, positions} = attain(all, terms), limit = terms.e;
    const best = fewest(terms), plan = best.plan ?? plain(terms.memory);
    const against = {chosen: best.plan ? "a procedure with the fewest mistakes these terms allow" : best.value === null
      ? "one guess per state; no procedure has a bound here" : "one guess per state; the best procedure was not found within the search limit",
      procedure: printed(plan), ...broken(plan, limit)};
    let any;
    if (why === "memory") {
      any = {how: "rounds", worlds: names.slice(0, terms.memory + 1), repeat: kinds, rounds: (terms.memory + 1) * limit + 1,
        meaning: "Two of these worlds always share a state, so every round costs one of them a mistake. After this many rounds one of them has more than " + limit + "."};
    } else if (why === "rank") {
      const parts = Math.min(partsFrom(terms.questions), terms.memory);
      // Strike worlds that are not needed; what is left defeats the promise by itself.
      let core = all;
      for (const i of members(all)) if (!solve.split(core & ~(1 << i), parts, limit)) core &= ~(1 << i);
      const sets = [];
      for (let sub = core; sub; sub = (sub - 1) & core)
        if (rank(sub) > limit && members(sub).every(i => rank(sub & ~(1 << i)) <= limit)) sets.push(sub);
      const shown = parts === 1 ? sets.slice(0, 1) : sets;
      any = {how: "forcing_tree", worlds: named(core), parts,
        sets: shown.map(mask => ({worlds: named(mask), tree: forcing(mask, limit + 1)})),
        meaning: (parts === 1 ? "" : "However the worlds are split into " + parts + " parts, one part holds one of these sets whole. ") +
          "Send the case; whichever answer is given, show the other one, and go on down that branch. Every branch ends in a listed world with " + times(limit + 1, "mistake") + "."};
    } else {
      any = {how: "complete_search", positions,
        meaning: "Every procedure with " + times(terms.memory, "state") + " was ruled out by complete search; no single sequence is claimed to beat them all."};
    }
    return {against, anyProcedure: any};
  }

  // Least amount of one resource, everything else as declared. low..high are the amounts to try.
  function least(low, high, terms) {
    for (let value = low; value <= high; value++) {
      const {ok} = attain(all, terms(value));
      if (ok === null) return {value: undefined, atLeast: value};
      if (ok) return {value};
    }
    return {value: null};
  }
  const enoughQuestions = Math.ceil(Math.log2(answers.length));
  const leastMemory = from => {
    const parts = solve.split(all, partsFrom(questions), e);
    if (!parts) return {value: null};
    const high = solve.byRank(parts).states.length;
    const found = least(from, Math.max(high, from), value => ({...now, memory: value}));
    return found.value === undefined ? {...found, atMost: high} : found;
  };
  const show = ({value, ...bounds}) => value === undefined ? {needs: "not settled", ...bounds} : {needs: value};
  const amount = value => value === Infinity ? "free" : value;

  const verdict = attain(all, now), best = fewest(now);
  const result = {
    status: verdict.ok === null ? "not_settled" : verdict.ok ? "attainable" : "not_attainable",
    promise: "Never more than " + times(mistakes, "mistake") + " on any world in the list.",
    observer: {kinds, worlds: names, spares, questions, memory: amount(memory), kindsReturn: returning, givenBy}
  };
  const reach = {
    rank: rank(all),
    fewestMistakes: best.value === undefined ? "not settled" : best.value
  };
  if (verdict.ok) {
    result.reason = "The procedure below makes at most " + times(best.value ?? e, "mistake") + " in every listed world.";
    result.limits = reach;
    result.procedure = printed(best.plan ?? verdict.plan);
    result.rules = "Ask first, then start in the state named. Answer each case from the current state. After a right answer stay there; after a mistake go to the state named for that kind.";
  } else if (verdict.ok === false) {
    result.reason = verdict.why === "memory"
      ? "The list has " + answers.length + " worlds and the observer has " + times(memory, "memory state") + ". When kinds return, no number of mistakes is ever enough."
      : verdict.why === "rank"
        ? "An opponent can force " + times(e + 1, "mistake") + (Math.min(partsFrom(questions), memory) === 1 ? "." : ", however the questions split the list.")
        : "Every procedure with " + times(memory, "memory state") + " can be made to go wrong " + times(e + 1, "time") + ".";
    if (spares < mistakes) result.reason += " Each mistake uses a spare correction, and there " + (spares === 1 ? "is 1." : "are " + spares + ".");
    result.limits = reach;
    result.play = play(now);
  } else result.reason = "Complete search was stopped at its limit of " + LIMIT.steps + " steps, so there is no answer. Fewer kinds, worlds or memory states can be settled.";

  if (changes && verdict.ok === false) {
    const change = result.frontier = {};
    // More spares help only as far as the promise allows mistakes.
    change.spares = {now: spares, ...show(best.value === undefined || best.value === null || best.value <= mistakes ? best : {value: null})};
    if (best.value === null) change.spares.why = "No number of mistakes is enough here.";
    else if (best.value > mistakes) change.spares.why = "The promise itself allows only " + mistakes + ". With " + times(best.value, "spare") + " the observer could promise never more than " + best.value + ".";
    const ask = least(questions + 1, Math.max(enoughQuestions, questions + 1), value => ({...now, questions: value}));
    change.questions = {now: questions, ...show(ask)};
    if (ask.value === null) change.questions.why = "What an answer says must still be remembered, and " + times(memory, "state") + " cannot hold it.";
    if (memory === Infinity) change.memory = {now: "free", needs: null, why: "Memory is already free."};
    else {
      const more = leastMemory(memory + 1);
      change.memory = {now: memory, ...show(more)};
      if (more.value === null) change.memory.why = "Even with free memory the opponent forces " + times(e + 1, "mistake") + ".";
    }
    change.list = shorter();
  } else if (changes && verdict.ok) {
    const cheaper = result.least = {};
    const less = (name, found, terms) => {
      const {needs, ...bounds} = show(found);
      cheaper[name] = {now: amount(observer[name]), least: needs, ...bounds};
      if (found.value > (name === "memory" ? 1 : 0)) {
        const {against, anyProcedure} = play(terms(found.value - 1));
        cheaper[name].oneLessFails = {world: against.world, cases: against.cases, how: anyProcedure.how};
      }
    };
    less("spares", best, value => ({...now, e: value}));
    less("questions", least(0, Math.min(questions, enoughQuestions), value => ({...now, questions: value})), value => ({...now, questions: value}));
    less("memory", leastMemory(1), value => ({...now, memory: value}));
  }
  // The fewest worlds whoever gave the list would have to rule out.
  function shorter() {
    const list = members(all);
    for (let strike = 1; strike < list.length; strike++) {
      let ways = 0, example, unknown = false;
      const choose = (from, left, mask) => {
        if (!left) {
          const {ok} = attain(mask, now);
          if (ok === null) unknown = true;
          else if (ok) { ways++; example ??= named(all & ~mask); }
          return;
        }
        for (let k = from; k <= list.length - left; k++) choose(k + 1, left - 1, mask & ~(1 << list[k]));
      };
      choose(0, strike, all);
      if (ways) return {now: list.length, ruleOut: strike, forExample: example, ways: unknown ? "at least " + ways : ways, onlyBy: givenBy};
      if (unknown) return {now: list.length, ruleOut: "not settled", atLeast: strike, onlyBy: givenBy};
    }
    throw Error("A single world is always attainable.");
  }
  result.takenAsGiven = [
    "The real world is in the list, on the word of " + givenBy + ". Cases can show that this is false and can never show that it is true.",
    "Questions are answered truthfully before the first case. Every mistake shows at once and uses one spare. Cases can come in any order."
  ];
  if (memory !== Infinity) result.takenAsGiven.push("Only the memory state is remembered. Reading how many spares are left, or how many cases have come, would be extra memory.");
  return result;
}
