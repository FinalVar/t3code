import { useState } from "react";
import { Platform, type ViewStyle } from "react-native";

/**
 * Fork: a virtualized list in a sheet Android sizes to its content. The list has no height of its
 * own, so it takes the height of what it laid out, and the sheet's cap shrinks it to scroll.
 */
export function useFitSheetList(enabledOverride?: boolean): {
  readonly style: ViewStyle | undefined;
  readonly onContentSizeChange: ((width: number, height: number) => void) | undefined;
} {
  const [height, setHeight] = useState<number | null>(null);
  const enabled = enabledOverride ?? Platform.OS === "android";
  if (!enabled) return { style: undefined, onContentSizeChange: undefined };
  return {
    // One point until the first measure, so the list lays out its first rows.
    style: { height: height ?? 1, flexGrow: 0, flexShrink: 1 },
    onContentSizeChange: (_width, next) => {
      const rounded = Math.ceil(next);
      setHeight((current) => (current === rounded ? current : rounded));
    },
  };
}
