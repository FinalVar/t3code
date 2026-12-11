import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export const FORK_GITHUB_REPO = "FinalVar/t3code";
/** Updated with each published Android fork release tag so the app detects newer releases. */
export const FORK_RELEASE_TAG = "android-v2.5.0-20261211-2";

export interface ForkDownloadProgress {
  readonly downloadedBytes: number;
  readonly totalBytes: number;
  readonly speedBytesPerSec: number;
  readonly percent: number;
}

export interface ForkReleaseInfo {
  readonly tag: string;
  readonly name: string;
  readonly assetName: string;
  readonly sizeBytes: number;
  readonly downloadUrl: string;
  readonly sha256: string | null;
  readonly isNewer: boolean;
}

interface NativeSelfUpdateModule {
  hasRoot(): Promise<boolean>;
  downloadApk(urls: string[], expectedSha256: string | null): Promise<string>;
  /** Silent `pm install` through su, then relaunch. Rejects when root is missing or pm fails. */
  installAndRestart(apkPath: string): Promise<boolean>;
  /** The system installer's confirm screen. Rejects with ERR_INSTALL_CANCELLED when backed out of. */
  installWithSystem(apkPath: string): Promise<boolean>;
  addListener(
    eventName: "onDownloadProgress",
    listener: (event: ForkDownloadProgress) => void,
  ): { remove(): void };
}

const nativeUpdater =
  Platform.OS === "android"
    ? requireOptionalNativeModule<NativeSelfUpdateModule>("T3SelfUpdate")
    : null;

export function isForkSelfUpdateAvailable(): boolean {
  return Platform.OS === "android" && nativeUpdater !== null;
}

interface GitHubReleasePayload {
  readonly tag_name?: string;
  readonly name?: string;
  readonly body?: string;
  readonly assets?: ReadonlyArray<{
    readonly name?: string;
    readonly size?: number;
    readonly browser_download_url?: string;
  }>;
}

function parseSha256FromNotes(body: string | undefined): string | null {
  if (!body) return null;
  const match = body.match(/SHA-?256[^\da-fA-F]*([0-9a-fA-F]{64})/i);
  return match?.[1]?.toLowerCase() ?? null;
}

export async function checkForkRelease(): Promise<ForkReleaseInfo> {
  const response = await fetch(`https://api.github.com/repos/${FORK_GITHUB_REPO}/releases/latest`, {
    headers: {
      Accept: "application/vnd.github+json",
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub Release API HTTP ${response.status}`);
  }
  const payload = (await response.json()) as GitHubReleasePayload;
  const tag = payload.tag_name?.trim();
  if (!tag) throw new Error("Latest release has no tag");
  const assets = payload.assets ?? [];
  const apk =
    assets.find((a) => a.name?.includes("arm64") && a.name.endsWith(".apk")) ??
    assets.find((a) => a.name?.endsWith(".apk"));
  if (!apk?.browser_download_url || !apk.name) {
    throw new Error(`Release ${tag} has no APK asset`);
  }
  return {
    tag,
    name: payload.name?.trim() || tag,
    assetName: apk.name,
    sizeBytes: apk.size ?? 0,
    downloadUrl: apk.browser_download_url,
    sha256: parseSha256FromNotes(payload.body),
    isNewer: tag !== FORK_RELEASE_TAG,
  };
}

export async function downloadAndInstallForkRelease(
  release: ForkReleaseInfo,
  onProgress: (progress: ForkDownloadProgress) => void,
  onPhaseChange?: (phase: "downloading" | "installing") => void,
): Promise<void> {
  if (!nativeUpdater) {
    throw new Error("T3SelfUpdate native module unavailable");
  }
  // Ask for root before the download so its prompt comes up front. Without it the system installer
  // takes over instead of failing.
  const hasRoot = await nativeUpdater.hasRoot();

  onPhaseChange?.("downloading");
  const sub = nativeUpdater.addListener("onDownloadProgress", onProgress);
  let apkPath: string;
  try {
    // Direct first (fast over proxy/MeuBox with 6 parallel Range streams), then mirror fallbacks.
    const urls = [
      release.downloadUrl,
      `https://gh-proxy.com/${release.downloadUrl}`,
      `https://ghfast.top/${release.downloadUrl}`,
    ];
    apkPath = await nativeUpdater.downloadApk(urls, release.sha256);
  } finally {
    sub.remove();
  }

  onPhaseChange?.("installing");
  if (hasRoot) {
    try {
      // On success the install replaces and relaunches this process.
      await nativeUpdater.installAndRestart(apkPath);
      return;
    } catch {
      // Root went away or pm refused the APK: let the system installer try.
    }
  }
  await nativeUpdater.installWithSystem(apkPath);
}

/** The user backed out of the system installer; nothing went wrong. */
export function isForkInstallCancelled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { readonly code?: unknown }).code === "ERR_INSTALL_CANCELLED"
  );
}

export function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  if (bytesPerSec >= 1024) {
    return `${Math.round(bytesPerSec / 1024)} KB/s`;
  }
  return `${Math.max(0, Math.round(bytesPerSec))} B/s`;
}
