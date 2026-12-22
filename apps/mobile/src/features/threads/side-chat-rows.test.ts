import { expect, it } from "vite-plus/test";

import { sideChatOwnRows, sideChatStartLoaded } from "./side-chat-rows";

const row = (id: string, visibility: "local" | "inherited" | "synthetic") => ({ id, visibility });

it("drops the parent's messages and keeps everything said in the side chat", () => {
  const rows = [
    row("parent-question", "inherited"),
    row("parent-answer", "inherited"),
    row("notice", "synthetic"),
    row("side-question", "local"),
    row("side-answer", "local"),
  ];
  expect(sideChatStartLoaded(rows)).toBe(true);
  expect(sideChatOwnRows(rows).map(({ id }) => id)).toEqual([
    "notice",
    "side-question",
    "side-answer",
  ]);
});

it("keeps the same array while only the side chat's own rows are loaded", () => {
  const rows = [row("side-question", "local"), row("side-answer", "local")];
  expect(sideChatStartLoaded(rows)).toBe(false);
  expect(sideChatOwnRows(rows)).toBe(rows);
});
