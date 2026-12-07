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
import { LiquidGlass } from "./LiquidGlass";
import { useAndroidControlSizing } from "./useAndroidControlSizing";
import { AppText } from "./AppText";

// iOS 27 keeps a bar button's glass 16 pt from the screen edge; the Compose bar already insets
// its slots by 4 dp.
export const FLOATING_EDGE_GAP = 12;
// Room either side of the title inside its capsule.
const FLOATING_TITLE_PADDING = 16;

/**
 * A row of bar buttons. On a floating bar they share one capsule of liquid glass (a lone button
 * gets a circle), inset from the screen edge as iOS sets them.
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
  // Padding, not margin: the Compose slot sizes itself to the view's frame, which leaves margins
  // out, so a margin would push the glass under the title.
  return (
    <View
      collapsable={false}
      style={{
        paddingLeft: props.edge === "start" ? FLOATING_EDGE_GAP : 0,
        paddingRight: props.edge === "end" ? FLOATING_EDGE_GAP : 0,
      }}
    >
      <View
        collapsable={false}
        className="flex-row items-center"
        style={{ height: buttonSize, minWidth: buttonSize }}
      >
        {/* No shadow: the Compose slot clips it to a visible box. */}
        <LiquidGlass pointerEvents="none" style={StyleSheet.absoluteFill} />
        {props.children}
      </View>
    </View>
  );
}

/**
 * A floating bar has no band behind it, so the page stays sharp around its glass. The title rides
 * its own capsule of glass instead, as iOS sets a name in Messages, and hugs its text.
 */
export function FloatingBarTitle(props: { readonly children: ReactNode }) {
  const { buttonSize } = useAndroidControlSizing();
  return (
    <View collapsable={false} className="flex-row">
      <View
        collapsable={false}
        className="shrink justify-center"
        style={{ height: buttonSize, paddingHorizontal: FLOATING_TITLE_PADDING }}
      >
        <LiquidGlass pointerEvents="none" style={StyleSheet.absoluteFill} />
        {props.children}
      </View>
    </View>
  );
}

/** The bar's own title on a floating bar: one smaller line, no subtitle. */
export function FloatingBarTitleText(props: { readonly title: string }) {
  return (
    <AppText textRole="body" numberOfLines={1} className="font-t3-bold text-header-foreground">
      {props.title}
    </AppText>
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
  const { paddingTop, paddingBottom } = useToolbarLayout(props.embedded || inFormSheet);
  const [headerWidth, setHeaderWidth] = useState(0);
  const { visibleActions, overflowActions } = splitAndroidHeaderActions(
    props.actions ?? [],
    headerWidth >= 600,
  );

  return (
    <View
      onLayout={(event) => setHeaderWidth(event.nativeEvent.layout.width)}
      className={floating ? undefined : "border-b border-header-border bg-header"}
      style={{
        paddingTop,
        paddingBottom,
        borderBottomWidth: floating || props.hideBottomBorder ? 0 : undefined,
      }}
    >
      {inFormSheet ? (
        <View
          pointerEvents="none"
          className="absolute top-1 h-1 w-8 self-center rounded-full bg-header-foreground/40"
        />
      ) : null}
      <NativeAppBar
        transparent={floating}
        navigationIcon={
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
          ) : undefined
        }
        title={
          floating ? (
            <RNHostView matchContents={{ vertical: true }}>
              <View collapsable={false}>
                <FloatingBarTitle>
                  {props.titleContent ?? <FloatingBarTitleText title={props.title} />}
                </FloatingBarTitle>
              </View>
            </RNHostView>
          ) : props.titleContent ? (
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
                  color={colors["--color-foreground-muted"]}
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
        actions={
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
          ) : undefined
        }
      />
    </View>
  );
}
