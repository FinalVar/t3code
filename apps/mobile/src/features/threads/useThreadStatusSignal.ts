import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { splitPendingBackgroundWork } from "@t3tools/client-runtime/state/thread-execution";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ServerConfig } from "@t3tools/contracts/server";

import { useThreadDevicePreviewCount } from "../../state/device";
import { useThreadServerBrowserTabCount } from "../../state/preview";
import type { ThreadStatusSignal } from "./ThreadStatusTitleButton";

const NO_ENVIRONMENT = EnvironmentId.make("none");
const NO_THREAD = ThreadId.make("none");

/** Fork: whether the Status panel holds something that waits for the user, or something running. */
export function useThreadStatusSignal(input: {
  /** Null while the panel's thread is not on screen. */
  readonly thread: EnvironmentThreadShell | null;
  readonly sideChatNeedsUser: boolean;
  readonly serverConfig: ServerConfig | null;
}): ThreadStatusSignal {
  const { thread, serverConfig } = input;
  const target = {
    environmentId: thread?.environmentId ?? NO_ENVIRONMENT,
    threadId: thread?.id ?? NO_THREAD,
  };
  const browserTabs = useThreadServerBrowserTabCount({
    ...target,
    enabled: thread !== null && serverConfig?.environment.capabilities.serverBrowser === true,
  });
  const devices = useThreadDevicePreviewCount({
    ...target,
    enabled: thread !== null && serverConfig?.settings.enableDeviceSupport === true,
  });
  if (thread === null) return null;
  if (input.sideChatNeedsUser) return "needs-user";
  // The feed shows work the thread waits on, or that waits on the user; the panel has the rest.
  const { background } = splitPendingBackgroundWork(thread.pendingBackgroundTasks);
  const leftRunning = background !== null && !background.waiting;
  return leftRunning || thread.goal !== null || browserTabs > 0 || devices > 0 ? "active" : null;
}
