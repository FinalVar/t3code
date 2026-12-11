import { useEffect, useRef, useState } from "react";
import { KeyboardEvents } from "react-native-keyboard-controller";

// Outlasts the last scroll and inset reports, which reach JS after the keyboard stops.
const KEYBOARD_SETTLE_MS = 150;
// Outlasts any keyboard animation, for one that never reports its end.
const KEYBOARD_MOVE_LIMIT_MS = 1000;

/**
 * Whether the feed rests at its end. Android changes the feed's end inset in one step but scrolls
 * to match over the keyboard's whole animation, so the list reports a feed at its end as away from
 * it until the keyboard stops. Such a feed counts as at the end until then.
 */
export function useFeedAtEnd() {
  const [isAtEnd, setIsAtEnd] = useState(true);
  const reported = useRef(true);
  const keyboardHold = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reportIsAtEnd = (next: boolean) => {
    reported.current = next;
    if (keyboardHold.current === null) setIsAtEnd(next);
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the keyboard's native transition events
  useEffect(() => {
    const holdFor = (ms: number) => {
      if (keyboardHold.current !== null) clearTimeout(keyboardHold.current);
      else if (!reported.current) return;
      keyboardHold.current = setTimeout(() => {
        keyboardHold.current = null;
        setIsAtEnd(reported.current);
      }, ms);
    };
    const move = () => holdFor(KEYBOARD_MOVE_LIMIT_MS);
    const settle = () => holdFor(KEYBOARD_SETTLE_MS);
    const subscriptions = [
      KeyboardEvents.addListener("keyboardWillShow", move),
      KeyboardEvents.addListener("keyboardWillHide", move),
      KeyboardEvents.addListener("keyboardDidShow", settle),
      KeyboardEvents.addListener("keyboardDidHide", settle),
    ];
    return () => {
      for (const subscription of subscriptions) subscription.remove();
      if (keyboardHold.current !== null) clearTimeout(keyboardHold.current);
      keyboardHold.current = null;
    };
  }, []);

  return { isAtEnd, reportIsAtEnd };
}
