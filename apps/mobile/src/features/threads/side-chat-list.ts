import { toSortableTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";

/** Fork: how many side chats the Status panel lists before the rest fold into one row. */
const LISTED_SIDE_CHATS = 3;

/**
 * Fork: the side chats the Status panel lists, newest first, and how many it folds away. One that
 * waits on the user is always listed, ahead of the others. A fold would take a row itself, so it
 * never hides just one.
 */
export function listedSideChats(
  sideChats: ReadonlyArray<EnvironmentThreadShell>,
  expanded: boolean,
): { readonly listed: ReadonlyArray<EnvironmentThreadShell>; readonly folded: number } {
  const newestFirst = [...sideChats].sort(
    (a, b) => (toSortableTimestamp(b.createdAt) ?? 0) - (toSortableTimestamp(a.createdAt) ?? 0),
  );
  const waiting = newestFirst.filter((sideChat) => resolveThreadRequest(sideChat) !== null);
  const ordered = [
    ...waiting,
    ...newestFirst.filter((sideChat) => resolveThreadRequest(sideChat) === null),
  ];
  const limit = Math.max(LISTED_SIDE_CHATS, waiting.length);
  if (expanded || ordered.length <= limit + 1) return { listed: ordered, folded: 0 };
  return { listed: ordered.slice(0, limit), folded: ordered.length - limit };
}
