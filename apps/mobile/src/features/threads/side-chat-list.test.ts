import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { expect, it } from "vite-plus/test";

import { listedSideChats } from "./side-chat-list";

/** Side chats made one a day, oldest first, as the environment sends them. */
const sideChats = (count: number, waiting: ReadonlyArray<number> = []) =>
  Array.from(
    { length: count },
    (_, index) =>
      ({
        id: `${index + 1}`,
        createdAt: `2026-12-${String(index + 1).padStart(2, "0")}T00:00:00.000Z`,
        hasPendingApprovals: waiting.includes(index + 1),
        hasPendingUserInput: false,
      }) as unknown as EnvironmentThreadShell,
  );

const ids = (count: number, waiting?: ReadonlyArray<number>, expanded = false) => {
  const { listed, folded } = listedSideChats(sideChats(count, waiting), expanded);
  return [listed.map(({ id }) => id).join(" "), folded];
};

it("lists the newest three and folds the rest", () => {
  expect(ids(8)).toEqual(["8 7 6", 5]);
  expect(ids(8, [], true)).toEqual(["8 7 6 5 4 3 2 1", 0]);
});

it("never folds a single side chat, which would take the same row", () => {
  expect(ids(3)).toEqual(["3 2 1", 0]);
  expect(ids(4)).toEqual(["4 3 2 1", 0]);
  expect(ids(5)).toEqual(["5 4 3", 2]);
});

it("keeps every side chat that waits on the user in sight, first", () => {
  expect(ids(8, [1])).toEqual(["1 8 7", 5]);
  expect(ids(8, [1, 2, 3, 4])).toEqual(["4 3 2 1", 4]);
});
