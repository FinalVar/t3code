import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId, type ServerConfig, ThreadId } from "@t3tools/contracts";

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
  const tasks = thread.pendingBackgroundTasks;
  if (input.sideChatNeedsUser || tasks.some((task) => task.needsUserAction === true)) {
    return "needs-user";
  }
  return tasks.length > 0 || thread.goal !== null || browserTabs > 0 || devices > 0
    ? "active"
    : null;
}
