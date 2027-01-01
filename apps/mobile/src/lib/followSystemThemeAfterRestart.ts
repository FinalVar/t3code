import {
  Appearance,
  AppState,
  DeviceEventEmitter,
  Platform,
  TurboModuleRegistry,
  type TurboModule,
} from "react-native";

interface NativeAppearance extends TurboModule {
  readonly getColorScheme: () => "light" | "dark";
}

/**
 * Fork: Back destroys the activity while the keep-alive service holds the process. React Native
 * only learns of a theme change from a living activity, so the next one opened in the old colors.
 * Reads the system's answer again on every return and passes a change on as React Native would.
 */
export function followSystemThemeAfterRestart(): () => void {
  if (Platform.OS !== "android") return () => {};
  const native = TurboModuleRegistry.get<NativeAppearance>("Appearance");
  const subscription = AppState.addEventListener("change", (state) => {
    if (state !== "active" || !native) return;
    const colorScheme = native.getColorScheme();
    if (colorScheme !== Appearance.getColorScheme()) {
      DeviceEventEmitter.emit("appearanceChanged", { colorScheme });
    }
  });
  return () => subscription.remove();
}
