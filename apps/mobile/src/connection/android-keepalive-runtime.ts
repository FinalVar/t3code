import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import { AsyncResult } from "effect/reactivity";
import { msg, part, plural } from "gt-react-native";
import { AppState } from "react-native";

import { m } from "../i18n/messages";
import { appAtomRegistry } from "../state/atom-registry";
import { mobilePreferencesAtom } from "../state/preferences";
import { searchThreadShellsAtom } from "../state/threads";
import { createKeepAliveController, nativeKeepAlive } from "./android-keepalive";

function describeActivity(count: number): string {
  return count === 0
    ? m(msg("No active agents"))
    : m(
        msg`${plural(
          { count },
          {
            one: part`${{ count }} active agent`,
            other: part`${{ count }} active agents`,
          },
        )}`,
      );
}

/** Runs the keep-alive service on Android while the user leaves it on (the default). */
export function installAndroidKeepAlive(): () => void {
  if (!nativeKeepAlive) return () => {};
  const controller = createKeepAliveController(nativeKeepAlive, describeActivity);
  const unsubscribePreferences = appAtomRegistry.subscribe(
    mobilePreferencesAtom,
    (result) => {
      if (!AsyncResult.isSuccess(result)) return;
      controller.setEnabled(result.value.androidBackgroundKeepAliveEnabled !== false);
    },
    { immediate: true },
  );
  const unsubscribeThreads = appAtomRegistry.subscribe(
    searchThreadShellsAtom,
    (threads) => controller.setActiveCount(threads.filter(isThreadWorking).length),
    { immediate: true },
  );
  controller.setBackground(AppState.currentState === "background");
  const appStateSubscription = AppState.addEventListener("change", (state) => {
    controller.setBackground(state === "background");
  });
  return () => {
    unsubscribePreferences();
    unsubscribeThreads();
    appStateSubscription.remove();
  };
}
