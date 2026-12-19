import { useState } from "react";
import { View } from "react-native";
import { FormSheet } from "react-native-screens";
import { useResolveClassNames } from "uniwind";
import { AppBar } from "./AppBar";
import { BottomSheetContext } from "./BottomSheetContext";
import { FitSheetFrame } from "./FitSheet";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { SheetOpenContext } from "./SheetOpenContext";
import type { SheetProps } from "./Sheet.types";
export type { SheetProps } from "./Sheet.types";

export function Sheet(props: SheetProps) {
  // Fork: the card's color, which also fills the system bar inset under the content.
  const containerStyle = useResolveClassNames("bg-sheet-solid");
  const [isOpen, setIsOpen] = useState(true);
  return (
    <FormSheet
      isOpen={isOpen}
      // Fork: the sheet opens as tall as its content, up to FIT_SHEET_MAX_HEIGHT, then scrolls.
      detents="fitToContents"
      prefersGrabberVisible={false}
      preventNativeDismiss={props.dismissDisabled}
      nativeContainerStyle={containerStyle}
      onDismiss={props.onClose}
      onNativeDismiss={props.onClose}
    >
      <BottomSheetContext value>
        <RoutedFormSheetContext value={false}>
          <View collapsable={false} className="bg-header">
            <FitSheetFrame
              background="bg-header"
              header={
                <AppBar
                  sheet
                  title={props.title}
                  onBack={props.dismissDisabled ? undefined : () => setIsOpen(false)}
                  hideBottomBorder
                />
              }
            >
              <SheetOpenContext value={isOpen}>{props.children}</SheetOpenContext>
            </FitSheetFrame>
            <View
              pointerEvents="none"
              className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
            />
          </View>
        </RoutedFormSheetContext>
      </BottomSheetContext>
    </FormSheet>
  );
}
