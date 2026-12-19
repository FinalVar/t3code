const withoutRowCache = new WeakMap<ReadonlyArray<object>, ReadonlyArray<object>>();

function isThreadAgentsRow(row: object): boolean {
  return "type" in row && row.type === "run-fold" && "agentsOnly" in row && row.agentsOnly === true;
}

/**
 * Fork: the feed's trailing "Agents" row stays once a thread has ever had a subagent, long after
 * they finished. Running agents still show in the floating control and on their turn's fold.
 * The same input keeps returning the same array, so the list's data stays stable.
 */
export function withoutThreadAgentsRow<T extends object>(rows: ReadonlyArray<T>): ReadonlyArray<T> {
  if (!rows.some(isThreadAgentsRow)) return rows;
  const cached = withoutRowCache.get(rows);
  if (cached) return cached as ReadonlyArray<T>;
  const filtered = rows.filter((row) => !isThreadAgentsRow(row));
  withoutRowCache.set(rows, filtered);
  return filtered;
}
