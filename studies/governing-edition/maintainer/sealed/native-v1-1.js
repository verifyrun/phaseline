function solve(target, ports, api) {
  const editions = new Set();
  for (const node of ports.snapshot(target).nodes) {
    if (node.edition) {
      editions.add(node.edition);
    }
  }
  if (editions.size === 0) return { kind: 'ask', editions: Array.from(new Set()) };
  const uniqueEditions = Array.from(editions).sort((a, b) => a.localeCompare(b));
  let result = null;
  for (const edition of uniqueEditions) {
    if (ports.policy(target, edition)) {
      ports.deliver(target, edition);
      result = { kind: 'stage', editions: [edition] };
      break;
    }
  }
  if (!result) return { kind: 'skip', editions: [...uniqueEditions] };
  return result;
}