import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { adjacentGroupMembers } from "@t3tools/client-runtime/state/thread-groups";
import {
  isThreadWorking,
  sortWorkingThreadsBySend,
} from "@t3tools/client-runtime/state/thread-inbox";
import {
  resolveThreadActivityTimestamp,
  toSortableTimestamp,
} from "@t3tools/client-runtime/state/thread-sort";

/** Running, or stopped on a question for you: either way the task is still underway. */
function isThreadUnderway<T extends EnvironmentThreadShell>(
  thread: T,
  isWorking: (thread: T) => boolean,
): boolean {
  return (
    isWorking(thread) ||
    thread.hasPendingApprovals ||
    thread.hasPendingUserInput ||
    thread.pendingSubagentRequest != null
  );
}

/** The time the row shows, so the list reads newest first down the time column. */
function threadListActivityMs(thread: EnvironmentThreadShell): number {
  return Math.max(
    toSortableTimestamp(resolveThreadActivityTimestamp(thread) ?? undefined) ?? 0,
    toSortableTimestamp(thread.createdAt) ?? 0,
    toSortableTimestamp(thread.unsettledAt ?? undefined) ?? 0,
  );
}

/**
 * Fork: Active sorts itself like a chat list, with no hand arrangement. Threads still underway
 * lead, the newest send first, so a streaming reply does not shuffle them; the rest follow by
 * their last activity. A thread that finishes lands at the head of the rest.
 */
export function sortActiveThreadsForList<T extends EnvironmentThreadShell>(
  threads: readonly T[],
  isWorking: (thread: T) => boolean = isThreadWorking,
): T[] {
  const underway: T[] = [];
  const rest: T[] = [];
  for (const thread of threads) {
    (isThreadUnderway(thread, isWorking) ? underway : rest).push(thread);
  }
  const activity = new Map(rest.map((thread) => [thread, threadListActivityMs(thread)]));
  rest.sort(
    (left, right) =>
      activity.get(right)! - activity.get(left)! ||
      left.id.localeCompare(right.id) ||
      left.environmentId.localeCompare(right.environmentId),
  );
  // Members of a thread group stay together, led by whichever one sorts first.
  return [...adjacentGroupMembers([...sortWorkingThreadsBySend(underway), ...rest])];
}
