import type { ViewProps } from "react-native";

/**
 * FlClash's iOS 27 glass styles (prism_ui `LiquidGlassStyle`): `regular` for bar buttons and
 * chips, `pill` for a bar that content runs under (the composer, as the tab bar), `menu` for
 * menu cards.
 */
export type LiquidGlassVariant = "regular" | "pill" | "menu";

export interface LiquidGlassProps extends ViewProps {
  /** dp; negative draws a capsule. */
  readonly cornerRadius?: number;
  readonly variant?: LiquidGlassVariant;
  /** Painted instead when there is no backdrop to sample. */
  readonly fallbackColor?: string;
  readonly shadowOpacity?: number;
}

export interface GlassPressProps extends ViewProps {
  /** Defaults to true. */
  readonly enabled?: boolean;
}
