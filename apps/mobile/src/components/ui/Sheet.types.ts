import type { ReactNode } from "react";

export interface SheetProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly onClose: () => void;
  /** Blocks the close button and the swipe, such as while a submit is in flight. */
  readonly dismissDisabled?: boolean;
  /**
   * Fork: on Android, content too tall for the usual limit grows the sheet up to the status bar.
   * Once it is that tall a drag only scrolls, and the sheet closes with the back gesture or button.
   */
  readonly fullHeight?: boolean;
}
