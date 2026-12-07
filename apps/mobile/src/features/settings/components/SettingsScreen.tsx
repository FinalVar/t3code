import { useRoute } from "@react-navigation/native";
import { use, type ReactNode } from "react";
import { Platform, View } from "react-native";

import type { AppBarProps } from "../../../components/ui/AppBar.types";
import { AppBar } from "../../../components/ui/AppBar";
import { ScreenContent as SettingsScreenContent } from "../../../components/ui/ScreenContent";
import { useWorkspaceTabControls } from "../../layout/workspace/WorkspaceTabsContext";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useCompactWorkspaceTabs } from "../../layout/workspace/useSystemWorkspaceTabBar";
import { useSettingsPageBack } from "../useSettingsPageBack";
import {
  ScreenScrollViewBottomInset,
  ScreenScrollViewSurface,
  ScreenScrollViewTopInset,
} from "../../../components/ui/ScreenScrollView";
import { FloatingBarCanvasContext, FloatingBarContext } from "../../../components/ui/FloatingBar";
import { LiquidGlassScope, LiquidGlassTarget } from "../../../components/ui/LiquidGlass";
import { RoutedFormSheetContext } from "../../../components/ui/RoutedFormSheetContext";
import { useBarInset } from "../../../components/ui/useBarInset";
import { useAdaptiveWorkspaceLayout } from "../../layout/adaptive-workspace-context";

export { SettingsScreenContent };

// Keeps the first section clear of the bar's fade while the page rests at the top.
const FLOATING_BAR_CONTENT_GAP = 12;

/**
 * Android phones float a settings page's bar over its content as liquid glass, as iOS does; this is
 * where the page's content starts. Pages whose own list is not a ScreenScrollView pad by it.
 */
export function useSettingsBarOverlap(): number {
  const inFormSheet = use(RoutedFormSheetContext);
  const { layout } = useAdaptiveWorkspaceLayout();
  const barInset = useBarInset();
  return Platform.OS === "android" && !inFormSheet && !layout.usesSplitView
    ? barInset + FLOATING_BAR_CONTENT_GAP
    : 0;
}

export function SettingsScreen(
  props: Pick<
    AppBarProps,
    "title" | "actions" | "refresh" | "trailing" | "search" | "menus" | "guardBack"
  > & {
    readonly children: ReactNode;
    readonly workspaceRoot?: boolean;
  },
) {
  const route = useRoute();
  const workspace = useWorkspaceTabControls();
  const deviceType = useDeviceType();
  const compactTabs = useCompactWorkspaceTabs();
  const back = useSettingsPageBack();
  const cover = deviceType === "duo-folded";
  // Opened as a workspace tab, the Settings list has nothing to go back to.
  // On Android phones there is no bottom tab bar, so Settings is a pushed screen with Back.
  const workspaceRoot =
    props.workspaceRoot ||
    (Platform.OS !== "android" && workspace !== null && route.name === "Settings");

  const surfaceClassName = workspaceRoot || cover ? "bg-screen" : "bg-sheet";
  const barOverlap = useSettingsBarOverlap();

  const bar = (
    <AppBar
      title={props.title}
      actions={props.actions}
      refresh={props.refresh}
      search={props.search}
      trailing={props.trailing}
      menus={props.menus}
      onBack={workspaceRoot ? undefined : back}
      guardBack={props.guardBack}
      hideBottomBorder
    />
  );
  const body = (
    <ScreenScrollViewBottomInset value={deviceType === "pad" || compactTabs ? 80 : 0}>
      <ScreenScrollViewSurface value={surfaceClassName}>
        <SettingsScreenContent>{props.children}</SettingsScreenContent>
      </ScreenScrollViewSurface>
    </ScreenScrollViewBottomInset>
  );

  if (barOverlap === 0) {
    return (
      <View collapsable={false} className={`flex-1 ${surfaceClassName}`}>
        {bar}
        {body}
      </View>
    );
  }

  // The page runs under the bar; the bar draws on top and samples it as glass.
  return (
    <View collapsable={false} className={`flex-1 ${surfaceClassName}`}>
      <LiquidGlassScope>
        <FloatingBarContext value>
          <FloatingBarCanvasContext
            value={surfaceClassName === "bg-screen" ? "--color-screen" : "--color-sheet-solid"}
          >
            <ScreenScrollViewTopInset value={barOverlap}>
              <LiquidGlassTarget style={{ flex: 1 }}>{body}</LiquidGlassTarget>
            </ScreenScrollViewTopInset>
            <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
              {bar}
            </View>
          </FloatingBarCanvasContext>
        </FloatingBarContext>
      </LiquidGlassScope>
    </View>
  );
}
