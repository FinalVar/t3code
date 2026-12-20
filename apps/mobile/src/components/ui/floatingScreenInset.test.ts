import { expect, it } from "vite-plus/test";

import { FLOATING_SCREEN_TOP_GAP, resolveFloatingScreenInset } from "./FloatingScreen.types";

it("returns barInset plus gap on Android outside a FormSheet", () => {
  expect(
    resolveFloatingScreenInset({
      os: "android",
      inFormSheet: false,
      barInset: 76,
      gap: FLOATING_SCREEN_TOP_GAP,
    }),
  ).toBe(88);
});

it("returns zero inside a FormSheet or when disabled", () => {
  expect(
    resolveFloatingScreenInset({
      os: "android",
      inFormSheet: true,
      barInset: 76,
      gap: FLOATING_SCREEN_TOP_GAP,
    }),
  ).toBe(0);
  expect(
    resolveFloatingScreenInset({
      os: "android",
      enabled: false,
      inFormSheet: false,
      barInset: 76,
    }),
  ).toBe(0);
});

it("returns zero on iOS where UIKit owns header insets", () => {
  expect(
    resolveFloatingScreenInset({
      os: "ios",
      inFormSheet: false,
      barInset: 68,
      gap: FLOATING_SCREEN_TOP_GAP,
    }),
  ).toBe(0);
});
