import { use } from "react";
import { View } from "react-native";

import { cn } from "../../lib/cn";
import {
  FLOATING_SCREEN_TOP_GAP,
  ROOT_SURFACE_CLASS_NAMES,
  type FloatingScreenProps,
} from "./FloatingScreen.types";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { ScreenContent } from "./ScreenContent";

export { FLOATING_SCREEN_TOP_GAP };

export function useFloatingScreenInset(_gap = 0): number {
  use(RoutedFormSheetContext);
  return 0;
}

export function FloatingScreen({
  header,
  children,
  overlay,
  surface = "sheet",
  className,
  insetHorizontal,
  avoidsKeyboard,
  onContentLayout,
}: FloatingScreenProps) {
  return (
    <View
      collapsable={false}
      className={cn("flex-1", className ?? ROOT_SURFACE_CLASS_NAMES[surface])}
    >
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
