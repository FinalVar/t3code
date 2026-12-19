import { providerClients } from "@t3tools/client-runtime/provider-clients";
import type { EnvironmentId } from "@t3tools/contracts";
import { formatTokens } from "@t3tools/shared/usageFormat";
import { T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { isAppSymbolName } from "../../components/ui/AppSymbol.android";
import type { AppBarMenuItem } from "../../components/ui/AppBar.types";
import { Sheet } from "../../components/ui/Sheet";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { AccountLimits, ResetCredits } from "../usage/UsageLimitsSection";
import type { ThreadUsage } from "./thread-usage";

function ringStrokeColor(percent: number | null, fallback: string): string {
  if (percent === null) return fallback;
  if (percent >= 90) return "#ef4444";
  if (percent >= 75) return "#f59e0b";
  return fallback;
}

type ThreadActivityItem = Extract<AppBarMenuItem, { readonly onPress: () => void }>;

// Fork: Android's thread bar has no More actions menu, so its items (agents, side chats,
// background work) open from the top of the Usage sheet instead.
function ThreadActivityRows(props: {
  readonly items: ReadonlyArray<ThreadActivityItem>;
  readonly onClose: () => void;
}) {
  return (
    <View className="overflow-hidden rounded-2xl border-continuous bg-card">
      {props.items.map((item, index) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={item.title}
          accessibilityState={{ selected: item.selected === true }}
          className={
            index === 0
              ? "min-h-12 flex-row items-center gap-3 px-4 active:opacity-70"
              : "min-h-12 flex-row items-center gap-3 border-t border-border-subtle px-4 active:opacity-70"
          }
          onPress={() => {
            props.onClose();
            item.onPress();
          }}
        >
          {item.icon && isAppSymbolName(item.icon) ? (
            <SymbolView name={item.icon} size={16} tintColorClassName="accent-foreground-muted" />
          ) : null}
          <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
            {item.title}
          </Text>
          {item.selected ? (
            <SymbolView name="checkmark" size={14} tintColorClassName="accent-foreground" />
          ) : (
            <SymbolView
              name="chevron.right"
              size={12}
              tintColorClassName="accent-foreground-muted"
            />
          )}
        </Pressable>
      ))}
    </View>
  );
}

function threadActivityItems(
  items: ReadonlyArray<AppBarMenuItem> | undefined,
): ReadonlyArray<ThreadActivityItem> {
  return (items ?? []).filter((item): item is ThreadActivityItem => "onPress" in item);
}

function ThreadUsageSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly usage: ThreadUsage | null;
  readonly activityItems?: ReadonlyArray<ThreadActivityItem>;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const contextPercent = props.usage?.contextPercent ?? null;
  const usedTokens = props.usage?.usedTokens ?? null;
  const maxTokens = props.usage?.maxTokens ?? null;
  const limits = props.usage?.limits ?? null;
  const clamped = contextPercent === null ? 0 : Math.min(100, Math.max(0, contextPercent));
  const rounded = contextPercent === null ? null : Math.round(clamped);
  const limitsNow = limits ? Date.parse(limits.createdAt) : 0;

  return (
    <Sheet title={gt`Usage`} onClose={props.onClose}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-6 pt-2"
      >
        {props.activityItems?.length ? (
          <ThreadActivityRows items={props.activityItems} onClose={props.onClose} />
        ) : null}
        {rounded !== null ? (
          <View className="gap-2.5 rounded-2xl border-continuous bg-card p-4">
            <View className="flex-row items-baseline justify-between gap-3">
              <Text className="text-base font-t3-medium text-foreground">
                <T>Context</T>
              </Text>
              <Text className="text-base font-t3-medium tabular-nums text-foreground">
                {rounded}%
              </Text>
            </View>
            <View className="h-1.5 flex-row overflow-hidden rounded-full bg-subtle">
              <View
                className={
                  rounded >= 90
                    ? "h-full rounded-full bg-red-500"
                    : rounded >= 75
                      ? "h-full rounded-full bg-amber-500"
                      : "h-full rounded-full bg-foreground"
                }
                style={{ flex: clamped }}
              />
              <View style={{ flex: Math.max(0, 100 - clamped) }} />
            </View>
            {usedTokens !== null && maxTokens !== null ? (
              <Text className="text-xs tabular-nums text-foreground-muted">
                {formatTokens(usedTokens)} / {formatTokens(maxTokens)}
              </Text>
            ) : null}
          </View>
        ) : null}

        {limits && (limits.accounts.length > 0 || limits.notices.length > 0) ? (
          <View className="overflow-hidden rounded-2xl border-continuous bg-card">
            {limits.accounts.map((account, index) => {
              const resetCreditInput =
                account.resetCreditInput ??
                (account.instanceId ? { instanceId: account.instanceId } : undefined);
              const driverLabel = providerClients.get(account.driver)?.label ?? account.driver;
              return (
                <AccountLimits
                  key={account.id}
                  dense
                  first={index === 0}
                  driver={account.driver}
                  accentColor={account.accentColor}
                  label={driverLabel}
                  instanceLabel={
                    account.instanceId
                      ? account.displayName?.trim() ||
                        (String(account.instanceId) !== String(account.driver)
                          ? account.instanceId
                          : driverLabel)
                      : account.label
                  }
                  detail={account.plan}
                  limits={account.limits}
                  now={limitsNow}
                  footer={
                    resetCreditInput && account.limits.resetCredits ? (
                      <ResetCredits
                        dense
                        environmentId={props.environmentId}
                        input={resetCreditInput}
                        credits={account.limits.resetCredits}
                        now={limitsNow}
                      />
                    ) : undefined
                  }
                />
              );
            })}
            {limits.notices.map((notice) => (
              <Text
                key={notice}
                className={
                  limits.accounts.length === 0
                    ? "px-4 py-3 text-xs text-foreground-muted"
                    : "border-t border-border-subtle px-4 py-3 text-xs text-foreground-muted"
                }
              >
                {notice}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

/** Floating thread bar title capsule that opens the same context & provider quota sheet on tap. */
export function ThreadUsageTitleButton(props: {
  readonly environmentId: EnvironmentId;
  readonly title: string;
  readonly usage: ThreadUsage | null;
  readonly activityItems?: ReadonlyArray<AppBarMenuItem>;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { buttonSize } = useAndroidControlSizing();
  const activityItems = threadActivityItems(props.activityItems);
  const canOpen = props.usage !== null || activityItems.length > 0;

  return (
    <>
      <Pressable
        accessibilityLabel={canOpen ? gt`${{ title: props.title }}, Usage` : props.title}
        accessibilityRole="button"
        disabled={!canOpen}
        hitSlop={{ left: 16, right: 16 }}
        onPress={() => setOpen(true)}
        className="shrink flex-row items-center justify-center active:opacity-70"
        style={{ height: buttonSize, minWidth: 0 }}
      >
        <Text
          textRole="body"
          numberOfLines={1}
          className="shrink font-t3-bold text-header-foreground"
        >
          {props.title}
        </Text>
      </Pressable>

      {open && canOpen ? (
        <ThreadUsageSheet
          environmentId={props.environmentId}
          usage={props.usage}
          activityItems={activityItems}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** Top-bar circular context ring button; tapping opens context & provider quota details. */
export function ThreadUsageButton(props: {
  readonly environmentId: EnvironmentId;
  readonly usage: ThreadUsage;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const { colors } = useControlTheme();
  const { buttonSize, scale } = useAndroidControlSizing();

  const { contextPercent } = props.usage;
  const clamped = contextPercent === null ? 0 : Math.min(100, Math.max(0, contextPercent));
  const rounded = contextPercent === null ? null : Math.round(clamped);
  const ringSize = Math.round(20 * scale);
  const strokeWidth = 2.4;
  const radius = (ringSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const fg = colors["--color-header-foreground"];
  const trackColor = themeColorWithAlpha(fg, 0.22);
  const progressColor = ringStrokeColor(rounded, fg);
  const accessibilityLabel =
    rounded === null ? gt`Usage` : gt`Context ${{ percent: `${rounded}%` }}`;

  return (
    <>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        android_ripple={{ borderless: true, radius: buttonSize / 2 }}
        onPress={() => setOpen(true)}
        className="items-center justify-center active:opacity-60"
        style={{ width: buttonSize, height: buttonSize }}
      >
        <Svg width={ringSize} height={ringSize}>
          <Circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={radius}
            stroke={trackColor}
            strokeWidth={strokeWidth}
            fill="none"
          />
          {clamped > 0 ? (
            <Circle
              cx={ringSize / 2}
              cy={ringSize / 2}
              r={radius}
              stroke={progressColor}
              strokeWidth={strokeWidth}
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              rotation={-90}
              originX={ringSize / 2}
              originY={ringSize / 2}
              fill="none"
            />
          ) : null}
        </Svg>
      </Pressable>

      {open ? (
        <ThreadUsageSheet
          environmentId={props.environmentId}
          usage={props.usage}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
