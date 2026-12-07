import { createContext } from "react";

import type { MobileThemeVariables } from "../../lib/mobileTheme";

/**
 * Android: the screen's AppBar floats over the body as liquid glass instead of sitting above it in
 * flow. The body then runs under the bar and insets its content by the bar, as on iOS.
 */
export const FloatingBarContext = createContext(false);

/** The theme color of the page under a floating bar, which its frosted band takes on. */
export const FloatingBarCanvasContext =
  createContext<keyof MobileThemeVariables>("--color-thread-canvas");
