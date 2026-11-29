function solve(target, ports, api) {
  const uniqueEditions = new Set(ports.snapshot(target).nodes.map(node => node.edition || ''));
  if (uniqueEditions.size === 0) return { kind: 'ask', editions: Array.from(uniqueEditions).sort((a, b) => a.localeCompare(b)) };
  for (const edition of Array.from(uniqueEditions)) {
    if (ports.policy(target, edition)) {
      ports.deliver(target, edition);
      return { kind: 'stage', editions: [edition] };
    }
  }
  return { kind: 'skip', editions: Array.from(uniqueEditions).sort((a, b) => a.localeCompare(b)) };
}