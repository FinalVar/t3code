import { msg, T, useGT, useMessages, type Msg } from "gt-react-native";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Platform, View } from "react-native";

import { AppText as Text } from "../../../../components/ui/AppText";
import { ListChoiceRow } from "../../../../components/ui/ListChoiceRow";
import type { AndroidGlassEffect } from "../../../../persistence/mobile-preferences";
import { mobilePreferencesAtom, saveMobilePreferences } from "../../../../state/preferences";
import { useAtomCommand } from "../../../../state/use-atom-command";
import { SettingsSection } from "../../components/SettingsSection";

const GLASS_EFFECT_OPTIONS: ReadonlyArray<{
  readonly value: AndroidGlassEffect;
  readonly label: string | Msg;
}> = [
  { value: "full", label: msg({ context: "liquid glass effect level" })`Full` },
  { value: "reduced", label: msg({ context: "liquid glass effect level" })`Reduced` },
  { value: "off", label: msg({ context: "liquid glass effect level" })`Off` },
];

/** Fork, Android only: how much liquid glass the floating bars, buttons and menus draw. */
export function GlassAppearanceSection() {
  const gt = useGT();
  const m = useMessages();
  const savePreferences = useAtomCommand(saveMobilePreferences);
  const preferences = useAtomValue(mobilePreferencesAtom);
  const selected = AsyncResult.isSuccess(preferences)
    ? (preferences.value.androidGlassEffect ?? "full")
    : null;
  if (Platform.OS !== "android") return null;

  return (
    <View className="gap-3">
      <SettingsSection title={gt`Liquid glass`}>
        {GLASS_EFFECT_OPTIONS.map((option, index) => (
          <ListChoiceRow
            key={option.value}
            label={m(option.label)}
            selected={selected === option.value}
            separated={index > 0}
            disabled={selected === null}
            onPress={() => {
              void savePreferences({ androidGlassEffect: option.value });
            }}
          />
        ))}
      </SettingsSection>
      <Text className="px-2 text-sm text-foreground-muted">
        <T>
          Reduced keeps the frosted bars without the bent edges, rim light and press effects. Off
          draws solid bars and samples nothing behind them, the lightest on the GPU and battery.
        </T>
      </Text>
    </View>
  );
}
