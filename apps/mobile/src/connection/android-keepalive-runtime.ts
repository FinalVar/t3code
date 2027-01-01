import { isThreadWorking } from "@t3tools/client-runtime/state/thread-inbox";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { getMessages, mSource, msg, part, plural, type M } from "gt-react-native";
import { AppState } from "react-native";

import { appAtomRegistry } from "../state/atom-registry";
import { mobilePreferencesAtom } from "../state/preferences";
import { searchThreadShellsAtom } from "../state/threads";
import { createKeepAliveController, nativeKeepAlive } from "./android-keepalive";

// The notification text, in the language on screen: English until GT has loaded its catalog.
let m: M = mSource;
function refreshMessages(): void {
  getMessages().then(
    (resolved) => {
      m = resolved;
    },
    () => {},
  );
}

function describeActivity(count: number): string {
  refreshMessages();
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
  refreshMessages();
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
