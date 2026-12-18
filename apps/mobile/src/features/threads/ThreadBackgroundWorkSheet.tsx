import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  presentPendingBackgroundWork,
  type PendingBackgroundWorkItem,
} from "@t3tools/client-runtime/state/thread-execution";
import {
  subagentThreadTarget,
  type SubagentThreadTarget,
} from "@t3tools/client-runtime/state/thread-subagents";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { formatDuration } from "@t3tools/shared/orchestrationTimingCopy";
import * as DateTime from "effect/DateTime";
import * as Haptics from "expo-haptics";
import { msg, T, useGT, useMessages } from "gt-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetHeader } from "../../components/ui/SheetHeader";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useLinkedThreadReach } from "../../state/linkedThread";
import { environmentThreadDetails, environmentThreadShells } from "../../state/threads";
import { useOpenLinkedThreadRead } from "./useOpenLinkedThread";
import { useVisibleSecondClock } from "./use-visible-second-clock";
import { MetaSeparator } from "./ThreadWorkflowGroup";

// Fork: a command's sheet row shows the command and the end of what it printed so far.
const COMMAND_PREVIEW_LINES = 8;
const OUTPUT_TAIL_LINES = 12;

// Claude's background Bash answers with where its output goes, not the output itself.
const LAUNCH_NOTE_PREFIX = "Command running in background with ID:";

function tailLines(text: string | undefined, count: number): string | undefined {
  const trimmed = text?.trimEnd();
  if (trimmed === undefined || trimmed.length === 0 || trimmed.startsWith(LAUNCH_NOTE_PREFIX)) {
    return undefined;
  }
  const lines = trimmed.split("\n");
  return lines.length <= count ? trimmed : lines.slice(-count).join("\n");
}

const KIND_LABELS = {
  subagent: msg("Subagent"),
  command: msg({ context: "noun, a running shell command" })`Command`,
  monitor: msg({ context: "noun, a background watcher task" })`Monitor`,
  background_task: msg("Background task"),
} as const;

type BackgroundWorkTarget = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

export function ThreadBackgroundWorkSheet({ route }: StaticScreenProps<BackgroundWorkTarget>) {
  const navigation = useNavigation();
  const openLinkedRead = useOpenLinkedThreadRead();
  const insets = useSafeAreaInsets();
  const gt = useGT();
  const m = useMessages();
  const target = route.params;
  const threadRef = scopeThreadRef(target.environmentId, target.threadId);
  const thread = useAtomValue(environmentThreadShells.threadShellAtom(threadRef));
  const detail = useAtomValue(environmentThreadDetails.threadAtom(threadRef));
  const pendingTasks = thread?.pendingBackgroundTasks ?? [];
  const turnItems = detail?.projection.turnItems ?? [];
  const presentation = presentPendingBackgroundWork(pendingTasks, m);
  const rows = (presentation?.items ?? []).map((item) => {
    const pending = pendingTasks.find((candidate) => candidate.taskId === item.taskId);
    const itemKey = pending?.nativeItemId ?? item.taskId;
    const turnItem = turnItems.findLast((candidate) =>
      pending?.itemId === undefined
        ? (candidate.nativeItemRef?.nativeId || candidate.id) === itemKey
        : candidate.id === pending.itemId,
    );
    const remoteChild =
      item.kind === "subagent" && turnItem?.type === "subagent" ? turnItem.remoteChild : undefined;
    // The turn item that started a command holds its full text and its output so far.
    const commandItem = turnItem?.type === "command_execution" ? turnItem : undefined;
    const command = (pending?.command ?? commandItem?.input)?.trim();
    const details = {
      command: command === undefined || command.length === 0 ? undefined : command,
      output: commandItem?.outputOmitted
        ? undefined
        : tailLines(commandItem?.output, OUTPUT_TAIL_LINES),
      startedAtMs:
        turnItem?.startedAt === null || turnItem?.startedAt === undefined
          ? null
          : DateTime.toEpochMillis(turnItem.startedAt),
    };
    return { item, childThreadId: item.childThreadId ?? null, remoteChild, details };
  });
  const reach = useLinkedThreadReach(target.environmentId, rows);
  const openThread = (child: SubagentThreadTarget, title: string) => {
    void Haptics.selectionAsync();
    if (child.linked !== undefined) {
      openLinkedRead(child, child.linked, title, { source: target, replace: true });
      return;
    }
    // A thread replaces the leaf sheet so workspace back navigation still works.
    navigation.dispatch(
      StackActions.replace("Thread", {
        environmentId: child.environmentId,
        threadId: child.threadId,
      }),
    );
  };
  const content = (
    <ScrollView
      nestedScrollEnabled
      className="flex-1"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerClassName="px-5 pb-6"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
    >
      {presentation === null ? (
        <Text className="pt-6 text-center text-sm text-foreground-muted">
          <T>Nothing running in the background.</T>
        </Text>
      ) : (
        rows.map((row) => {
          const { item } = row;
          const openTarget =
            item.kind === "subagent"
              ? subagentThreadTarget(row, target.environmentId, reach.ownConnection, reach.isLinked)
              : null;
          return (
            <BackgroundWorkRow
              key={item.taskId}
              item={item}
              details={row.details}
              openTarget={openTarget}
              onOpen={openThread}
            />
          );
        })
      )}
    </ScrollView>
  );
  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <SheetHeader title={gt`Background work`} onClose={() => navigation.goBack()} />
      <ScreenContent>{content}</ScreenContent>
    </View>
  );
}

