import { AppActivityIndicator } from "./AppActivityIndicator";
import { Column, Text as NativeText, RNHostView } from "@expo/ui/jetpack-compose";
import { useGT } from "gt-react-native";
import { use, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { AppSymbolName } from "./AppSymbol";
import { NativeAppBar } from "./NativeAppBar.android";
import { IconButton } from "./IconButton";
import { AndroidAnchoredMenu } from "./AndroidAnchoredMenu.android";
import { splitAndroidHeaderActions } from "./headerMenu.android";
import { useScaledTextRole } from "../../features/settings/appearance/useScaledTextRole";
import { useToolbarLayout } from "./useToolbarLayout";
import { useControlTheme } from "./useControlTheme";
import { RoutedFormSheetContext } from "./RoutedFormSheetContext";
import { FloatingBarContext } from "./FloatingBar";
import { GlassPress, LiquidGlass } from "./LiquidGlass";
import { useAndroidControlSizing } from "./useAndroidControlSizing";
import { AppText } from "./AppText";

// iOS 27 keeps a bar button's glass 16 pt from the screen edge; the bar insets its rows by 4 dp.
export const FLOATING_EDGE_GAP = 12;
const BAR_ROW_INSET = 4;
// Material 3 lays a bar's row out at most 64 dp tall from its top, so a taller bar (large font
// scales) keeps its buttons there rather than centered.
export const TOP_APP_BAR_ROW_HEIGHT = 64;
// Room either side of the title inside its capsule, and between it and the buttons' glass.
const FLOATING_TITLE_PADDING = 16;
const FLOATING_TITLE_GAP = 8;

/**
 * A row of bar buttons. On a floating bar they share one capsule of liquid glass (a lone button
 * gets a circle), inset from the screen edge as iOS sets them, which swells under a finger.
 */
export function HeaderButtonGroup(props: {
  readonly children: ReactNode;
  readonly floating: boolean;
  readonly edge: "start" | "end";
}) {
  const { buttonSize } = useAndroidControlSizing();
  if (!props.floating) {
    return (
      <View collapsable={false} className="flex-row items-center">
        {props.children}
      </View>
    );
  }
  return (
    <View
      collapsable={false}
      pointerEvents="box-none"
      style={{
        paddingLeft: props.edge === "start" ? FLOATING_EDGE_GAP : 0,
        paddingRight: props.edge === "end" ? FLOATING_EDGE_GAP : 0,
      }}
    >
      <GlassPress
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: buttonSize,
          minWidth: buttonSize,
        }}
      >
        <LiquidGlass pointerEvents="none" style={StyleSheet.absoluteFill} />
        {props.children}
      </GlassPress>
    </View>
  );
}

/**
 * A floating bar has no band behind it, so the page stays sharp around its glass. The title rides
 * its own capsule of glass instead, as iOS sets a name in Messages, and hugs its text; it shrinks
 * and truncates when the row is short. `interactive` swells it under a finger, for a title that
 * opens something.
 */
export function FloatingBarTitle(props: {
  readonly children: ReactNode;
  readonly interactive?: boolean;
}) {
  const { buttonSize } = useAndroidControlSizing();
  return (
    <GlassPress
      enabled={props.interactive === true}
      style={{
        flexShrink: 1,
        flexDirection: "row",
        alignItems: "center",
        height: buttonSize,
        paddingHorizontal: FLOATING_TITLE_PADDING,
        minWidth: 0,
      }}
    >
      <LiquidGlass pointerEvents="none" style={StyleSheet.absoluteFill} />
      <View className="shrink flex-row items-center" style={{ minWidth: 0 }}>
        {props.children}
      </View>
    </GlassPress>
  );
}

/** The bar's own title on a floating bar: one smaller line, no subtitle. */
export function FloatingBarTitleText(props: { readonly title: string }) {
  return (
    <AppText
      textRole="body"
      numberOfLines={1}
      className="shrink font-t3-bold text-header-foreground"
    >
      {props.title}
    </AppText>
  );
}

/**
 * The floating bar, laid out by React Native alone: hosted in the Compose bar's slots, the title
 * took whatever width Compose measured before the text did, which on some phones was nothing, and
 * the slots clip glass that swells past them.
 */
export function FloatingBarRow(props: {
  readonly height: number;
  readonly leading?: ReactNode;
  readonly title?: ReactNode;
  readonly trailing?: ReactNode;
}) {
  return (
    <View pointerEvents="box-none" style={{ height: props.height }}>
      <View
        pointerEvents="box-none"
        className="flex-row items-center"
        style={{
          height: Math.min(props.height, TOP_APP_BAR_ROW_HEIGHT),
          paddingHorizontal: BAR_ROW_INSET,
        }}
      >
        {props.leading ?? null}
        <View
          pointerEvents="box-none"
          className="flex-1 flex-row items-center"
          style={{
            minWidth: 0,
            paddingLeft: props.leading ? FLOATING_TITLE_GAP : FLOATING_EDGE_GAP,
            paddingRight: props.trailing ? FLOATING_TITLE_GAP : FLOATING_EDGE_GAP,
          }}
        >
          {props.title ?? null}
        </View>
        {props.trailing ?? null}
      </View>
    </View>
  );
}

export interface AndroidHeaderAction {
  readonly accessibilityLabel: string;
  readonly icon: AppSymbolName;
  readonly onPress: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly selected?: boolean;
  readonly subtitle?: string;
  readonly destructive?: boolean;
  readonly iconScale?: number;
  readonly overflowOnly?: boolean;
}

