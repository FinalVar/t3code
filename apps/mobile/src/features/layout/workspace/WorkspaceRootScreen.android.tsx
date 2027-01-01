import { useGT } from "gt-react-native";
import { WorkspaceNoTabs } from "./WorkspaceNoTabs";
import { useEnabledNavigationTabs } from "./navigation-tabs";
import { NAVIGATION_TAB_ORDER } from "./navigation-tab-order";
import { WorkspaceExtraTab } from "./WorkspaceExtraTab";
import { useLayoutEffect, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { AppBar } from "../../../components/ui/AppBar";
import { FloatingScreen } from "../../../components/ui/FloatingScreen";
import { WorkspaceEmptyDetail } from "../WorkspaceEmptyDetail";
import { ScreenContent } from "../../../components/ui/ScreenContent";
import { HomeRouteScreen } from "../../home/HomeRouteScreen";
import { holdLaunchSplashForHomeRows } from "../../home/home-launch-splash";
import { PullRequestsScreen } from "../../pull-requests/PullRequestsScreen";
import { ListSearchToolbar } from "./ListSearchToolbar.android";
import { IssuesScreen } from "../../issues/IssuesScreen";
import { useAdaptiveWorkspaceLayout } from "../AdaptiveWorkspaceLayout";
import { WorkspaceSettledContentWidthContext } from "../workspace-content-width";
import {
  WorkspaceTabsContext,
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "./WorkspaceTabsContext";
import { WorkspaceTabPanes } from "./WorkspaceTabPanes";
import { WorkspaceAppBarScope } from "../../../components/ui/WorkspaceAppBar.android";
import { usePaneRole } from "../../../components/ui/Pane";
import { AndroidWorkspaceSidebar } from "./AndroidWorkspaceSidebar.android";
import type { WorkspaceTab } from "./workspace-tabs-state";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { useHardwareBack } from "../../../lib/backHandler";

const TABS: readonly WorkspaceTab[] = NAVIGATION_TAB_ORDER;
// Phones show only the thread list: no tab bar, Settings opens from the brand title.
const PHONE_TABS: readonly WorkspaceTab[] = ["threads"];

// The cached shells can be read before Home renders, and the splash must not hide in between.
const releaseLaunchSplash = holdLaunchSplashForHomeRows();

export function WorkspaceRootScreen() {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- lets go of the native splash after the children's layout effects, where a list with rows takes its own hold
  useLayoutEffect(releaseLaunchSplash, []);
  return usePaneRole() === "sidebar" ? <AndroidWorkspaceSidebar /> : <WorkspaceRoot />;
}

function WorkspaceRoot() {
  const gt = useGT();
  const { layout, workspacePageWidth } = useAdaptiveWorkspaceLayout();
  const controls = useWorkspaceTabControls()!;
  const tab = useWorkspaceTabsSelector((state) => state.selectedTab)!;
  const searchResting = useWorkspaceTabsSelector(
    (state) => state.tabs[state.selectedTab].searchMode === "resting",
  );
  const enabled = useEnabledNavigationTabs();
  // Keep context references stable across tab switches so hidden panes do not re-render.
  const paneContext = useMemo(
    () => ({ ...controls, bottomClearance: layout.usesSplitView ? controls.bottomClearance : 16 }),
    [controls, layout.usesSplitView],
  );
  const selectTab = useSelectWorkspaceTab();
  // Tabs are panes of Home, not routes, so Back has nothing to pop and would leave the app.
  // An open search keeps Back for itself.
  useHardwareBack(
    tab !== "threads" && enabled.includes("threads") && searchResting === true,
    () => {
      selectTab("threads");
      return true;
    },
  );

  const renderPane = (tab: WorkspaceTab) =>
    tab === "threads" ? (
      <HomeRouteScreen />
    ) : tab === "usage" || tab === "workflows" ? (
      <WorkspacePageFrame width={workspacePageWidth ?? null}>
        <WorkspaceExtraTab tab={tab} />
      </WorkspacePageFrame>
    ) : layout.usesSplitView ? (
      <>
        <NativeStackScreenOptions options={{ headerShown: false }} />
        <FloatingScreen
          surface="screen"
          header={
            <AppBar
              embedded
              hideBottomBorder
              title={
                tab === "issues"
                  ? gt({ context: "screen title, list of issues" })`Issues`
                  : gt`Pull requests`
              }
            />
          }
        >
          <WorkspaceEmptyDetail tab={tab} />
        </FloatingScreen>
      </>
    ) : tab === "issues" ? (
      <IssuesScreen
        renderFrame={(filters, list) => (
          <>
            <ListSearchToolbar tab="issues" filters={filters} />
            <ScreenContent>{list}</ScreenContent>
          </>
        )}
      />
    ) : (
      <PullRequestsScreen
        renderFrame={(filters, list) => (
          <>
            <ListSearchToolbar tab="pullRequests" filters={filters} />
            <ScreenContent>{list}</ScreenContent>
          </>
        )}
      />
    );

  return (
    <WorkspaceTabsContext value={paneContext}>
      <View className={layout.usesSplitView ? "flex-1 bg-screen" : "flex-1 bg-header"}>
        {!layout.usesSplitView ? (
          <NativeStackScreenOptions options={{ headerShown: false }} />
        ) : null}
        {enabled.length === 0 ? (
          layout.usesSplitView ? (
            <View className="flex-1 bg-screen" />
          ) : (
            <WorkspaceNoTabs />
          )
        ) : (
          <WorkspaceAppBarScope enabled={!layout.usesSplitView}>
            <WorkspaceTabPanes
              tabs={layout.usesSplitView ? TABS : PHONE_TABS}
              selected={layout.usesSplitView ? tab : "threads"}
              renderTab={(tab) => (
                <WorkspaceTabsContext value={paneContext}>{renderPane(tab)}</WorkspaceTabsContext>
              )}
            />
          </WorkspaceAppBarScope>
        )}
      </View>
    </WorkspaceTabsContext>
  );
}

// Hidden, the page sits in the narrower pane beside the list; laying it out at the width it opens
// at keeps measured bars and breakpoints from catching up a frame after it appears.
function WorkspacePageFrame(props: {
  readonly width: number | null;
  readonly children: ReactNode;
}) {
  if (props.width === null) return props.children;
  return (
    <WorkspaceSettledContentWidthContext value={props.width}>
      <View style={{ flex: 1, width: props.width }}>{props.children}</View>
    </WorkspaceSettledContentWidthContext>
  );
}
