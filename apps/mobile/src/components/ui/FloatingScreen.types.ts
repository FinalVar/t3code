import type { ComponentProps, ReactNode } from "react";
import type { LayoutChangeEvent } from "react-native";

import type { ScreenContent } from "./ScreenContent";

// Keeps the first section clear of the bar's glass while a ScreenScrollView rests at the top.
export const FLOATING_SCREEN_TOP_GAP = 12;

export type FloatingScreenSurface = NonNullable<ComponentProps<typeof ScreenContent>["surface"]>;

export const ROOT_SURFACE_CLASS_NAMES: Record<FloatingScreenSurface, string> = {
  sheet: "bg-sheet",
  screen: "bg-screen",
  canvas: "bg-thread-canvas",
  drawer: "bg-drawer",
};

export interface FloatingScreenProps {
  readonly header: ReactNode;
  readonly children: ReactNode;
  readonly overlay?: ReactNode;
  readonly surface?: FloatingScreenSurface;
  readonly className?: string;
  readonly enabled?: boolean;
  readonly scrollTopGap?: number;
  readonly insetHorizontal?: boolean;
  /** Shrinks the body above the keyboard, for a screen with a search field. */
  readonly avoidsKeyboard?: boolean;
  readonly onContentLayout?: (event: LayoutChangeEvent) => void;
}

export function resolveFloatingScreenInset(input: {
  readonly os: string | undefined;
  readonly enabled?: boolean;
  readonly inFormSheet: boolean;
  readonly barInset: number;
  readonly gap?: number;
}): number {
  return input.os === "android" && (input.enabled ?? true) && !input.inFormSheet
    ? input.barInset + (input.gap ?? 0)
    : 0;
}