export function AndroidHeaderIconButton(props: {
  readonly accessibilityLabel: string;
  readonly icon: AppSymbolName;
  readonly onPress?: () => void;
  readonly disabled?: boolean;
  readonly selected?: boolean;
  readonly iconScale?: number;
}) {
  return <IconButton {...props} tintColorClassName="accent-header-foreground" />;
}

export function AndroidScreenHeader(props: {
  readonly title: string;
  readonly titleContent?: ReactNode;
  readonly subtitle?: string | null;
  /** A floating bar shows no title, only its buttons' glass (the thread screen). */
  readonly hideFloatingTitle?: boolean;
  readonly subtitleAccent?: boolean;
  readonly actions?: ReadonlyArray<AndroidHeaderAction>;
  readonly leading?: ReactNode;
  readonly trailing?: ReactNode;
  readonly onBack?: () => void;
  readonly embedded?: boolean;
  readonly hideBottomBorder?: boolean;
}) {
  const gt = useGT();
  const { colors } = useControlTheme();
  const titleTypography = useScaledTextRole("title");
  const subtitleTypography = useScaledTextRole("label");
  const inFormSheet = use(RoutedFormSheetContext);
  const floating = use(FloatingBarContext) && !props.embedded && !inFormSheet;
  const { height, paddingTop, paddingBottom } = useToolbarLayout(props.embedded || inFormSheet);
  const [headerWidth, setHeaderWidth] = useState(0);
  const { visibleActions, overflowActions } = splitAndroidHeaderActions(
    props.actions ?? [],
    headerWidth >= 600,
  );

  const navigation =
    props.onBack || props.leading ? (
      <HeaderButtonGroup floating={floating} edge="start">
        {props.onBack ? (
          <IconButton
            accessibilityLabel={gt`Navigate up`}
            icon="arrow.left"
            tintColorClassName="accent-header-foreground"
            onPress={props.onBack}
          />
        ) : null}

        {props.leading}
      </HeaderButtonGroup>
    ) : undefined;
  const actions =
    visibleActions.length > 0 || overflowActions.length > 0 || props.trailing ? (
      <HeaderButtonGroup floating={floating} edge="end">
        {visibleActions.map((action) =>
          action.loading ? (
            <View
              key={action.accessibilityLabel}
              accessibilityLabel={action.accessibilityLabel}
              className="size-12 items-center justify-center"
            >
              <AppActivityIndicator colorClassName="accent-header-foreground" />
            </View>
          ) : (
            <AndroidHeaderIconButton
              key={action.accessibilityLabel}
              accessibilityLabel={action.accessibilityLabel}
              disabled={action.disabled}
              selected={action.selected}
              icon={action.icon}
              iconScale={action.iconScale}
              onPress={action.onPress}
            />
          ),
        )}
        {overflowActions.length > 0 ? (
          <AndroidAnchoredMenu
            actions={overflowActions.map((action, index) => ({
              id: String(index),
              title: action.accessibilityLabel,
              subtitle: action.subtitle,
              state: action.selected ? "on" : undefined,
              attributes: {
                disabled: Boolean(action.disabled),
                destructive: action.destructive,
              },
            }))}
            onPressAction={({ nativeEvent }) =>
              overflowActions[Number(nativeEvent.event)]?.onPress()
            }
          >
            {(open) => (
              <IconButton
                accessibilityLabel={gt`More actions`}
                icon="ellipsis"
                tintColorClassName="accent-header-foreground"
                onPress={open}
              />
            )}
          </AndroidAnchoredMenu>
        ) : null}
        {props.trailing}
      </HeaderButtonGroup>
    ) : undefined;

  if (floating) {
    // Only the glass takes touches: the page stays reachable around it.
    return (
      <View
        pointerEvents="box-none"
        onLayout={(event) => setHeaderWidth(event.nativeEvent.layout.width)}
        style={{ paddingTop, paddingBottom }}
      >
        <FloatingBarRow
          height={height}
          leading={navigation}
          title={
            // A page that names itself in its content passes an empty title: no empty capsule then.
            props.hideFloatingTitle || (!props.titleContent && !props.title) ? null : (
              <FloatingBarTitle interactive={props.titleContent !== undefined}>
                {props.titleContent ?? <FloatingBarTitleText title={props.title} />}
              </FloatingBarTitle>
            )
          }
          trailing={actions}
        />
      </View>
    );
  }

  return (
    <View
      onLayout={(event) => setHeaderWidth(event.nativeEvent.layout.width)}
      className="border-b border-header-border bg-header"
      style={{
        paddingTop,
        paddingBottom,
        borderBottomWidth: props.hideBottomBorder ? 0 : undefined,
      }}
    >
      {inFormSheet ? (
        <View
          pointerEvents="none"
          className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
        />
      ) : null}
      <NativeAppBar
        navigationIcon={navigation}
        title={
          props.titleContent ? (
            <RNHostView matchContents={{ vertical: true }}>
              <View collapsable={false}>{props.titleContent}</View>
            </RNHostView>
          ) : !props.subtitle ? (
            <NativeText
              color={colors["--color-header-foreground"]}
              maxLines={1}
              overflow="ellipsis"
              style={titleTypography}
            >
              {props.title}
            </NativeText>
          ) : (
            <Column>
              <NativeText
                color={colors["--color-header-foreground"]}
                maxLines={1}
                overflow="ellipsis"
                style={titleTypography}
              >
                {props.title}
              </NativeText>
              {props.subtitle ? (
                <NativeText
                  color={
                    props.subtitleAccent
                      ? colors["--color-primary-text"]
                      : colors["--color-foreground-muted"]
                  }
                  maxLines={1}
                  overflow="ellipsis"
                  style={subtitleTypography}
                >
                  {props.subtitle}
                </NativeText>
              ) : null}
            </Column>
          )
        }
        actions={actions}
      />
    </View>
  );
}
