import { describe, expect, it } from "@effect/vitest";

import {
  MOBILE_LAUNCH_ACTIVATION_WITHIN_MS,
  mobileApplicationActiveWakeup,
} from "./app-state-wakeups";

describe("mobileApplicationActiveWakeup", () => {
  it.each([
    ["inactive without background", null, 5_000, null],
    ["background just under 10 s", 0, 9_999, "application-active-probe"],
    ["background of 10 s or more", 0, 10_000, "application-active-long"],
  ] as const)("%s", (_case, backgroundedAtMs, activeAtMs, expected) => {
    expect(mobileApplicationActiveWakeup(backgroundedAtMs, activeAtMs)).toBe(expected);
  });

  it("skips the activation that is the launch itself", () => {
    const launchedAtMs = 1_000;
    // Android reports `background` until the activity resumes, so the launch looks like a return.
    expect(
      mobileApplicationActiveWakeup(launchedAtMs, launchedAtMs + 1_200, launchedAtMs),
    ).toBeNull();
  });

  it("treats a process started in the background and shown later as a return", () => {
    const launchedAtMs = 1_000;
    const shownAtMs = launchedAtMs + MOBILE_LAUNCH_ACTIVATION_WITHIN_MS + 30_000;
    expect(mobileApplicationActiveWakeup(launchedAtMs, shownAtMs, launchedAtMs)).toBe(
      "application-active-long",
    );
  });
});
