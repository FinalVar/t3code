import { useRoute } from "@react-navigation/native";
import type { ReactNode } from "react";
import { Platform } from "react-native";

import type { AppBarProps } from "../../../components/ui/AppBar.types";
import { AppBar } from "../../../components/ui/AppBar";
import {
  FLOATING_SCREEN_TOP_GAP,
  FloatingScreen,
  useFloatingScreenInset,
} from "../../../components/ui/FloatingScreen";
import { ScreenContent as SettingsScreenContent } from "../../../components/ui/ScreenContent";
import { useWorkspaceTabControls } from "../../layout/workspace/WorkspaceTabsContext";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useCompactWorkspaceTabs } from "../../layout/workspace/useSystemWorkspaceTabBar";
import { useSettingsPageBack } from "../useSettingsPageBack";
import {
  ScreenScrollViewBottomInset,
  ScreenScrollViewSurface,
} from "../../../components/ui/ScreenScrollView";

export { SettingsScreenContent };

/**
 * Android floats a settings page's bar over its content as liquid glass, as iOS does; this is
 * where the page's content starts. Pages whose own list is not a ScreenScrollView pad by it.
 */
export function useSettingsBarOverlap(): number {
  return useFloatingScreenInset(FLOATING_SCREEN_TOP_GAP);
}

export function SettingsScreen(
  props: Pick<
    AppBarProps,
    | "title"
    | "subtitle"
    | "actions"
    | "refresh"
    | "trailing"
    | "search"
    | "menus"
    | "guardBack"
    | "confirm"
    | "onClose"
    | "closeAccessibilityLabel"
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

  const surface = workspaceRoot || cover ? "screen" : "sheet";
  const surfaceClassName = surface === "screen" ? "bg-screen" : "bg-sheet";

  const bar = (
    <AppBar
      title={props.title}
        subtitle={props.subtitle}
      actions={props.actions}
      refresh={props.refresh}
      search={props.search}
      trailing={props.trailing}
      menus={props.menus}
        confirm={props.confirm}
        onBack={workspaceRoot || props.onClose ? undefined : back}
        onClose={props.onClose}
        closeAccessibilityLabel={props.closeAccessibilityLabel}
      guardBack={props.guardBack}
      hideBottomBorder
    />
  );

  return (
    <FloatingScreen surface={surface} header={bar}>
      <ScreenScrollViewBottomInset value={deviceType === "pad" || compactTabs ? 80 : 0}>
        <ScreenScrollViewSurface value={surfaceClassName}>{props.children}</ScreenScrollViewSurface>
      </ScreenScrollViewBottomInset>
    </FloatingScreen>
  );
}
