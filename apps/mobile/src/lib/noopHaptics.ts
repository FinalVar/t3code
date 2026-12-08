/**
 * Drop-in no-op shim for `expo-haptics` bundled on Android via `metro.config.js` so haptic
 * motor feedback is disabled across every screen and interaction without breaking tests or iOS.
 */
export enum NotificationFeedbackType {
  Success = "success",
  Warning = "warning",
  Error = "error",
}

export enum ImpactFeedbackStyle {
  Light = "light",
  Medium = "medium",
  Heavy = "heavy",
  Soft = "soft",
  Rigid = "rigid",
}

export enum AndroidHaptics {
  Confirm = "confirm",
  Reject = "reject",
  Gesture_Start = "gesture-start",
  Gesture_End = "gesture-end",
  Toggle_On = "toggle-on",
  Toggle_Off = "toggle-off",
  Clock_Tick = "clock-tick",
  Context_Click = "context-click",
  Drag_Start = "drag-start",
  Keyboard_Tap = "keyboard-tap",
  Keyboard_Press = "keyboard-press",
  Keyboard_Release = "keyboard-release",
  Long_Press = "long-press",
  Virtual_Key = "virtual-key",
  Virtual_Key_Release = "virtual-key-release",
  No_Haptics = "no-haptics",
  Segment_Tick = "segment-tick",
  Segment_Frequent_Tick = "segment-frequent-tick",
  Text_Handle_Move = "text-handle-move",
}

export function notificationAsync(_type?: NotificationFeedbackType): Promise<void> {
  return Promise.resolve();
}

export function impactAsync(_style?: ImpactFeedbackStyle): Promise<void> {
  return Promise.resolve();
}

export function selectionAsync(): Promise<void> {
  return Promise.resolve();
}

export function performAndroidHapticsAsync(_type: AndroidHaptics): Promise<void> {
  return Promise.resolve();
}
