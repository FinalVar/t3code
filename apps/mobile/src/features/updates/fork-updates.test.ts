import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const native = vi.hoisted(() => ({
  hasRoot: vi.fn<() => Promise<boolean>>(),
  downloadApk: vi.fn<(urls: string[], sha: string | null) => Promise<string>>(),
  installAndRestart: vi.fn<(apkPath: string) => Promise<boolean>>(),
  installWithSystem: vi.fn<(apkPath: string) => Promise<boolean>>(),
  addListener: vi.fn(() => ({ remove: vi.fn() })),
}));

vi.mock("expo", () => ({ requireOptionalNativeModule: () => native }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));

import {
  downloadAndInstallForkRelease,
  isForkInstallCancelled,
  type ForkReleaseInfo,
} from "./fork-updates";

const release: ForkReleaseInfo = {
  tag: "android-v2.5.0-20990101-1",
  name: "next",
  assetName: "t3code.apk",
  sizeBytes: 1,
  downloadUrl: "https://example.test/t3code.apk",
  sha256: null,
  isNewer: true,
};

function install() {
  return downloadAndInstallForkRelease(release, () => {});
}

beforeEach(() => {
  native.hasRoot.mockReset();
  native.downloadApk.mockReset().mockResolvedValue("/cache/t3code-self-update.apk");
  native.installAndRestart.mockReset().mockResolvedValue(true);
  native.installWithSystem.mockReset().mockResolvedValue(true);
});

describe("downloadAndInstallForkRelease", () => {
  it("installs silently with root", async () => {
    native.hasRoot.mockResolvedValue(true);
    await install();
    expect(native.installAndRestart).toHaveBeenCalledWith("/cache/t3code-self-update.apk");
    expect(native.installWithSystem).not.toHaveBeenCalled();
  });

  it("hands the APK to the system installer without root", async () => {
    native.hasRoot.mockResolvedValue(false);
    await install();
    expect(native.installAndRestart).not.toHaveBeenCalled();
    expect(native.installWithSystem).toHaveBeenCalledWith("/cache/t3code-self-update.apk");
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
