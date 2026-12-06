import type { ViewProps } from "react-native";

export interface LiquidGlassProps extends ViewProps {
  /** dp; negative draws a capsule. */
  readonly cornerRadius?: number;
  readonly blurRadius?: number;
  /** How far in from the rim the backdrop bends, in dp. */
  readonly lensHeight?: number;
  /** How far the rim pulls the backdrop inward, in dp. */
  readonly lensAmount?: number;
  readonly dispersion?: boolean;
  readonly saturation?: number;
  /** Tint over the backdrop; defaults to the screen color at 40% opacity. */
  readonly surfaceColor?: string;
  /** Painted instead when there is no backdrop to sample. */
  readonly fallbackColor?: string;
  /** Rim light opacity, 0 to 1. */
  readonly highlight?: number;
  readonly shadowOpacity?: number;
}
