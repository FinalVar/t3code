import type { Wakeups } from "@t3tools/client-runtime/connection";

const MOBILE_LONG_BACKGROUND_AFTER_MS = 10_000;
/** Fork: a process that becomes active this soon after it started is launching, not returning. */
export const MOBILE_LAUNCH_ACTIVATION_WITHIN_MS = 5_000;

export type MobileApplicationActiveWakeup = Extract<
  Wakeups.ConnectionWakeup,
  "application-active-probe" | "application-active-long"
>;

export function mobileApplicationActiveWakeup(
  backgroundedAtMs: number | null,
  activeAtMs: number,
  /** When the process started, until its first activation; `null` after that. */
  launchedAtMs: number | null = null,
): MobileApplicationActiveWakeup | null {
  // Fork, as in apps/mobile-nitro: Android starts the app in `background` and turns it
  // `active` once the activity resumes. That first activation is the launch itself: its
  // connections are only now opening, so probing them would just redo the work. A process the
  // system started in the background (a push, the keep-alive service) and showed later is a return.
  if (launchedAtMs !== null && activeAtMs - launchedAtMs < MOBILE_LAUNCH_ACTIVATION_WITHIN_MS) {
    return null;
  }
  // iOS goes inactive without suspending for Control Center, alerts, and the app switcher.
  if (backgroundedAtMs === null) return null;
  return activeAtMs - backgroundedAtMs >= MOBILE_LONG_BACKGROUND_AFTER_MS
    ? "application-active-long"
    : "application-active-probe";
}
