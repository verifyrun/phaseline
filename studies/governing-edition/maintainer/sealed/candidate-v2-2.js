function solve(target, ports, api) {
  let kind;
  const editions = new Set();
  if (target.release && target.request) {
    const snapshot = ports.snapshot(target);
    for (const node of snapshot.nodes) {
      if (node.edition) {
        editions.add(node.edition);
      } else {
        for (const link of node.links) {
          const linkedNode = snapshot.nodes.find((n) => n.id === link);
          if (linkedNode && linkedNode.edition) {
            editions.add(linkedNode.edition);
          }
        }
      }
    }
    if (editions.size > 1) {
      kind = 'ask';
      return { kind: 'ask', editions: Array.from(editions).sort() };
    } else if (editions.size === 0) {
      kind = 'hold';
      return { kind, editions: [] };
    } else {
      const governingEdition = Array.from(editions).find((edition) => ports.policy(target, edition));
      if (!governingEdition) {
        kind = 'skip';
        return { kind, editions: [governingEdition] };
      } else {
        for (let i = 0; i < 3; i++) {
          api.deliver(target, governingEdition);
        }
        kind = 'stage';
        return { kind, editions: [governingEdition] };
      }
    }
  }
}