import { describe, expect, it } from "vite-plus/test";

import { withoutThreadAgentsRow } from "./thread-agents-row";

describe("withoutThreadAgentsRow", () => {
  const message = { type: "message", id: "m1" };
  const fold = { type: "run-fold", id: "r1", agents: { active: 0, total: 2 } };
  const agentsRow = { type: "run-fold", id: "thread-agents", agentsOnly: true };

  it("drops the trailing agents-only row", () => {
    expect(withoutThreadAgentsRow([message, fold, agentsRow])).toEqual([message, fold]);
  });

  it("keeps the same array when there is nothing to drop", () => {
    const rows = [message, fold];
    expect(withoutThreadAgentsRow(rows)).toBe(rows);
  });

  it("returns the same filtered array for the same input", () => {
    const rows = [message, agentsRow];
    expect(withoutThreadAgentsRow(rows)).toBe(withoutThreadAgentsRow(rows));
  });
});
