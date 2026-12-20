import { useGT } from "gt-react-native";
import { Box, Icon, RNHostView } from "@expo/ui/jetpack-compose";
import { size } from "@expo/ui/jetpack-compose/modifiers";
import type { MenuAction } from "@react-native-menu/menu";
import {
  createContext,
  use,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Pressable, View } from "react-native";

import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";
import {
  AndroidHeaderIconButton,
  FloatingBarRow,
  FloatingBarTitle,
  FloatingBarTitleText,
  HeaderButtonGroup,
  TOP_APP_BAR_ROW_HEIGHT,
} from "./AndroidScreenHeader.android";
import { AppText } from "./AppText";
import { FloatingBarContext } from "./FloatingBar";
import { LiquidGlassScope, LiquidGlassTarget } from "./LiquidGlass";
import { NativeAppBar } from "./NativeAppBar.android";
import { useControlTheme } from "./useControlTheme";
import { useToolbarLayout } from "./useToolbarLayout";
import { useAndroidControlSizing } from "./useAndroidControlSizing";

const SEARCH_ICON = require("../../../assets/icons/search.xml");
const FILTER_ICON = require("../../../assets/icons/filter.xml");
const FILTER_FILLED_ICON = require("../../../assets/icons/filter-filled.xml");
const COMPOSE_ICON = require("../../../assets/icons/compose.xml");
// Material TopAppBar: 48dp icon buttons, the last one 4dp from the end.
const ACTION_SIZE = 48;
const ACTION_END_INSET = 4;

export interface WorkspaceAppBarProps {
  readonly title: string;
  readonly titleContent?: ReactNode;
  readonly search?: {
    readonly accessibilityLabel: string;
    readonly active: boolean;
    readonly field: ReactNode;
    readonly onOpen: () => void;
    readonly onClose: () => void;
  };
  /** The last action: starts a new thread. */
  readonly compose?: {
    readonly accessibilityLabel: string;
    readonly onPress: () => void;
  };
  /** Stays trailing while searching, so it never moves and still narrows the results. */
  readonly filter?: {
    readonly accessibilityLabel: string;
    readonly customized: boolean;
    readonly actions: MenuAction[];
    readonly onSelect: (id: string) => void;
  };
}

function createWorkspaceSlotStore<T>() {
  let owner: object | null = null;
  let content: T | null = null;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => content,
    set: (nextOwner: object, next: T) => {
      owner = nextOwner;
      content = next;
      emit();
    },
    clear: (previousOwner: object) => {
      if (owner !== previousOwner) return;
      owner = null;
      content = null;
      emit();
    },
  };
}

const WorkspaceAppBarStoreContext = createContext<ReturnType<
  typeof createWorkspaceSlotStore<WorkspaceAppBarProps>
> | null>(null);
const WorkspaceOverlayStoreContext = createContext<ReturnType<
  typeof createWorkspaceSlotStore<ReactNode>
> | null>(null);

/**
 * Hosts one app bar over a set of workspace tab panes, so a tab switch swaps the bar's contents
 * instead of mounting a Compose bar per pane. The shown tab projects its contents into it. The bar
 * floats as liquid glass and the panes run under it, as on iOS.
 */
export function WorkspaceAppBarScope(props: {
  readonly children: ReactNode;
  /** Off, panes draw their own bars; the children keep their place so toggling keeps their state. */
  readonly enabled?: boolean;
}) {
  const [store] = useState(() => createWorkspaceSlotStore<WorkspaceAppBarProps>());
  const [overlayStore] = useState(() => createWorkspaceSlotStore<ReactNode>());
  const enabled = props.enabled ?? true;
  return (
    <WorkspaceAppBarStoreContext value={enabled ? store : null}>
      <WorkspaceOverlayStoreContext value={enabled ? overlayStore : null}>
        <LiquidGlassScope>
          <FloatingBarContext value={enabled}>
            <LiquidGlassTarget style={{ flex: 1 }}>{props.children}</LiquidGlassTarget>
            {enabled ? <WorkspaceOverlayHost /> : null}
            {enabled ? (
              <View pointerEvents="box-none" className="absolute inset-x-0 top-0">
                <WorkspaceAppBarHost />
              </View>
            ) : null}
          </FloatingBarContext>
        </LiquidGlassScope>
      </WorkspaceOverlayStoreContext>
    </WorkspaceAppBarStoreContext>
  );
}

