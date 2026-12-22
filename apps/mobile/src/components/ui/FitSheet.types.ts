import type { ReactNode } from "react";
import { Platform, type ScrollViewProps } from "react-native";

/** The body of a `sheetRoute({ androidFit: true })` screen: a header over one scrolling form. */
export interface FitSheetProps extends Omit<
  ScrollViewProps,
  "children" | "className" | "nestedScrollEnabled" | "contentInsetAdjustmentBehavior"
> {
  readonly header: ReactNode;
  readonly children: ReactNode;
  /** Submit actions, kept reachable below the form. */
  readonly footer?: ReactNode;
  /** Lifts the sheet above the keyboard, for forms whose inputs sit low. */
  readonly avoidsKeyboard?: boolean;
}

export const fitSheetBottomInset = (bottom: number) => Math.max(bottom, 18) + 18;

/** Fork: the share of the window a sheet sized to its content grows to before it scrolls. */
export const FIT_SHEET_MAX_HEIGHT = 0.9;

/** Fork: a header over the screen's own scroll view, in a sheet sized to its content. */
export interface FitSheetFrameProps {
  readonly header: ReactNode;
  readonly children: ReactNode;
  readonly avoidsKeyboard?: boolean;
  /** The surface behind the header. Defaults to `bg-sheet`. */
  readonly background?: "bg-sheet" | "bg-header";
  /**
   * Android only: lets the sheet grow up to the status bar, past FIT_SHEET_MAX_HEIGHT, and hears
   * whether its content fills all of that.
   */
  readonly onFilledChange?: ((filled: boolean) => void) | undefined;
}

/**
 * Fork: the class of the scroll view inside a `FitSheetFrame`. Android measures it at its content
 * height, so it must not stretch; elsewhere it fills the sheet.
 */
export const fitSheetScrollClassName = Platform.OS === "android" ? "shrink grow-0" : "flex-1";
