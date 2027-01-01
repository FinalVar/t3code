import { use } from "react";
import { Platform, View } from "react-native";

import { cn } from "../../lib/cn";
import { FloatingBarContext } from "./FloatingBar";
import {
  FLOATING_SCREEN_TOP_GAP,
  resolveFloatingScreenInset,
  ROOT_SURFACE_CLASS_NAMES,
  type FloatingScreenProps,
} from "./FloatingScreen.types";
import { LiquidGlassScope, LiquidGlassTarget } from "./LiquidGlass";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { ScreenContent } from "./ScreenContent";
import { ScreenScrollViewTopInset } from "./ScreenScrollView";
import { useBarInset } from "./useBarInset";

export { FLOATING_SCREEN_TOP_GAP };

/**
 * Android bar height a screen rendering {@link FloatingScreen} adds to lists or views that do not
 * go through `ScreenScrollView`. Zero inside a FormSheet.
 */
export function useFloatingScreenInset(gap = 0): number {
  const inFormSheet = use(RoutedFormSheetContext);
  const barInset = useBarInset();
  return resolveFloatingScreenInset({ os: Platform?.OS, inFormSheet, barInset, gap });
}

/**
 * Shared shell for Android screens whose AppBar floats as liquid glass over scrolling content,
 * keeping overlays outside the glass backdrop target so they sample the content instead of going
 * solid. Inside a FormSheet, renders in flow.
 */
export function FloatingScreen({
  header,
  children,
  overlay,
  surface = "sheet",
  className,
  enabled = true,
  scrollTopGap = FLOATING_SCREEN_TOP_GAP,
  insetHorizontal,
  avoidsKeyboard,
  onContentLayout,
}: FloatingScreenProps) {
  const inFormSheet = use(RoutedFormSheetContext);
  const barInset = useBarInset();
  const floats = Platform?.OS === "android" && enabled && !inFormSheet;
  const rootClassName = cn("flex-1", className ?? ROOT_SURFACE_CLASS_NAMES[surface]);

  if (!floats) {
    return (
      <View collapsable={false} className={rootClassName}>
        {header}
        <ScreenContent
          surface={surface}
          insetHorizontal={insetHorizontal}
          avoidsKeyboard={avoidsKeyboard}
          onLayout={onContentLayout}
        >
          {children}
        </ScreenContent>
        {overlay}
      </View>
    );
  }

  return (
    <View collapsable={false} className={rootClassName}>
      <LiquidGlassScope>
        <FloatingBarContext value>
          <ScreenScrollViewTopInset value={barInset + scrollTopGap}>
            <LiquidGlassTarget style={{ flex: 1 }}>
              <ScreenContent
                surface={surface}
                insetHorizontal={insetHorizontal}
                avoidsKeyboard={avoidsKeyboard}
                onLayout={onContentLayout}
              >
                {children}
              </ScreenContent>
            </LiquidGlassTarget>
          </ScreenScrollViewTopInset>
          {overlay}
          <View pointerEvents="box-none" className="absolute inset-x-0 top-0 z-10">
            {header}
          </View>
        </FloatingBarContext>
      </LiquidGlassScope>
    </View>
  );
}
