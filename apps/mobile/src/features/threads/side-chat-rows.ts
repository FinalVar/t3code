import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";

type RowOrigin = Pick<OrchestrationV2ThreadProjection["visibleTurnItems"][number], "visibility">;

const isInherited = (row: RowOrigin) => row.visibility === "inherited";

/** Whether the parent's part of a side chat has loaded, which nothing of its own comes before. */
export function sideChatStartLoaded(rows: ReadonlyArray<RowOrigin>): boolean {
  return rows.some(isInherited);
}

/**
 * A side chat's own rows. It is a fork, so the host sends the parent's conversation ahead of it;
 * showing that again made a side chat look like the thread it was opened from.
 */
export function sideChatOwnRows<Row extends RowOrigin>(
  rows: ReadonlyArray<Row>,
): ReadonlyArray<Row> {
  return sideChatStartLoaded(rows) ? rows.filter((row) => !isInherited(row)) : rows;
}
