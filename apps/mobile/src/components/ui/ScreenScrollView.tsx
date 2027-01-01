import { createContext, use, type ComponentProps } from "react";
import { Platform, StyleSheet } from "react-native";
import { cn } from "../../lib/cn";
import { NativeScrollView as ScrollView } from "../../native/NativeScrollViewMarker";

export const ScreenScrollViewBottomInset = createContext(0);
/** Android: the floating bar the scroll content starts below and scrolls under. */
export const ScreenScrollViewTopInset = createContext(0);
/**
 * The screen's surface class. UIKit's scroll-edge material under the header takes the scroll
 * view's own color; a clear scroll view gets the system's near-white bar over the screen's surface.
 */
export const ScreenScrollViewSurface = createContext<string | undefined>(undefined);

/** What a screen's scrolling content must clear at the bottom besides the safe area. */
export function useScreenScrollBottomInset(): number {
  const inset = use(ScreenScrollViewBottomInset);
  return Platform.OS === "ios" ? inset : 0;
}

export function ScreenScrollView(props: ComponentProps<typeof ScrollView>) {
  const bottomInset = useScreenScrollBottomInset();
  const topInset = use(ScreenScrollViewTopInset);
  const surface = use(ScreenScrollViewSurface);
  const ownPadding = topInset > 0 ? StyleSheet.flatten(props.contentContainerStyle) : undefined;
  const ownPaddingTop =
    ownPadding?.paddingTop ?? ownPadding?.paddingVertical ?? ownPadding?.padding;
  return (
    <ScrollView
      {...props}
      // iOS renders the refresh control as the first child; an empty slot keeps the content
      // from remounting (and interrupting native animations) when a screen toggles refresh.
      refreshControl={
        Platform.OS === "ios" ? (props.refreshControl ?? <></>) : props.refreshControl
      }
      className={Platform.OS === "ios" && surface ? cn(surface, props.className) : props.className}
      contentInset={
        bottomInset > 0
          ? { ...props.contentInset, bottom: (props.contentInset?.bottom ?? 0) + bottomInset }
          : props.contentInset
      }
      contentContainerStyle={[
        props.contentContainerStyle,
        Platform.OS === "android" && {
          width: "100%",
          maxWidth: 720,
          alignSelf: "center",
        },
        topInset > 0 && {
          paddingTop: (typeof ownPaddingTop === "number" ? ownPaddingTop : 0) + topInset,
        },
      ]}
    >
      {/* A scroll view nested in this one already starts below the bar. */}
      <ScreenScrollViewTopInset value={0}>{props.children}</ScreenScrollViewTopInset>
    </ScrollView>
  );
}
