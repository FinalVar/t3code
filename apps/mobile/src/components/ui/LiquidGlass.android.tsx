import { useAtomValue } from "@effect/atom-react";
import { Hct } from "@material/material-color-utilities";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { requireNativeView } from "expo";
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  findNodeHandle,
  processColor,
  View,
  type ViewInstance,
  type ViewProps,
} from "react-native";

import { useAppearancePreferences } from "../../features/settings/appearance/AppearancePreferencesProvider";
import type { AndroidGlassEffect } from "../../persistence/mobile-preferences";
import { mobilePreferencesAtom } from "../../state/preferences";
import type { GlassPressProps, LiquidGlassProps, LiquidGlassVariant } from "./LiquidGlass.types";

interface NativeGlassProps extends ViewProps {
  readonly targetTag: number | null;
  readonly cornerRadius: number;
  readonly tint: number | null;
  readonly contrast: number;
  readonly blur: number;
  readonly haze: number;
  readonly hazeBlur: number;
  readonly refraction: number;
  readonly bevel: number;
  readonly saturation: number;
  readonly brightness: number;
  readonly rim: number;
  readonly rimWidth: number;
  readonly rimTail: number;
  readonly rimFocus: number;
  readonly rimAdded: number;
  readonly hairline: number;
  readonly hairlineSide: number;
  readonly dispersion: number;
  readonly fallbackColor: number | null;
  readonly shadowOpacity: number;
}

const NativeGlassTarget = requireNativeView<
  ViewProps & { ref?: (view: ViewInstance | null) => (() => void) | undefined }
>("T3GlassTarget");
const NativeGlass = requireNativeView<NativeGlassProps>("T3Glass");
const NativeGlassPress = requireNativeView<ViewProps & { readonly enabled: boolean }>(
  "T3GlassPress",
);

interface GlassScope {
  readonly tag: number | null;
  readonly setTag: (tag: number | null) => void;
}

const GlassScopeContext = createContext<GlassScope | null>(null);
// Kept inside the target too: an overlay drawn outside every target (a menu in the window's overlay
// host) can still sample the screen it was opened from.
const OverlayGlassScopeContext = createContext<GlassScope | null>(null);

const activeTargetTags: number[] = [];
const activeTargetListeners = new Set<() => void>();
const noopSetTag = () => {};

function emitActiveTarget() {
  for (const listener of activeTargetListeners) listener();
}

function pushActiveTarget(tag: number) {
  const existing = activeTargetTags.indexOf(tag);
  if (existing !== -1) activeTargetTags.splice(existing, 1);
  activeTargetTags.push(tag);
  emitActiveTarget();
}

function removeActiveTarget(tag: number) {
  const index = activeTargetTags.lastIndexOf(tag);
  if (index === -1) return;
  activeTargetTags.splice(index, 1);
  emitActiveTarget();
}

function subscribeActiveTarget(listener: () => void) {
  activeTargetListeners.add(listener);
  return () => {
    activeTargetListeners.delete(listener);
  };
}

function getActiveTargetTag(): number | null {
  return activeTargetTags.at(-1) ?? null;
}

/** Glass inside this scope samples the scope's target, which must not contain it. */
export function LiquidGlassScope(props: { readonly children: ReactNode }) {
  const [tag, setTag] = useState<number | null>(null);
  const scope = useMemo(() => ({ tag, setTag }), [tag]);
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
  const fallback = use(GlassScopeContext);
  return (
    <GlassScopeContext value={(props.value as GlassScope | null) ?? fallback}>
      {props.children}
    </GlassScopeContext>
  );
}

/** Lets a window-level overlay outside every screen scope sample the topmost mounted target. */
export function ActiveGlassScope(props: { readonly children: ReactNode }) {
  const existing = use(GlassScopeContext);
  const tag = useSyncExternalStore(subscribeActiveTarget, getActiveTargetTag, getActiveTargetTag);
  const scope = useMemo(() => existing ?? { tag, setTag: noopSetTag }, [existing, tag]);
  return (
    <GlassScopeContext value={scope}>
      <OverlayGlassScopeContext value={scope}>{props.children}</OverlayGlassScopeContext>
    </GlassScopeContext>
  );
}

/** Settings → Appearance: full glass, a plain frost, or solid bars that sample nothing. */
function useGlassEffect(): AndroidGlassEffect {
  const preferences = useAtomValue(mobilePreferencesAtom);
  return AsyncResult.isSuccess(preferences)
    ? (preferences.value.androidGlassEffect ?? "full")
    : "full";
}

/** The content glass in the enclosing scope shows through. Glass inside it gets no backdrop. */
export function LiquidGlassTarget(props: ViewProps & { readonly children: ReactNode }) {
  const glassOff = useGlassEffect() === "off";
  const setTag = use(GlassScopeContext)?.setTag;
  const { children, ...rest } = props;
  const targetRef = useCallback(
    (view: ViewInstance | null) => {
      if (!view || !setTag) return;
      const handle = findNodeHandle(view) ?? null;
      setTag(handle);
      if (handle !== null) pushActiveTarget(handle);
      return () => {
        setTag(null);
        if (handle !== null) removeActiveTarget(handle);
      };
    },
    [setTag],
  );
  // With glass off nothing samples the content, so it is not recorded for them either.
  if (!setTag || glassOff) return <View {...rest}>{children}</View>;
  return (
    <NativeGlassTarget {...rest} collapsable={false} ref={targetRef}>
      <GlassScopeContext value={null}>{children}</GlassScopeContext>
    </NativeGlassTarget>
  );
}

