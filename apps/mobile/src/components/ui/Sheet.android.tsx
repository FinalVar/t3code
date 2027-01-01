import { requireNativeView } from "expo";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View, type ViewProps } from "react-native";
import { FormSheet } from "react-native-screens";
import { useResolveClassNames } from "uniwind";
import { AppBar } from "./AppBar";
import { BottomSheetContext } from "./BottomSheetContext";
import { FitSheetFrame } from "./FitSheet";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { ScreenContent } from "./ScreenContent";
import { SheetFitsContentContext } from "./SheetFitsContentContext";
import { SheetOpenContext } from "./SheetOpenContext";
import type { SheetProps } from "./Sheet.types";
export type { SheetProps } from "./Sheet.types";

/** Fork: stops drags from moving or closing the sheet around it; the back gesture still closes it. */
const SheetDragLock = requireNativeView<ViewProps & { readonly locked: boolean }>("T3SheetDrag");

export function Sheet(props: SheetProps) {
  // Fork: a form, or a stack of pages, keeps one height while its content changes.
  const fixedHeight =
    props.fullHeight === true || props.confirm !== undefined || props.pages !== undefined;
  // Fork: the card's color, which also fills the system bar inset under the content.
  const containerStyle = useResolveClassNames(fixedHeight ? "bg-header" : "bg-sheet-solid");
  const gt = useGT();
  const [kept, setKept] = useState(true);
  const [filled, setFilled] = useState(false);
  const isOpen = kept && props.open !== false;
  const { confirm, pages = [] } = props;
  const page = pages.at(-1);
  const close = props.dismissDisabled
    ? undefined
    : (props.onCloseRequest ?? (() => setKept(false)));
  return (
    <FormSheet
      isOpen={isOpen}
      // Fork: the sheet opens as tall as its content, up to FIT_SHEET_MAX_HEIGHT (or the
      // status bar with `growsToStatusBar`), then scrolls.
      detents={fixedHeight ? (props.fullHeight ? [0.9] : [0.5, 0.9]) : "fitToContents"}
      prefersGrabberVisible={false}
      // Back and a swipe leave the pushed page first.
      preventNativeDismiss={
        props.dismissDisabled || page !== undefined || props.onCloseRequest !== undefined
      }
      onNativeDismissPrevented={
        page ? page.onBack : props.dismissDisabled ? undefined : props.onCloseRequest
      }
      nativeContainerStyle={containerStyle}
      onDidAppear={props.onShown}
      onDismiss={props.onClose}
      onNativeDismiss={props.onClose}
    >
      <BottomSheetContext value>
        <RoutedFormSheetContext value={false}>
          {fixedHeight ? (
            <View collapsable={false} className="absolute inset-0 bg-header">
              {page ? (
                <AppBar
                  sheet
                  title={page.title}
                  onBack={page.onBack}
                  hideBottomBorder
                  {...(page.confirm ? { confirm: page.confirm } : {})}
                />
              ) : (
                <AppBar
                  sheet
                  title={props.title}
                  hideBottomBorder
                  {...(confirm
                    ? { confirm, onClose: close, closeAccessibilityLabel: gt`Cancel` }
                    : { onBack: close })}
                />
              )}
              <ScreenContent avoidsKeyboard={confirm !== undefined || page?.confirm !== undefined}>
                <SheetOpenContext value={isOpen}>
                  {/* Stays mounted under a page, so the form keeps its scroll position. */}
                  <View collapsable={false} className={page ? "hidden" : "flex-1"}>
                    {props.children}
                  </View>
                  {pages.map((entry) => (
                    <View
                      key={entry.key}
                      collapsable={false}
                      className={entry === page ? "flex-1" : "hidden"}
                    >
                      {entry.children}
                    </View>
                  ))}
                </SheetOpenContext>
              </ScreenContent>
              <View
                pointerEvents="none"
                className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
              />
            </View>
          ) : (
            <View collapsable={false} className="bg-header">
              <FitSheetFrame
                background="bg-header"
                onFilledChange={props.growsToStatusBar ? setFilled : undefined}
                header={
                  <AppBar
                    sheet
                    title={props.title}
                    onBack={close}
                    hideBottomBorder
                  />
                }
              >
                <SheetFitsContentContext value>
                  <SheetOpenContext value={isOpen}>{props.children}</SheetOpenContext>
                </SheetFitsContentContext>
              </FitSheetFrame>
              {props.growsToStatusBar ? <SheetDragLock locked={filled} /> : null}
              {filled ? null : (
                <View
                  pointerEvents="none"
                  className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
                />
                )}
            </View>
          )}
        </RoutedFormSheetContext>
      </BottomSheetContext>
    </FormSheet>
  );
}
