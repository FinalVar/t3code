import { requireOptionalNativeModule } from "expo";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { Platform } from "react-native";

import {
  FORK_RELEASE_MANIFEST_NAME,
  parseForkReleaseManifest,
  type ForkReleaseManifest,
} from "./fork-release";

export const FORK_GITHUB_REPO = "FinalVar/t3code";

/** The release this build came from, set by the release script; null in local dev builds. */
export const FORK_RELEASE_TAG: string | null =
  (Constants.expoConfig?.extra?.forkReleaseTag as string | null | undefined) ?? null;

const MANIFEST_TIMEOUT_MS = 10_000;

// GitHub first; the mirrors only relay github.com, so a forged manifest or APK from one still has
// to pass the checksum and the native signing check before anything installs.
const DOWNLOAD_MIRRORS: ReadonlyArray<(url: string) => string> = [
  (url) => url,
  (url) => `https://gh-proxy.com/${url}`,
  (url) => `https://ghfast.top/${url}`,
];

export interface ForkDownloadProgress {
  readonly downloadedBytes: number;
  readonly totalBytes: number;
  readonly speedBytesPerSec: number;
  readonly percent: number;
}

export interface ForkReleaseInfo {
  readonly manifest: ForkReleaseManifest;
  readonly isNewer: boolean;
}

interface NativeSelfUpdateModule {
  hasRoot(): Promise<boolean>;
  downloadApk(urls: string[], expectedSha256: string): Promise<string>;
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

/** The installed build's versionCode; 0 when unknown, so any release counts as newer. */
export function installedVersionCode(): number {
  const parsed = Number(Application.nativeBuildVersion);
  return Number.isSafeInteger(parsed) ? parsed : 0;
}

async function fetchManifest(url: string): Promise<ForkReleaseManifest> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MANIFEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return parseForkReleaseManifest(await response.json());
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForkRelease(): Promise<ForkReleaseInfo> {
  const manifestUrl = `https://github.com/${FORK_GITHUB_REPO}/releases/latest/download/${FORK_RELEASE_MANIFEST_NAME}`;
  const failures: string[] = [];
  for (const mirror of DOWNLOAD_MIRRORS) {
    const url = mirror(manifestUrl);
    try {
      const manifest = await fetchManifest(url);
      return { manifest, isNewer: manifest.versionCode > installedVersionCode() };
    } catch (error) {
      failures.push(
        `${new URL(url).host}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  throw new Error(`Could not check for updates (${failures.join("; ")})`);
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
    const { apk } = release.manifest;
    apkPath = await nativeUpdater.downloadApk(
      DOWNLOAD_MIRRORS.map((mirror) => mirror(apk.url)),
      apk.sha256,
    );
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