function BackgroundWorkRow(props: {
  readonly item: PendingBackgroundWorkItem;
  readonly details: {
    readonly command: string | undefined;
    readonly output: string | undefined;
    readonly startedAtMs: number | null;
  };
  readonly openTarget: SubagentThreadTarget | null;
  readonly onOpen: (child: SubagentThreadTarget, title: string) => void;
}) {
  const { item, details, openTarget } = props;
  const gt = useGT();
  const m = useMessages();
  const nowMs = useVisibleSecondClock(details.startedAtMs !== null);
  const elapsed =
    details.startedAtMs === null
      ? null
      : formatDuration(Math.max(0, nowMs - details.startedAtMs), m);
  const command = details.command === item.label ? undefined : details.command;
  const row = (
    <View className="gap-2 border-b border-border py-3.5">
      <View className="flex-row items-center gap-3">
        <SymbolView
          name={
            item.kind === "subagent" ? "person.2" : item.kind === "monitor" ? "clock" : "terminal"
          }
          size={15}
          tintColorClassName="accent-foreground-muted"
          type="monochrome"
        />
        <View className="min-w-0 flex-1">
          <Text className="font-t3-medium text-sm text-foreground">{item.label}</Text>
          <View className="flex-row items-center gap-1">
            <Text className="text-xs text-foreground-muted">{m(KIND_LABELS[item.kind])}</Text>
            {elapsed === null ? null : (
              <>
                <MetaSeparator />
                <Text className="text-xs tabular-nums text-foreground-muted">{elapsed}</Text>
              </>
            )}
          </View>
        </View>
        {openTarget === null ? null : (
          <SymbolView name="chevron.right" size={12} tintColorClassName="accent-icon-subtle" />
        )}
      </View>
      {command === undefined ? null : (
        <View className="rounded-lg bg-subtle px-3 py-2">
          <Text
            selectable
            numberOfLines={COMMAND_PREVIEW_LINES}
            className="font-mono text-xs text-foreground"
          >
            {command}
          </Text>
        </View>
      )}
      {details.output === undefined ? null : (
        <Text selectable className="px-1 font-mono text-xs text-foreground-muted">
          {details.output}
        </Text>
      )}
    </View>
  );
  return openTarget === null ? (
    <View accessible>{row}</View>
  ) : (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={gt`Open subagent ${{ label: item.label }}`}
      onPress={() => props.onOpen(openTarget, item.label)}
      className="active:opacity-70"
    >
      {row}
    </Pressable>
  );
}
