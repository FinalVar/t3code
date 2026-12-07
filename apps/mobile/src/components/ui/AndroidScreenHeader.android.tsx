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
import { FloatingBarCanvasContext, FloatingBarContext } from "./FloatingBar";
import { LiquidGlass } from "./LiquidGlass";
import { useAndroidControlSizing } from "./useAndroidControlSizing";
import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";
import { themeColorWithAlpha } from "../../lib/mobileTheme";

// iOS 27 keeps a bar button's glass 16 pt from the screen edge; the Compose bar already insets
// its slots by 4 dp.
export const FLOATING_EDGE_GAP = 12;
// How far past the frosted band its fade reaches, so content softens before the band's edge.
const FLOATING_FADE_OVERHANG = 24;
// iOS 27's scroll edge: the page color over blurred content, about 85% to 15%.
const FLOATING_BAND_ALPHA = 0.8;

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
 * iOS's scroll edge behind a floating bar: frosted glass without lens or rim under the status bar
 * and the title, then a short fade so the band has no hard edge.
 */
export function FloatingBarBackdrop(props: { readonly canvas: string }) {
  const tint = themeColorWithAlpha(props.canvas, FLOATING_BAND_ALPHA);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LiquidGlass
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        cornerRadius={0}
        blurRadius={14}
        lensHeight={0}
        dispersion={false}
        saturation={1.2}
        surfaceColor={tint}
        fallbackColor={props.canvas}
        highlight={0}
      />
      <View
        style={{
          position: "absolute",
          top: "100%",
          left: 0,
          right: 0,
          height: FLOATING_FADE_OVERHANG,
          experimental_backgroundImage: `linear-gradient(to bottom, ${tint} 0%, ${themeColorWithAlpha(props.canvas, 0)} 100%)`,
        }}
      />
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
  const canvas = use(FloatingBarCanvasContext);
  const { themeVariables } = useAppearancePreferences();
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
      {floating ? <FloatingBarBackdrop canvas={themeVariables[canvas] ?? "#ffffff"} /> : null}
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
