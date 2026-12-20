import { HorizontalFloatingToolbar, RNHostView } from "@expo/ui/jetpack-compose";
import { StyleSheet, View } from "react-native";

import { NativeHeaderToolbar } from "../../native/NativeHeaderToolbar";
import { LiquidGlass, useHasLiquidGlass } from "./LiquidGlass";
import { NativeThemeHost } from "./NativeThemeHost.android";
import type { ToolbarProps } from "./Toolbar.types";
import { useControlTheme } from "./useControlTheme";

function ToolbarRoot(props: ToolbarProps) {
  const { colors } = useControlTheme();
  const hasLiquidGlass = useHasLiquidGlass();
  if (props.placement) return <NativeHeaderToolbar {...props} />;
  if (hasLiquidGlass) {
    return (
      <View
        collapsable={false}
        className="max-w-full flex-row items-center self-center rounded-full px-2 py-1.5"
      >
        <LiquidGlass pointerEvents="none" style={StyleSheet.absoluteFill} shadowOpacity={0.14} />
        {props.children}
      </View>
    );
  }
  return (
    <NativeThemeHost
      matchContents
      ignoreSafeAreaKeyboardInsets
      style={{ alignSelf: "center", maxWidth: "100%" }}
    >
      <HorizontalFloatingToolbar
        colors={{
          toolbarContainerColor: colors["--color-grouped-card"],
          toolbarContentColor: colors["--color-foreground"],
        }}
      >
        <RNHostView matchContents>{props.children}</RNHostView>
      </HorizontalFloatingToolbar>
    </NativeThemeHost>
  );
}

export const Toolbar = Object.assign(ToolbarRoot, {
  Button: NativeHeaderToolbar.Button,
  Custom: NativeHeaderToolbar.Custom,
  Label: NativeHeaderToolbar.Label,
  Menu: NativeHeaderToolbar.Menu,
  MenuAction: NativeHeaderToolbar.MenuAction,
  SearchBarSlot: NativeHeaderToolbar.SearchBarSlot,
  Spacer: NativeHeaderToolbar.Spacer,
});
