import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { cn } from "../../lib/cn";

/** `needs-user` waits for the user; `active` runs by itself. */
export type ThreadStatusSignal = "needs-user" | "active" | null;

/** Fork: Android's floating title capsule, which opens the Status panel; a dot says it has news. */
export function ThreadStatusTitleButton(props: {
  readonly title: string;
  readonly signal?: ThreadStatusSignal | undefined;
  readonly onPress?: (() => void) | undefined;
}) {
  const gt = useGT();
  const { buttonSize } = useAndroidControlSizing();
  const { title, signal } = props;
  return (
    <Pressable
      accessibilityLabel={
        !props.onPress
          ? title
          : signal === "needs-user"
            ? gt`${{ title }}, Status, needs you`
            : gt`${{ title }}, Status`
      }
      accessibilityRole="button"
      disabled={!props.onPress}
      hitSlop={{ left: 16, right: 16 }}
      onPress={props.onPress}
      className="shrink flex-row items-center justify-center gap-1.5 active:opacity-70"
      style={{ height: buttonSize, minWidth: 0 }}
    >
      <Text
        textRole="body"
        numberOfLines={1}
        className="shrink font-t3-bold text-header-foreground"
      >
        {title}
      </Text>
      {signal ? (
        <View
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            signal === "needs-user" ? "bg-warning-foreground" : "bg-header-foreground/50",
          )}
        />
      ) : null}
    </Pressable>
  );
}
