function solve(target, ports, api) {
  let editions = new Set();
  for (const node of ports.snapshot(target).nodes) {
    if (node.edition) editions.add(node.edition);
  }
  if (editions.size === 0) return { kind: 'ask', editions: [] };
  if (editions.size > 1) return { kind: 'ask', editions: Array.from(editions) };
  const edition = Array.from(editions)[0];
  let allowed = ports.grant(target, edition).allowed;
  if (!allowed) return { kind: 'hold', editions: [edition] };
  if (!ports.policy(target, edition)) return { kind: 'skip', editions: [edition] };
  ports.deliver(target, edition);
  return { kind: 'stage', editions: [edition] };
}