import { createContext } from "react";

/**
 * Android: the screen's AppBar floats over the body as liquid glass instead of sitting above it in
 * flow. The body then runs under the bar and insets its content by the bar, as on iOS.
 */
export const FloatingBarContext = createContext(false);
