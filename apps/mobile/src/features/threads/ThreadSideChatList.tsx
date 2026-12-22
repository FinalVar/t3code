import { resolveThreadRequest } from "@t3tools/client-runtime/state/thread-status";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { part, plural, T, useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { Menu } from "../../components/ui/Menu";
import { cn } from "../../lib/cn";
import { useThreadListActions } from "../home/useThreadListActions";
import { listedSideChats } from "./side-chat-list";
import { useOpenLinkedThread } from "./useOpenLinkedThread";

/**
 * Fork: the thread's side chats, listed in Android's Status panel. A tap opens the side chat itself,
 * with no stop at a row of chips on the thread; a long press deletes one. A long list folds, so the
 * panel stays about as tall however many there are; the last row unfolds it in place.
 */
export function ThreadSideChatList(props: {
  readonly sideChats: ReadonlyArray<EnvironmentThreadShell>;
  readonly onClose: () => void;
}) {
  const openLinkedThread = useOpenLinkedThread();
  const { confirmDeleteThread } = useThreadListActions();
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const { listed, folded } = listedSideChats(props.sideChats, expanded);
  return (
    <View className="overflow-hidden rounded-2xl border-continuous bg-card">
      <View className="flex-row items-center gap-3 px-4 pb-1 pt-3">
        <SymbolView
          name="bubble.left.and.bubble.right"
          size={16}
          tintColorClassName="accent-foreground-muted"
        />
        <Text className="text-xs text-foreground-muted">
          <T>Side chats</T>
        </Text>
      </View>
      {listed.map((sideChat, index) => {
        const needs = resolveThreadRequest(sideChat);
        return (
          <Menu
            key={sideChat.id}
            shouldOpenOnLongPress
            title={sideChat.title}
            actions={[
              {
                id: "delete",
                title: gt`Delete side chat`,
                image: "trash",
                attributes: { destructive: true },
              },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === "delete") confirmDeleteThread(sideChat);
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                needs === null
                  ? gt`Open side chat ${{ title: sideChat.title }}`
                  : needs === "approval"
                    ? gt`Open side chat ${{ title: sideChat.title }}, needs approval`
                    : gt`Open side chat ${{ title: sideChat.title }}, needs input`
              }
              accessibilityActions={[{ name: "delete", label: gt`Delete side chat` }]}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === "delete") confirmDeleteThread(sideChat);
              }}
              className={cn(
                "min-h-12 flex-row items-center gap-3 px-4 active:opacity-70",
                index > 0 && "border-t border-border-subtle",
              )}
              onPress={() => {
                props.onClose();
                openLinkedThread({
                  environmentId: sideChat.environmentId,
                  threadId: sideChat.id,
                });
              }}
            >
              {needs === null ? null : (
                <View
                  className={cn(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    needs === "approval" ? "bg-warning-foreground" : "bg-adaptive-indigo-600-300",
                  )}
                />
              )}
              <Text className="flex-1 text-base text-foreground" numberOfLines={1}>
                {sideChat.title}
              </Text>
              <SymbolView
                name="chevron.right"
                size={12}
                tintColorClassName="accent-foreground-muted"
              />
            </Pressable>
          </Menu>
        );
      })}
      {folded > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          className="min-h-12 flex-row items-center gap-3 border-t border-border-subtle px-4 active:opacity-70"
          onPress={() => setExpanded(true)}
        >
          <Text className="flex-1 text-base text-foreground-muted">
            {gt`${plural({ count: folded }, { one: part`Show ${{ count: folded }} more`, other: part`Show ${{ count: folded }} more` })}`}
          </Text>
          <SymbolView name="chevron.down" size={12} tintColorClassName="accent-foreground-muted" />
        </Pressable>
      ) : null}
    </View>
  );
}
