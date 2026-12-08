import { requireOptionalNativeModule } from "expo";
import { AsyncResult } from "effect/reactivity";
import { AppState, Platform } from "react-native";

import { appAtomRegistry } from "../state/atom-registry";
import { mobilePreferencesAtom } from "../state/preferences";

interface NativeKeepAliveModule {
  startKeepAlive(title: string, subtitle: string): boolean;
  stopKeepAlive(): boolean;
  evictConnectionPool(): void;
  isIgnoringBatteryOptimizations(): boolean;
  requestIgnoreBatteryOptimizations(): boolean;
}

const nativeKeepAlive =
  Platform.OS === "android"
    ? requireOptionalNativeModule<NativeKeepAliveModule>("T3KeepAlive")
    : null;

const DEFAULT_TITLE = "T3 Code";
const DEFAULT_SUBTITLE = "Background connection keep-alive active";

/**
 * Drops stale idle HTTP sockets from OkHttp's shared connection pool on network switches and
 * long background resumes so route checks and auth handshakes open fresh sockets immediately.
 */
export function evictAndroidConnectionPool(): void {
  if (Platform.OS !== "android" || !nativeKeepAlive) return;
  try {
    nativeKeepAlive.evictConnectionPool();
  } catch {
    // Best-effort network hygiene.
  }
}

export function setAndroidKeepAliveRunning(
  enabled: boolean,
  title = DEFAULT_TITLE,
  subtitle = DEFAULT_SUBTITLE,
): boolean {
  if (Platform.OS !== "android" || !nativeKeepAlive) return false;
  try {
    if (!enabled) return nativeKeepAlive.stopKeepAlive();
    if (AppState.currentState === "background") return false;
    return nativeKeepAlive.startKeepAlive(title, subtitle);
  } catch {
    return false;
  }
}

export function isIgnoringAndroidBatteryOptimizations(): boolean {
  if (Platform.OS !== "android" || !nativeKeepAlive) return true;
  try {
    return nativeKeepAlive.isIgnoringBatteryOptimizations();
  } catch {
    return true;
  }
}

export function requestIgnoreAndroidBatteryOptimizations(): boolean {
  if (Platform.OS !== "android" || !nativeKeepAlive) return false;
  try {
    return nativeKeepAlive.requestIgnoreBatteryOptimizations();
  } catch {
    return false;
  }
}

/**
 * Keeps the Android foreground keep-alive service aligned with the user's preference (on by
 * default on Android). Only starts the service while foregrounded to comply with Android 12+
 * foreground service launch rules.
 */
export function installAndroidKeepAlive(): () => void {
  if (Platform.OS !== "android" || !nativeKeepAlive) return () => {};

  let desired = true;
  let started = false;

  const sync = (forceStart = false) => {
    if (!desired) {
      if (started) {
        started = false;
        setAndroidKeepAliveRunning(false);
      } else {
        setAndroidKeepAliveRunning(false);
      }
      return;
    }
    if (AppState.currentState === "background") return;
    if (forceStart || !started) {
      started = setAndroidKeepAliveRunning(true);
    }
  };

  const unsubscribePreferences = appAtomRegistry.subscribe(
    mobilePreferencesAtom,
    (result) => {
      if (!AsyncResult.isSuccess(result)) return;
      desired = result.value.androidBackgroundKeepAliveEnabled !== false;
      sync();
    },
    { immediate: true },
  );

  // Start immediately on launch (default is enabled) and re-ensure on foreground return.
  sync(true);

  const appStateSubscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      sync(true);
    }
  });

  return () => {
    unsubscribePreferences();
    appStateSubscription.remove();
  };
}
