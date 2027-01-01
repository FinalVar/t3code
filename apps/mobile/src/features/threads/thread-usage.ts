import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import type {
  ServerProviderUsageWindow,
  UsageLimitsReport,
} from "@t3tools/contracts/providerUsageLimits";

const LIMIT_KINDS = ["session", "weekly", "monthly"] as const;
type LimitKind = (typeof LIMIT_KINDS)[number];

export interface ThreadUsage {
  /** Share of the context window in use, 0–100. */
  readonly contextPercent: number | null;
  readonly usedTokens: number | null;
  readonly maxTokens: number | null;
  readonly limits: UsageLimitsReport | null;
  /** The tightest remaining share of each limit window the thread's provider reaches, 0–100. */
  readonly remaining: ReadonlyArray<{ readonly kind: LimitKind; readonly percent: number }>;
}

/** What the thread page shows in its top-bar usage ring and sheet: context in use and quota left. */
export function summarizeThreadUsage(
  context: ContextWindowSnapshot | null,
  limits: UsageLimitsReport | null,
): ThreadUsage | null {
  const windows: ServerProviderUsageWindow[] =
    limits?.accounts.flatMap((account) => [...account.limits.windows]) ?? [];
  const remaining = LIMIT_KINDS.flatMap((kind) => {
    const used = windows.filter((window) => window.kind === kind).map((w) => w.usedPercent);
    return used.length === 0 ? [] : [{ kind, percent: Math.max(0, 100 - Math.max(...used)) }];
  });
  const contextPercent = context?.usedPercentage ?? null;
  const hasAccounts = (limits?.accounts.length ?? 0) > 0;
  if (contextPercent === null && remaining.length === 0 && !hasAccounts) return null;
  return {
    contextPercent,
    usedTokens: context?.usedTokens ?? null,
    maxTokens: context?.maxTokens ?? null,
    limits,
    remaining,
  };
}
