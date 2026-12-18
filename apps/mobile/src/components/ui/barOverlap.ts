/**
 * How far an app bar covers the top of the body below it. Fork: the Android bar floats over the
 * body as liquid glass where it can, covering it whole, and otherwise sits above it in flow.
 */
export function barOverlap(input: {
  readonly os: string;
  readonly floating: boolean;
  readonly barInset: number;
}): number {
  return input.os === "android" && !input.floating ? 0 : input.barInset;
}
