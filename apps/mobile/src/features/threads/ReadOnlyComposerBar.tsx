import type { ReactNode } from "react";
import { Platform, View } from "react-native";

import { GlassSurface } from "../../components/ui/GlassSurface";
import { useHasLiquidGlass } from "../../components/ui/LiquidGlass";

/**
 * What stands where the composer would for a thread that takes no messages. `children` say what
 * the thread is and how it is doing, then any actions.
 */
export function ReadOnlyComposerBar(props: { readonly children: ReactNode }) {
  const hasLiquidGlass = useHasLiquidGlass();
  if (Platform.OS === "android" && hasLiquidGlass) {
    return (
      <GlassSurface
        chrome="none"
        glassVariant="pill"
        cornerRadius={33}
        className="flex-row items-center gap-3 py-2 pe-2 ps-4"
        style={{ borderRadius: 33 }}
      >
        {props.children}
      </GlassSurface>
    );
  }
  return (
    // The Button's pill radius plus the 8px + 1px border inset, so its corner runs concentric.
    // Fixed rather than rounded-full: large text would otherwise grow the curve into the text.
    <View className="flex-row items-center gap-3 rounded-[31px] android:rounded-[33px] border border-border-subtle bg-card-alt py-2 pe-2 ps-4">
      {props.children}
    </View>
  );
}
