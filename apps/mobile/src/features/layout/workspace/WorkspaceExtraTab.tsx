import { useMessages } from "gt-react-native";
import type { ReactNode } from "react";
import { Platform } from "react-native";

import { AppBar } from "../../../components/ui/AppBar";
import { FloatingScreen } from "../../../components/ui/FloatingScreen";
import { NAVIGATION_TAB_LABELS, type NavigationTab } from "./navigation-tab-order";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { UsageRouteScreen } from "../../usage/UsageRouteScreen";
import { WorkflowsScreen } from "../../workflows/WorkflowsScreen";

export function WorkspaceExtraTab(props: {
  readonly tab: Extract<NavigationTab, "usage" | "workflows">;
  readonly headerTrailing?: ReactNode;
}) {
  const m = useMessages();
  return (
    <>
      <NativeStackScreenOptions options={{ headerSearchBarOptions: undefined }} />
      {props.tab === "workflows" ? (
        Platform.OS === "android" ? (
          <FloatingScreen
            surface="screen"
            header={
              <AppBar
                embedded
                hideBottomBorder
                title={
                  typeof NAVIGATION_TAB_LABELS.workflows === "string"
                    ? NAVIGATION_TAB_LABELS.workflows
                    : m(NAVIGATION_TAB_LABELS.workflows)
                }
              />
            }
          >
            <WorkflowsScreen />
          </FloatingScreen>
        ) : (
          <WorkflowsScreen />
        )
      ) : (
        <UsageRouteScreen workspace headerTrailing={props.headerTrailing} />
      )}
    </>
  );
}
