import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const native = vi.hoisted(() => ({
  hasRoot: vi.fn<() => Promise<boolean>>(),
  downloadApk: vi.fn<(urls: string[], sha: string) => Promise<string>>(),
  installAndRestart: vi.fn<(apkPath: string) => Promise<boolean>>(),
  installWithSystem: vi.fn<(apkPath: string) => Promise<boolean>>(),
  addListener: vi.fn(() => ({ remove: vi.fn() })),
}));
const application = vi.hoisted(() => ({ nativeBuildVersion: "2026121101" as string | null }));

vi.mock("expo", () => ({ requireOptionalNativeModule: () => native }));
vi.mock("expo-application", () => application);
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: {} } } }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

import { forkReleaseVersionCode, parseForkReleaseManifest } from "./fork-release";
import {
  checkForkRelease,
  downloadAndInstallForkRelease,
  isForkInstallCancelled,
  type ForkReleaseInfo,
} from "./fork-updates";

const SHA = "a".repeat(64);

function manifest(tag: string) {
  return {
    tag,
    versionCode: forkReleaseVersionCode(tag),
    apk: {
      name: "t3code.apk",
      size: 1,
      sha256: SHA,
      url: `https://github.com/FinalVar/t3code/releases/download/${tag}/t3code.apk`,
    },
    certificateSha256: "b".repeat(64),
  };
}

const release: ForkReleaseInfo = {
  manifest: parseForkReleaseManifest(manifest("android-v2.5.0-20990101-1")),
  isNewer: true,
};

function install() {
  return downloadAndInstallForkRelease(release, () => {});
}

beforeEach(() => {
  application.nativeBuildVersion = "2026121101";
  native.hasRoot.mockReset();
  native.downloadApk.mockReset().mockResolvedValue("/cache/t3code-self-update.apk");
  native.installAndRestart.mockReset().mockResolvedValue(true);
  native.installWithSystem.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("forkReleaseVersionCode", () => {
  it("counts every later release higher, across days", () => {
    const codes = [
      "android-v2.5.0-20261208-4",
      "android-v2.5.0-20261211-1",
      "android-v2.5.0-20261211-12",
      "android-v2.6.0-20261212-1",
    ].map(forkReleaseVersionCode);
    expect(codes).toEqual([...codes].sort((left, right) => left - right));
    expect(codes[1]).toBe(2026121101);
  });

  it("rejects tags outside the release scheme", () => {
    expect(() => forkReleaseVersionCode("android-v2.5.0-20261211")).toThrow();
    expect(() => forkReleaseVersionCode("v2.5.0")).toThrow();
  });
});

describe("checkForkRelease", () => {
  it("compares the release's versionCode with the installed build", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(manifest("android-v2.5.0-20261211-2"))),
    );
    expect((await checkForkRelease()).isNewer).toBe(true);
    application.nativeBuildVersion = "2026121102";
    expect((await checkForkRelease()).isNewer).toBe(false);
  });

  it("reads the manifest through a mirror when GitHub is unreachable", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.startsWith("https://github.com/")) throw new TypeError("Network request failed");
      return Response.json(manifest("android-v2.5.0-20261211-2"));
    });
    vi.stubGlobal("fetch", fetch);
    expect((await checkForkRelease()).manifest.tag).toBe("android-v2.5.0-20261211-2");
    expect(fetch.mock.calls[1]?.[0]).toMatch(/^https:\/\/gh-proxy\.com\/https:\/\/github\.com\//);
  });

  it("refuses a manifest whose versionCode does not match its tag", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ ...manifest("android-v2.5.0-20261211-2"), versionCode: 2099010101 }),
      ),
    );
    await expect(checkForkRelease()).rejects.toThrow(/versionCode does not match/);
  });
});

describe("downloadAndInstallForkRelease", () => {
  it("downloads from GitHub, then the mirrors, against the published checksum", async () => {
    native.hasRoot.mockResolvedValue(false);
    await install();
    const [urls, sha] = native.downloadApk.mock.calls[0]!;
    expect(urls[0]).toBe(release.manifest.apk.url);
    expect(urls.slice(1).every((url) => url.endsWith(release.manifest.apk.url))).toBe(true);
    expect(sha).toBe(SHA);
  });

  it("installs silently with root", async () => {
    native.hasRoot.mockResolvedValue(true);
    await install();
    expect(native.installAndRestart).toHaveBeenCalledWith("/cache/t3code-self-update.apk");
    expect(native.installWithSystem).not.toHaveBeenCalled();
  });

  it("falls back to the system installer when the root install fails", async () => {
    native.hasRoot.mockResolvedValue(true);
    native.installAndRestart.mockRejectedValue(new Error("pm install failed (1)"));
    await install();
    expect(native.installWithSystem).toHaveBeenCalledWith("/cache/t3code-self-update.apk");
  });

  it("reports a cancelled system install as a cancellation", async () => {
    native.hasRoot.mockResolvedValue(false);
    native.installWithSystem.mockRejectedValue(
      Object.assign(new Error("Install cancelled"), { code: "ERR_INSTALL_CANCELLED" }),
    );
    const error = await install().catch((caught: unknown) => caught);
    expect(isForkInstallCancelled(error)).toBe(true);
    expect(isForkInstallCancelled(new Error("pm install failed"))).toBe(false);
  });
});
