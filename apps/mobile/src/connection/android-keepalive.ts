import { requireOptionalNativeModule } from "expo";
import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

export interface NativeKeepAliveModule {
  startKeepAlive(): boolean;
  stopKeepAlive(): boolean;
  setKeepAliveState(title: string, text: string, activeCount: number, background: boolean): void;
  evictConnectionPool(): void;
  isIgnoringBatteryOptimizations(): boolean;
  requestIgnoreBatteryOptimizations(): boolean;
}

export const nativeKeepAlive =
  Platform.OS === "android"
    ? requireOptionalNativeModule<NativeKeepAliveModule>("T3KeepAlive")
    : null;

/**
 * Drops stale idle HTTP sockets from OkHttp's shared connection pool on network switches and
 * long background resumes so route checks and auth handshakes open fresh sockets immediately.
 */
export function evictAndroidConnectionPool(): void {
  if (!nativeKeepAlive) return;
  try {
    nativeKeepAlive.evictConnectionPool();
  } catch {
    // Best-effort network hygiene.
  }
}

export function isIgnoringAndroidBatteryOptimizations(): boolean {
  if (!nativeKeepAlive) return true;
  try {
    return nativeKeepAlive.isIgnoringBatteryOptimizations();
  } catch {
    return true;
  }
}

function subscribeAppState(onChange: () => void): () => void {
  const subscription = AppState.addEventListener("change", onChange);
  return () => subscription.remove();
}

/** Re-read whenever the app comes back, since the system dialog that changes it is another app. */
export function useAndroidBatteryUnrestricted(): boolean {
  return useSyncExternalStore(subscribeAppState, isIgnoringAndroidBatteryOptimizations);
}

export function requestIgnoreAndroidBatteryOptimizations(): boolean {
  if (!nativeKeepAlive) return false;
  try {
    return nativeKeepAlive.requestIgnoreBatteryOptimizations();
  } catch {
    return false;
  }
}

/**
 * Keeps the foreground keep-alive service in step with the app. Android only lets the app start
 * the service while it is in the foreground, so it starts there; in the background the service
 * itself lets go once no agent has been working for a while (see `T3KeepAliveService`).
 */
export function createKeepAliveController(
  native: Pick<NativeKeepAliveModule, "startKeepAlive" | "stopKeepAlive" | "setKeepAliveState">,
  describe: (activeCount: number) => string,
) {
  let enabled = true;
  let background = false;
  let activeCount = 0;
  let started = false;

  const push = () =>
    native.setKeepAliveState("T3 Code", describe(activeCount), activeCount, background);
  const ensureStarted = () => {
    if (!enabled || background || started) return;
    started = native.startKeepAlive();
  };

  return {
    setEnabled(next: boolean) {
      if (next === enabled) return;
      enabled = next;
      if (enabled) {
        push();
        ensureStarted();
      } else {
        started = false;
        native.stopKeepAlive();
      }
    },
    setBackground(next: boolean) {
      background = next;
      if (!enabled) return;
      push();
      // The service may have stopped itself while the app was away.
      if (!background) started = false;
      ensureStarted();
    },
    setActiveCount(next: number) {
      if (next === activeCount) return;
      activeCount = next;
      if (enabled) push();
    },
  };
}