function colorNumber(value: string | undefined) {
  if (value === undefined) return null;
  const color = processColor(value);
  return typeof color === "number" ? color : null;
}

function withAlpha(argb: number, alpha: number) {
  return (Math.round(alpha * 255) << 24) | (argb & 0xffffff) | 0;
}

// FlClash's dark glass: the card color seven tones lighter, as iOS lifts a dark page into a grey
// haze (prism_ui `_darkGlassTint`).
const darkTints = new Map<string, number>();
function darkGlassTint(card: string) {
  const cached = darkTints.get(card);
  if (cached !== undefined) return cached;
  const argb = colorNumber(card) ?? 0xff202124;
  const hct = Hct.fromInt((argb | 0xff000000) >>> 0);
  const tint = Hct.from(hct.hue, hct.chroma, Math.min(100, hct.tone + 7)).toInt() & 0xffffff;
  if (darkTints.size > 8) darkTints.clear();
  darkTints.set(card, tint);
  return tint;
}

type GlassLook = Omit<
  NativeGlassProps,
  keyof ViewProps | "targetTag" | "cornerRadius" | "fallbackColor" | "shadowOpacity"
>;

const CONTROL_RIM = { rim: 0.28, rimWidth: 1.2, rimTail: 0.17, rimFocus: 1, rimAdded: 0.38 };
const FLAT = {
  contrast: 0,
  blur: 2.5,
  haze: 0,
  hazeBlur: 0,
  refraction: 60,
  bevel: 20,
  saturation: 1.5,
  brightness: 1,
  rim: 0.6,
  rimWidth: 1.3,
  rimTail: 0,
  rimFocus: 0,
  rimAdded: 0,
  hairline: 0,
  hairlineSide: 0,
  dispersion: 0,
};

/** Reduced glass: the frost and tint stay, the lens (bent edges, rim light, colour split) goes. */
function calmLook(look: GlassLook): GlassLook {
  return { ...look, refraction: 0, bevel: 0, dispersion: 0, rim: 0, rimAdded: 0, rimTail: 0 };
}

/** prism_ui's `LiquidGlassStyle.regular`, `.pill` and `.menu`, fitted to iOS 27. */
function glassLook(variant: LiquidGlassVariant, dark: boolean, card: string): GlassLook {
  const darkTint = dark ? darkGlassTint(card) : 0;
  switch (variant) {
    case "pill":
      return dark
        ? {
            ...FLAT,
            tint: withAlpha(darkTint, 0.48),
            contrast: -0.4,
            blur: 0,
            haze: 0.72,
            hazeBlur: 15.6,
            saturation: 1.925,
            rim: 0.35,
          }
        : {
            ...FLAT,
            tint: withAlpha(0xf4f4f4, 0.576),
            contrast: 0.4,
            blur: 0,
            haze: 0.72,
            hazeBlur: 15.6,
            saturation: 2.1,
            hairline: 0.35,
            hairlineSide: 0.35,
          };
    case "menu":
      return dark
        ? {
            ...FLAT,
            ...CONTROL_RIM,
            tint: withAlpha(darkTint, 0.63),
            contrast: -0.53,
            blur: 12,
            saturation: 1.75,
            brightness: 1.8,
            hairlineSide: 0.75,
          }
        : {
            ...FLAT,
            ...CONTROL_RIM,
            tint: withAlpha(0xfdfdfd, 0.55),
            blur: 12,
            saturation: 2,
            brightness: 1.1,
            hairline: 0.25,
            hairlineSide: 0.75,
          };
    case "regular":
      return dark
        ? {
            ...FLAT,
            ...CONTROL_RIM,
            tint: withAlpha(darkTint, 0.62),
            contrast: -0.4,
            saturation: 2.84,
            hairlineSide: 0.75,
          }
        : {
            ...FLAT,
            ...CONTROL_RIM,
            tint: withAlpha(0xfdfdfd, 0.541),
            contrast: 0.4,
            saturation: 2.08,
            hairline: 0.25,
            hairlineSide: 0.75,
          };
  }
}

export function LiquidGlass({
  cornerRadius = -1,
  variant = "regular",
  fallbackColor,
  shadowOpacity = 0,
  ...props
}: LiquidGlassProps) {
  const scope = use(GlassScopeContext);
  const { themeVariables, themeAppearance } = useAppearancePreferences();
  const isDark = themeAppearance === "dark";
  const cardColor = themeVariables["--color-card"];
  const effect = useGlassEffect();
  const look = useMemo(() => {
    const full = glassLook(variant, isDark, cardColor);
    return effect === "reduced" ? calmLook(full) : full;
  }, [variant, isDark, cardColor, effect]);
  return (
    <NativeGlass
      {...props}
      {...look}
      collapsable={false}
      targetTag={effect === "off" ? null : (scope?.tag ?? null)}
      cornerRadius={cornerRadius}
      fallbackColor={colorNumber(fallbackColor ?? themeVariables["--color-glass-fallback"])}
      shadowOpacity={shadowOpacity}
    />
  );
}

/**
 * Swells and stretches what it wraps under a finger and lights the glass inside it from there, as
 * FlClash's ElasticPress does. It only watches touches, so buttons inside still get them.
 */
export function GlassPress({ enabled = true, ...props }: GlassPressProps) {
  const effect = useGlassEffect();
  return <NativeGlassPress {...props} collapsable={false} enabled={enabled && effect === "full"} />;
}

export function useHasLiquidGlass() {
  return use(GlassScopeContext)?.tag != null;
}
