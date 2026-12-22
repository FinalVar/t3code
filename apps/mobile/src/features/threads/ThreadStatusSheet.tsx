import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import { T, useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { type AppSymbolName, SymbolView } from "../../components/ui/AppSymbol";
import { Sheet } from "../../components/ui/Sheet";
import { cn } from "../../lib/cn";
import type { ThreadUsage } from "./thread-usage";
import { ThreadSideChatList } from "./ThreadSideChatList";
import { ThreadUsageCards } from "./ThreadUsageButton";

export interface ThreadStatusAction {
  readonly label: string;
  readonly accessibilityLabel: string;
  readonly disabled: boolean;
  readonly onPress: () => void;
}

export interface ThreadStatusItem {
  readonly key: string;
  readonly icon: AppSymbolName;
  readonly label: string;
  /** What the row counts or names, muted at its end or, when long, under the label. */
  readonly value?: string | undefined;
  readonly detail?: string | undefined;
  /** Work that waits on the user. */
  readonly needsUser?: boolean;
  readonly accessibilityLabel?: string | undefined;
  /** Closes the panel, then opens the item. */
  readonly onOpen?: (() => void) | undefined;
  readonly actions?: ReadonlyArray<ThreadStatusAction>;
}

function StatusItemRow(props: {
  readonly item: ThreadStatusItem;
  readonly first: boolean;
  readonly onClose: () => void;
}) {
  const { item } = props;
  const { onOpen } = item;
  const body = (
    <>
      <SymbolView name={item.icon} size={16} tintColorClassName="accent-foreground-muted" />
      <View className="min-w-0 flex-1">
        <Text className="text-base text-foreground" numberOfLines={1}>
          {item.label}
        </Text>
        {item.detail ? (
          <Text className="text-xs text-foreground-muted" numberOfLines={2}>
            {item.detail}
          </Text>
        ) : null}
      </View>
      {item.needsUser ? (
        <View className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning-foreground" />
      ) : null}
      {item.value ? (
        <Text className="shrink-0 text-xs tabular-nums text-foreground-muted">{item.value}</Text>
      ) : null}
    </>
  );
  return (
    <View
      className={cn(
        "min-h-12 flex-row items-center",
        !props.first && "border-t border-border-subtle",
      )}
    >
      {onOpen ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.accessibilityLabel ?? item.label}
          className="min-h-12 min-w-0 flex-1 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
          onPress={() => {
            props.onClose();
            onOpen();
          }}
        >
          {body}
          <SymbolView name="chevron.right" size={12} tintColorClassName="accent-foreground-muted" />
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={item.accessibilityLabel ?? item.label}
          className="min-h-12 min-w-0 flex-1 flex-row items-center gap-3 px-4 py-2"
        >
          {body}
        </View>
      )}
      {item.actions?.map((action) => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          accessibilityState={{ disabled: action.disabled }}
          disabled={action.disabled}
          onPress={action.onPress}
          className={cn(
            "min-h-12 justify-center border-l border-border-subtle px-4 active:opacity-70",
            action.disabled && "opacity-50",
          )}
        >
          <Text className="text-sm font-t3-medium text-primary-text">{action.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Fork: everything a thread has going on besides its messages, opened from its title on Android:
 * background work, agents, side chats, open browsers and devices, then context and quota. The page
 * itself keeps only what waits for an answer, so new kinds of status belong here, not above the
 * composer.
 */
export function ThreadStatusSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly items: ReadonlyArray<ThreadStatusItem>;
  readonly sideChats: ReadonlyArray<EnvironmentThreadShell>;
  readonly usage: ThreadUsage | null;
  /** More of the thread's state, in its own components. */
  readonly children?: ReactNode;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { items, sideChats, usage, onClose } = props;
  return (
    <Sheet fullHeight title={gt`Status`} onClose={onClose}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-3 px-4 pb-6 pt-2"
      >
        {items.length > 0 ? (
          <View className="overflow-hidden rounded-2xl border-continuous bg-card">
            {items.map((item, index) => (
              <StatusItemRow key={item.key} item={item} first={index === 0} onClose={onClose} />
            ))}
          </View>
        ) : null}
        {sideChats.length > 0 ? (
          <ThreadSideChatList sideChats={sideChats} onClose={onClose} />
        ) : null}
        {props.children}
        {usage !== null ? (
          <ThreadUsageCards environmentId={props.environmentId} usage={usage} />
        ) : items.length === 0 && sideChats.length === 0 ? (
          <Text className="py-6 text-center text-sm text-foreground-muted">
            <T>Nothing running in the background.</T>
          </Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}
