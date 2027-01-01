import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Platform } from "react-native";

import { appAtomRegistry } from "../state/atom-registry";
import { mobilePreferencesAtom } from "../state/preferences";
import { gateAndroidVibration, setAndroidHapticsEnabled } from "./androidHaptics";

/** Fork: Android vibrates only once the user turns Haptic feedback on in Settings → Chat. */
export function installAndroidHaptics(): () => void {
  if (Platform.OS !== "android") return () => {};
  const restoreVibration = gateAndroidVibration();
  const unsubscribe = appAtomRegistry.subscribe(
    mobilePreferencesAtom,
    (result) => {
      if (AsyncResult.isSuccess(result)) {
        setAndroidHapticsEnabled(result.value.androidHapticsEnabled === true);
      }
    },
    { immediate: true },
  );
  return () => {
    unsubscribe();
    restoreVibration();
  };
}
