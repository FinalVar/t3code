import { createContext, use, type ReactNode } from "react";
import { View, type ViewProps } from "react-native";

import type { LiquidGlassProps } from "./LiquidGlass.types";

const UnsupportedGlassContext = createContext(false);

// iOS draws system glass through expo-glass-effect; these only exist so shared screens can mark
// their backdrop once.
export function LiquidGlassScope(props: { readonly children: ReactNode }) {
  return props.children;
}

export function LiquidGlassTarget(props: ViewProps & { readonly children: ReactNode }) {
  return <View {...props} />;
}

export function LiquidGlass({ fallbackColor, ...props }: LiquidGlassProps) {
  return <View {...props} style={[{ backgroundColor: fallbackColor }, props.style]} />;
}

export function useHasLiquidGlass() {
  return use(UnsupportedGlassContext);
}
