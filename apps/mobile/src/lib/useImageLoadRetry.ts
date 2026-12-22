import { useEffect, useRef, useState } from "react";

/** Waits before each automatic reload of an image that failed: long enough to outlast a relay switch. */
export const IMAGE_RETRY_DELAYS_MS: readonly number[] = [1_000, 3_000, 8_000];

export interface ImageReload {
  /** Changes when the environment reconnects, which gives a failed image a fresh set of retries. */
  readonly generation: number;
  /** Signs a new URL, for a failure caused by one that expired while the app was suspended. */
  readonly reauthorize: () => void;
}

interface ImageLoadState {
  readonly uri: string | null;
  readonly generation: number;
  readonly phase: "loading" | "waiting" | "failed";
  /** Remounts the image: an image view asked for the same URL again does not fetch it again. */
  readonly attempt: number;
  readonly retries: number;
}

/**
 * Reloads an image that failed to load. Over a remote link a dropped connection fails an image as
 * readily as a missing file does, and the image views report both the same way and never try again.
 */
export function useImageLoadRetry(uri: string | null, reload?: ImageReload) {
  const generation = reload?.generation ?? 0;
  const [state, setState] = useState<ImageLoadState>({
    uri,
    generation,
    phase: "loading",
    attempt: 0,
    retries: 0,
  });
  if (state.uri !== uri || state.generation !== generation) {
    // An image on screen keeps its view: a renewed URL for it must not flash the placeholder.
    const attempt = state.phase === "loading" ? state.attempt : state.attempt + 1;
    setState({ uri, generation, phase: "loading", attempt, retries: 0 });
  }
  // One new URL per run of failures: signing again for each would restart the retries forever.
  const reauthorized = useRef(false);
  const { phase, retries } = state;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- waits out a failed load before asking for the image again
  useEffect(() => {
    if (phase !== "waiting") return;
    const timer = setTimeout(
      () =>
        setState((current) =>
          current.phase === "waiting"
            ? {
                ...current,
                phase: "loading",
                attempt: current.attempt + 1,
                retries: current.retries + 1,
              }
            : current,
        ),
      IMAGE_RETRY_DELAYS_MS[retries],
    );
    return () => clearTimeout(timer);
  }, [phase, retries]);

  return {
    attempt: state.attempt,
    waiting: phase === "waiting",
    failed: phase === "failed",
    onLoad: () => {
      reauthorized.current = false;
    },
    onError: () => {
      setState((current) =>
        current.phase === "loading"
          ? {
              ...current,
              phase: current.retries < IMAGE_RETRY_DELAYS_MS.length ? "waiting" : "failed",
            }
          : current,
      );
      if (reauthorized.current) return;
      reauthorized.current = true;
      reload?.reauthorize();
    },
    /** For a tap on the failed image. */
    retry: () => {
      setState((current) => ({
        ...current,
        phase: "loading",
        attempt: current.attempt + 1,
        retries: 0,
      }));
      reauthorized.current = true;
      reload?.reauthorize();
    },
  };
}
