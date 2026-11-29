// The host reads its trusted, immutable observations at the point the setting was consumed.
export function inquireRunConfig(target, field, read) {
  const named = value => typeof value === "string" && value.trim().length > 0;
  const keys = ["run", "subject", "release"];
  if (!target || !keys.every(k => named(target[k])) || !named(field) || typeof read !== "function")
    throw TypeError("Supply the exact run, subject, release, setting and authorized receipt reader.");
  const rows = read({...target});
  if (!Array.isArray(rows)) throw TypeError("Return an array of run receipts.");
  let first, hasValue = false, value;
  for (const row of rows) {
    if (!row || !keys.every(k => named(row[k]))) throw TypeError("Incomplete run identity.");
    if (!keys.every(k => row[k] === target[k])) continue;
    if (!["passed","failed"].includes(row.outcome) || !(row.config === null || named(row.config)) ||
        !row.values || typeof row.values !== "object" || Array.isArray(row.values))
      throw TypeError("Invalid outcome, selected config or settings.");
    if (first && (first.outcome !== row.outcome || first.config !== row.config))
      return {status:"hold", reason:"conflicting_receipts"};
    first = row;
    if (!Object.hasOwn(row.values,field)) continue;
    const observed = row.values[field];
    if (observed !== null && !["boolean","string"].includes(typeof observed) && !Number.isFinite(observed))
      throw TypeError("The observed setting must be a JSON scalar.");
    if (hasValue && value !== observed) return {status:"hold", reason:"conflicting_receipts"};
    hasValue = true;
    value = observed;
  }
  if (!first) return {status:"ask", field:"run_receipt"};
  if (first.outcome === "passed") return {status:"no_failure"};
  if (!hasValue) return {status:"ask", field, config:first.config};
  return {status:"decided", config:first.config, value};
}
