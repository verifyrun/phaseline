// The host authenticates a snapshot of the receiver's active authority records.
// Only records reachable from that receiver's root can establish its rule edition.
const fields = ["run", "subject", "release", "actor", "request", "input"];
const named = value => typeof value === "string" && value.trim().length > 0;
const positive = value => Number.isSafeInteger(value) && value > 0;

export function discoverGoverningEdition(target, access) {
  const {source, version, cost, budget, maxEntries, read} = access;
  if (!target || !fields.every(key => named(target[key])) || !named(source) || !named(version) ||
      !positive(cost) || !Number.isSafeInteger(budget) || budget < 0 || !positive(maxEntries) ||
      typeof read !== "function") throw new TypeError("Invalid authority request or access bounds.");
  const bound = Object.freeze(Object.fromEntries(fields.map(key => [key, target[key]])));
  let spent = 0;
  const hold = reason => ({status: "hold", reason, editions: [], spent});
  if (budget < cost) return hold("budget");
  spent = cost;
  const receipt = read(bound);
  if (!receipt || receipt.source !== source || receipt.version !== version ||
      !fields.every(key => receipt.target?.[key] === bound[key])) return hold("foreign_receipt");
  if (receipt.status !== "complete") return hold("incomplete");
  if (receipt.root === null) return {status:"ask", reason:"missing_authority", editions:[], spent};
  if (!named(receipt.root) || !Array.isArray(receipt.nodes)) return hold("invalid_snapshot");
  const records = new Map();
  let entries = receipt.nodes.length;
  if (entries > maxEntries) return hold("capacity");
  for (const node of receipt.nodes) {
    if (!node || !named(node.id) || records.has(node.id)) return hold("invalid_snapshot");
    if (Object.hasOwn(node, "edition")) {
      if (!named(node.edition) || Object.hasOwn(node,"links")) return hold("invalid_snapshot");
    } else {
      if (!Array.isArray(node.links)) return hold("invalid_snapshot");
      entries += node.links.length;
      if (entries > maxEntries) return hold("capacity");
      if (!node.links.every(named)) return hold("invalid_snapshot");
    }
    records.set(node.id, node);
  }
  const choices = new Set(), complete = new Set(), active = new Set();
  const stack = [{id:receipt.root, leaving:false}];
  while (stack.length) {
    const {id, leaving} = stack.pop();
    if (leaving) { active.delete(id); complete.add(id); continue; }
    if (complete.has(id)) continue;
    if (active.has(id)) return hold("cycle");
    const node = records.get(id);
    if (!node) return hold("incomplete");
    active.add(id);
    stack.push({id, leaving:true});
    if (Object.hasOwn(node,"edition")) choices.add(node.edition);
    else for (const child of node.links) stack.push({id:child, leaving:false});
  }
  const editions = [...choices].sort();
  if (editions.length !== 1)
    return {status:"ask", reason:editions.length ? "conflicting_authority" : "missing_authority", editions, spent};
  return {status:"resolved", target:{...bound, ruleEdition:editions[0]}, root:receipt.root, spent};
}
