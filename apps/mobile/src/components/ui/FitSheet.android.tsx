import type { ReactNode } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  FIT_SHEET_MAX_HEIGHT,
  fitSheetBottomInset,
  type FitSheetFrameProps,
  type FitSheetProps,
} from "./FitSheet.types";
import { FloatingBarContext } from "./FloatingBar";
import { ScreenContent } from "./ScreenContent";
export type { FitSheetFrameProps, FitSheetProps } from "./FitSheet.types";

/**
 * Fork: a sheet sized to its content around the screen's own scroll view, which must not stretch
 * (no `flex-1`). An inline sheet inherits its screen's floating bar, which would stretch the card.
 * The content renders before the header for the same reason as in `FitSheet`.
 */
export function FitSheetFrame({
  header,
  avoidsKeyboard,
  background = "bg-sheet",
  onFilledChange,
  children,
}: FitSheetFrameProps) {
  return (
    <FloatingBarContext value={false}>
      <SheetContainer
        avoidsKeyboard={avoidsKeyboard}
        background={background}
        onFilledChange={onFilledChange}
      >
        <ScreenContent fitToContents>{children}</ScreenContent>
        {header}
      </SheetContainer>
    </FloatingBarContext>
  );
}

/** The route sizes the sheet to this content, so the column shrinks to fit and stops short of the top. */
export function FitSheet({
  header,
  footer,
  avoidsKeyboard,
  children,
  contentContainerClassName = "gap-2 p-2",
  contentContainerStyle,
  ...scrollProps
}: FitSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    // Material sheet drags follow the first nested-scrolling native view, and a header's
    // Compose button is one, so the content renders first in a reversed column.
    <SheetContainer avoidsKeyboard={avoidsKeyboard}>
      <ScreenContent fitToContents>
        <ScrollView
          {...scrollProps}
          nestedScrollEnabled
          contentContainerClassName={contentContainerClassName}
          className="shrink grow-0"
          contentContainerStyle={[
            footer ? undefined : { paddingBottom: fitSheetBottomInset(insets.bottom) },
            contentContainerStyle,
          ]}
        >
          {children}
          {/* Partial-height sheets keep submit actions inside the scrolling form. */}
          {footer ? (
            <View
              className="mt-4 bg-sheet-solid pt-3"
              style={{ paddingBottom: Math.max(insets.bottom, 16) }}
            >
              <View style={{ minHeight: 48 }}>{footer}</View>
            </View>
          ) : null}
        </ScrollView>
      </ScreenContent>
      {header}
    </SheetContainer>
  );
}

function SheetContainer(props: {
  readonly avoidsKeyboard?: boolean;
  readonly background?: string;
  readonly onFilledChange?: ((filled: boolean) => void) | undefined;
  readonly children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { onFilledChange } = props;
  // The native sheet adds the bottom inset under this content.
  const maxHeight = onFilledChange
    ? height - insets.top - insets.bottom
    : height * FIT_SHEET_MAX_HEIGHT;
  const style = { maxHeight };
  return props.avoidsKeyboard ? (
    <KeyboardAvoidingView
      automaticOffset
      behavior="padding"
      collapsable={false}
      className={`flex-col-reverse ${props.background ?? "bg-sheet"}`}
      style={style}
    >
      {props.children}
    </KeyboardAvoidingView>
  ) : (
    <View
      collapsable={false}
      className={`flex-col-reverse ${props.background ?? "bg-sheet"}`}
      style={style}
      onLayout={
        onFilledChange &&
        // Layout rounds to whole pixels.
        ((event) => onFilledChange(event.nativeEvent.layout.height >= maxHeight - 1))
      }
    >
      {props.children}
    </View>
  );
}