function WorkspaceAppBarHost() {
  const store = use(WorkspaceAppBarStoreContext)!;
  const content = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <WorkspaceAppBarView {...(content ?? { title: "" })} />;
}

function WorkspaceOverlayHost() {
  const store = use(WorkspaceOverlayStoreContext)!;
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** Projects a tab's floating bottom overlay outside the glass target so it samples the pane. */
export function WorkspaceOverlay(props: { readonly children: ReactNode }) {
  const store = use(WorkspaceOverlayStoreContext);
  const [owner] = useState(() => ({}));
  const tabActive = use(NativeWorkspaceTabActivityContext)?.active ?? true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- projects the active tab's bottom overlay outside LiquidGlassTarget after every commit
  useLayoutEffect(() => {
    if (tabActive) store?.set(owner, props.children);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the workspace overlay slot when this tab hides or unmounts
  useLayoutEffect(
    () => (store && tabActive ? () => store.clear(owner) : undefined),
    [store, owner, tabActive],
  );
  return store ? null : props.children;
}

export function useHasWorkspaceAppBar() {
  return use(WorkspaceAppBarStoreContext) !== null;
}

/** Shows a tab's header in the enclosing scope's bar, or inline outside one. */
export function WorkspaceAppBar(props: WorkspaceAppBarProps) {
  const store = use(WorkspaceAppBarStoreContext);
  const [owner] = useState(() => ({}));
  // A retained tab stays mounted while hidden and still re-renders, so only the shown tab writes.
  const tabActive = use(NativeWorkspaceTabActivityContext)?.active ?? true;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- projects this tab's header into the out-of-tree workspace bar after every commit
  useLayoutEffect(() => {
    if (tabActive) store?.set(owner, props);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases the workspace bar when this tab hides or unmounts
  useLayoutEffect(
    () => (store && tabActive ? () => store.clear(owner) : undefined),
    [store, owner, tabActive],
  );
  return store ? null : <WorkspaceAppBarView {...props} />;
}

/**
 * Every tab draws the same bar, so a switch only changes its contents. The actions are Compose nodes
 * and the title host keeps one height: React Native content hosted in Compose lags Compose's layout
 * by a frame whenever its size changes, which showed as the filter jumping between tabs.
 */
function WorkspaceAppBarView(props: WorkspaceAppBarProps) {
  const gt = useGT();
  const { search, filter, compose } = props;
  const searching = search?.active === true;
  const { colors } = useControlTheme();
  const tint = colors["--color-header-foreground"];
  const { height, paddingTop, paddingBottom } = useToolbarLayout();
  const floating = use(FloatingBarContext);
  const { buttonSize } = useAndroidControlSizing();
  const actionsEndInset = ACTION_END_INSET;
  // Material 3 lays the bar's row out at most 64 dp tall from its top, so a taller bar (large
  // font scales) keeps its actions there rather than centered.
  const actionsTop = (Math.min(height, TOP_APP_BAR_ROW_HEIGHT) - ACTION_SIZE) / 2;
  const filterMenu = filter ? (
    <AndroidAnchoredMenu
      actions={filter.actions}
      onPressAction={({ nativeEvent }) => filter.onSelect(nativeEvent.event)}
    >
      {(open) =>
        searching || floating ? (
          <AndroidHeaderIconButton
            accessibilityLabel={filter.accessibilityLabel}
            icon={
              filter.customized
                ? "line.3.horizontal.decrease.circle.fill"
                : "line.3.horizontal.decrease.circle"
            }
            onPress={open}
          />
        ) : (
          // The bar draws the icon; this takes the touch so the menu can anchor to the slot.
          <Pressable
            accessibilityLabel={filter.accessibilityLabel}
            accessibilityRole="button"
            android_ripple={{ borderless: true, radius: 20 }}
            onPress={open}
            style={{ width: ACTION_SIZE, height: ACTION_SIZE }}
          />
        )
      }
    </AndroidAnchoredMenu>
  ) : null;
  if (floating && !searching) {
    // Laid out by React Native alone, as AndroidScreenHeader floats its bar: the title capsule
    // measures its own text, and the glass may swell past where a Compose slot would clip it. The
    // three buttons always hold their places, so a tab switch only changes what they show.
    return (
      <View pointerEvents="box-none" style={{ paddingTop, paddingBottom }}>
        <FloatingBarRow
          height={height}
          title={
            <FloatingBarTitle interactive={props.titleContent !== undefined}>
              {props.titleContent ?? <FloatingBarTitleText title={props.title} />}
            </FloatingBarTitle>
          }
          trailing={
            <HeaderButtonGroup floating edge="end">
              {search ? (
                <AndroidHeaderIconButton
                  accessibilityLabel={search.accessibilityLabel}
                  icon="magnifyingglass"
                  onPress={search.onOpen}
                />
              ) : (
                <View style={{ width: buttonSize, height: buttonSize }} />
              )}
              {compose ? (
                <AndroidHeaderIconButton
                  accessibilityLabel={compose.accessibilityLabel}
                  icon="square.and.pencil"
                  onPress={compose.onPress}
                />
              ) : (
                <View style={{ width: buttonSize, height: buttonSize }} />
              )}
            </HeaderButtonGroup>
          }
        />
      </View>
    );
  }
  return (
    <View
      pointerEvents={floating && searching ? "box-none" : undefined}
      className={floating ? undefined : "bg-header"}
      style={{ paddingTop, paddingBottom }}
    >
      {searching ? (
        <View
          pointerEvents={floating ? "box-none" : undefined}
          className={floating ? "flex-row items-center gap-2" : "flex-row items-center gap-1"}
          style={{
            height,
            paddingStart: ACTION_END_INSET,
            paddingEnd: filterMenu ? ACTION_END_INSET : 16,
          }}
        >
          <HeaderButtonGroup floating={floating} edge="start">
            <AndroidHeaderIconButton
              accessibilityLabel={gt`Close search`}
              icon="arrow.left"
              onPress={search.onClose}
            />
          </HeaderButtonGroup>
          {search.field}
          {filterMenu ? (
            <HeaderButtonGroup floating={floating} edge="end">
              {filterMenu}
            </HeaderButtonGroup>
          ) : null}
        </View>
      ) : (
        <View>
          <NativeAppBar
            title={
              <RNHostView matchContents={{ vertical: true }}>
                <View
                  collapsable={false}
                  className="justify-center"
                  style={{ height: ACTION_SIZE }}
                >
                  {props.titleContent ?? (
                    <AppText textRole="title" numberOfLines={1} className="text-header-foreground">
                      {props.title}
                    </AppText>
                  )}
                </View>
              </RNHostView>
            }
            // Both slots always exist: Expo UI applies a child insert or removal a frame before the
            // other children's new props, so changing the slot count drew the wrong glyph mid-switch.
            nativeActions={
              <>
                {/* Not a Compose button: a disabled one would stay in the accessibility tree unnamed. */}
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon source={SEARCH_ICON} size={24} tint={search ? tint : "transparent"} />
                </Box>
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon
                    source={filter?.customized ? FILTER_FILLED_ICON : FILTER_ICON}
                    size={24}
                    tint={filter ? tint : "transparent"}
                  />
                </Box>
                <Box contentAlignment="center" modifiers={[size(ACTION_SIZE, ACTION_SIZE)]}>
                  <Icon source={COMPOSE_ICON} size={24} tint={compose ? tint : "transparent"} />
                </Box>
              </>
            }
          />
          {search ? (
            <Pressable
              accessibilityLabel={search.accessibilityLabel}
              accessibilityRole="button"
              android_ripple={{ borderless: true, radius: 20 }}
              onPress={search.onOpen}
              className="absolute"
              style={{
                // Fork: search, filter, then New thread, so search sits two slots from the end.
                right: actionsEndInset + 2 * ACTION_SIZE,
                top: actionsTop,
                width: ACTION_SIZE,
                height: ACTION_SIZE,
              }}
            />
          ) : null}
          {compose ? (
            <Pressable
              accessibilityLabel={compose.accessibilityLabel}
              accessibilityRole="button"
              android_ripple={{ borderless: true, radius: 20 }}
              onPress={compose.onPress}
              className="absolute"
              style={{
                right: actionsEndInset,
                top: actionsTop,
                width: ACTION_SIZE,
                height: ACTION_SIZE,
              }}
            />
          ) : null}
          {filter ? (
            <View
              className="absolute"
              style={{
                right: actionsEndInset + ACTION_SIZE,
                top: actionsTop,
              }}
            >
              {filterMenu}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}
