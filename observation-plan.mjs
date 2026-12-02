export function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(row);
  }
  return groups;
}

// The cheapest observations after which the answer could be settled, whatever the worst case.
// plan() below answers "is one sequence sure to settle it"; this answers "could any".
// A row can be settled when every row with another answer differs from it on some offered
// fact. Its cost is the cheapest set of facts that separates it from all of those rows.
// Returns {cost, fact}: the least such cost over the rows and the first fact of that set, or
// {cost: Infinity} when every row shares all offered values with a row of another answer.
// A fact on which the rows agree separates nothing, so it is never returned.
export function cheapestSettlement(rows, candidates) {
  if (rows.every(row => row.answer === rows[0].answer)) return { cost:0 };
  if (candidates.length > 12) throw Error("Planning supports at most 12 offered observations.");
  let best = { cost:Infinity };
  const seen = new Set();
  for (const row of rows) {
    // One bit per offered fact on which a row with another answer differs from this one.
    const differences = new Set();
    for (const other of rows) if (other.answer !== row.answer) {
      let mask = 0;
      for (const [i,[fact]] of candidates.entries()) if (other.facts[fact] !== row.facts[fact]) mask |= 1 << i;
      differences.add(mask);
    }
    if (differences.has(0)) continue;
    const key = [...differences].sort((a,b) => a-b).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    for (let chosen = 1; chosen < 1 << candidates.length; chosen++) {
      let cost = 0;
      for (const [i,[,price]] of candidates.entries()) if (chosen & (1 << i)) cost += price;
      if (cost >= best.cost) continue;
      let separates = true;
      for (const mask of differences) if (!(mask & chosen)) { separates = false; break; }
      if (separates) best = { cost, fact:candidates[31 - Math.clz32(chosen & -chosen)][0] };
    }
  }
  return best;
}

export function observationPlanner(candidates, permitted=()=>true) {
  const memo = new Map();
  // Bellman's recurrence: pay for one observation, then allow its worst answer.
  // A useful split strictly reduces the remaining set; known fields cannot split it.
  function plan(subset) {
    const key = subset.map(row => row.index).join(",");
    if (memo.has(key)) return memo.get(key);
    if (memo.size >= 10000) throw Error("Planning limit exceeded (10,000 subproblems).");
    memo.set(key, null);
    let best = { cost:Infinity };
    if (subset.every(row => row.answer === subset[0].answer)) best = { cost:0 };
    else for (const [fact, price] of candidates) {
      if(!permitted(fact,subset)) continue;
      const parts = groupBy(subset, row => row.facts[fact]);
      if (parts.size === 1) continue;
      let cost = price;
      for (const part of parts.values()) {
        cost = Math.max(cost, price + plan(part).cost);
        if (cost >= best.cost) break;
      }
      if (cost < best.cost) best = { cost, fact };
    }
    memo.set(key,best);
    return best;
  }
  return {plan, memo};
}
