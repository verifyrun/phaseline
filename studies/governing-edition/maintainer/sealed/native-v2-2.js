function solve(target, ports, api) {
  const uniqueEditions = new Set(ports.snapshot(target).nodes.map(node => node.edition || ''));
  if (uniqueEditions.size === 0) return { kind: 'ask', editions: Array.from(uniqueEditions).sort((a, b) => a.localeCompare(b)) };
  for (const edition of Array.from(uniqueEditions)) {
    const grant = ports.grant(target, edition);
    if (!grant || !grant.allowed) return { kind: 'hold', editions: [edition] };
    if (grant.run && grant.request && grant.subject && grant.actor && grant.release && grant.input && grant.ruleEdition === edition) {
      if (grant.allowed) {
        ports.deliver(target, edition); // Deliver only if allowed and ruleEdition matches the selected edition
        return { kind: 'stage', editions: [edition] };
      }
    } else {
      return { kind: 'skip', editions: [edition] };
    }
  }
  return { kind: 'skip', editions: Array.from(uniqueEditions).sort((a, b) => a.localeCompare(b)) };
}