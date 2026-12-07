import { requireNativeView } from "expo";
import { createContext, use, useState, type ReactNode } from "react";
import {
  findNodeHandle,
  processColor,
  View,
  type ViewInstance,
  type ViewProps,
} from "react-native";

import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import type { LiquidGlassProps } from "./LiquidGlass.types";

interface NativeGlassProps extends ViewProps {
  readonly targetTag: number | null;
  readonly cornerRadius: number;
  readonly blurRadius: number;
  readonly lensHeight: number;
  readonly lensAmount: number;
  readonly dispersion: boolean;
  readonly saturation: number;
  readonly surfaceColor: number | null;
  readonly fallbackColor: number | null;
  readonly highlight: number;
  readonly shadowOpacity: number;
}

const NativeGlassTarget = requireNativeView<
  ViewProps & { ref?: (view: ViewInstance | null) => (() => void) | undefined }
>("T3GlassTarget");
const NativeGlass = requireNativeView<NativeGlassProps>("T3Glass");

interface GlassScope {
  readonly tag: number | null;
  readonly setTag: (tag: number | null) => void;
}

const GlassScopeContext = createContext<GlassScope | null>(null);
// Kept inside the target too: an overlay drawn outside every target (a menu in the window's overlay
// host) can still sample the screen it was opened from.
const OverlayGlassScopeContext = createContext<GlassScope | null>(null);

/** Glass inside this scope samples the scope's target, which must not contain it. */
export function LiquidGlassScope(props: { readonly children: ReactNode }) {
  const [tag, setTag] = useState<number | null>(null);
  const scope = { tag, setTag };
  return (
    <GlassScopeContext value={scope}>
      <OverlayGlassScopeContext value={scope}>{props.children}</OverlayGlassScopeContext>
    </GlassScopeContext>
  );
}

/** The scope an overlay opened here may sample, for {@link OverlayGlassScope}. */
export function useOverlayGlassScope(): object | null {
  return use(OverlayGlassScopeContext);
}

/** Lets glass in an overlay rendered elsewhere sample the screen it was opened from. */
export function OverlayGlassScope(props: {
  readonly value: object | null;
  readonly children: ReactNode;
}) {
  return (
    <GlassScopeContext value={props.value as GlassScope | null}>{props.children}</GlassScopeContext>
  );
}

/** The content glass in the enclosing scope shows through. Glass inside it gets no backdrop. */
export function LiquidGlassTarget(props: ViewProps & { readonly children: ReactNode }) {
  const setTag = use(GlassScopeContext)?.setTag;
  const { children, ...rest } = props;
  if (!setTag) return <View {...rest}>{children}</View>;
  return (
    <NativeGlassTarget
      {...rest}
      collapsable={false}
      ref={(view) => {
        if (!view) return;
        setTag(findNodeHandle(view) ?? null);
        return () => setTag(null);
      }}
    >
      <GlassScopeContext value={null}>{children}</GlassScopeContext>
    </NativeGlassTarget>
  );
}

function colorNumber(value: string | undefined) {
  if (value === undefined) return null;
  const color = processColor(value);
  return typeof color === "number" ? color : null;
}

export function LiquidGlass({
  cornerRadius = -1,
  blurRadius = 10,
  lensHeight = 16,
  lensAmount = 26,
  dispersion = true,
  saturation,
  surfaceColor,
  fallbackColor,
  highlight = 0.5,
  shadowOpacity = 0,
  ...props
}: LiquidGlassProps) {
  const scope = use(GlassScopeContext);
  const { themeVariables, themeAppearance } = useAppearancePreferences();
  // iOS 27's bar glass, as FlClash measured it: a white wash at about half opacity and saturation
  // near 2 in light; a denser wash and less saturation in dark.
  const dark = themeAppearance === "dark";
  return (
    <NativeGlass
      {...props}
      collapsable={false}
      targetTag={scope?.tag ?? null}
      cornerRadius={cornerRadius}
      blurRadius={blurRadius}
      lensHeight={lensHeight}
      lensAmount={lensAmount}
      dispersion={dispersion}
      saturation={saturation ?? (dark ? 1.6 : 1.9)}
      surfaceColor={colorNumber(
        surfaceColor ?? themeColorWithAlpha(themeVariables["--color-screen"], dark ? 0.6 : 0.5),
      )}
      fallbackColor={colorNumber(fallbackColor ?? themeVariables["--color-glass-fallback"])}
      highlight={highlight}
      shadowOpacity={shadowOpacity}
    />
  );
}

export function useHasLiquidGlass() {
  return use(GlassScopeContext)?.tag != null;
}
