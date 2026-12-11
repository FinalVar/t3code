// Fork: on Android, metro.config.js resolves every `expo-haptics` import but this file's own to
// this module, so the Haptic feedback setting can silence the motor everywhere at once.
import * as Haptics from "expo-haptics";
import { Vibration } from "react-native";

export * from "expo-haptics";

let enabled = false;

export function setAndroidHapticsEnabled(next: boolean): void {
  enabled = next;
}

export const notificationAsync: typeof Haptics.notificationAsync = (type) =>
  enabled ? Haptics.notificationAsync(type) : Promise.resolve();

export const impactAsync: typeof Haptics.impactAsync = (style) =>
  enabled ? Haptics.impactAsync(style) : Promise.resolve();

export const selectionAsync: typeof Haptics.selectionAsync = () =>
  enabled ? Haptics.selectionAsync() : Promise.resolve();

export const performAndroidHapticsAsync: typeof Haptics.performAndroidHapticsAsync = (type) =>
  enabled ? Haptics.performAndroidHapticsAsync(type) : Promise.resolve();

/** React Native's Vibration is the app's other way to buzz; it follows the same setting. */
export function gateAndroidVibration(): () => void {
  const vibrate = Vibration.vibrate;
  Vibration.vibrate = (...args) => {
    if (enabled) vibrate(...args);
  };
  return () => {
    Vibration.vibrate = vibrate;
  };
}
