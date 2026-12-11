// Shared by app.config.ts, the release script and the app, so it imports nothing.

/** Fork Android releases are tagged `android-v<version>-<YYYYMMDD>-<n>`. */
const FORK_RELEASE_TAG_PATTERN = /^android-v(\d+\.\d+\.\d+)-(\d{8})-(\d{1,2})$/;

export interface ForkReleaseTag {
  readonly version: string;
  readonly date: string;
  readonly sequence: number;
}

export function parseForkReleaseTag(tag: string): ForkReleaseTag | null {
  const match = FORK_RELEASE_TAG_PATTERN.exec(tag.trim());
  if (!match) return null;
  const sequence = Number(match[3]);
  return sequence < 1 ? null : { version: match[1]!, date: match[2]!, sequence };
}

/**
 * The Android versionCode of a release: its date then its number that day, so every later release
 * counts higher and the system refuses to install an older one over it.
 */
export function forkReleaseVersionCode(tag: string): number {
  const parsed = parseForkReleaseTag(tag);
  if (!parsed) {
    throw new Error(`Not a fork release tag: ${tag} (expected android-v<x.y.z>-<YYYYMMDD>-<n>)`);
  }
  return Number(parsed.date) * 100 + parsed.sequence;
}

export function formatForkReleaseTag(release: ForkReleaseTag): string {
  return `android-v${release.version}-${release.date}-${release.sequence}`;
}

/** The asset every release publishes beside its APK, read by the app's update check. */
export interface ForkReleaseManifest {
  readonly tag: string;
  readonly versionCode: number;
  readonly apk: {
    readonly name: string;
    readonly size: number;
    readonly sha256: string;
    readonly url: string;
  };
  /** SHA-256 of the signing certificate the APK carries, lowercase hex. */
  readonly certificateSha256: string;
}

export const FORK_RELEASE_MANIFEST_NAME = "latest.json";

const SHA256_PATTERN = /^[0-9a-f]{64}$/;

export function parseForkReleaseManifest(value: unknown): ForkReleaseManifest {
  const fail = (reason: string): never => {
    throw new Error(`Malformed ${FORK_RELEASE_MANIFEST_NAME}: ${reason}`);
  };
  if (typeof value !== "object" || value === null) return fail("not an object");
  const record = value as Record<string, unknown>;
  const tag = typeof record.tag === "string" ? record.tag : fail("tag");
  const versionCode =
    typeof record.versionCode === "number" && Number.isSafeInteger(record.versionCode)
      ? record.versionCode
      : fail("versionCode");
  if (forkReleaseVersionCode(tag) !== versionCode) fail("versionCode does not match the tag");
  const apk =
    typeof record.apk === "object" && record.apk !== null
      ? (record.apk as Record<string, unknown>)
      : fail("apk");
  const name =
    typeof apk.name === "string" && apk.name.endsWith(".apk") ? apk.name : fail("apk.name");
  const size = typeof apk.size === "number" && apk.size > 0 ? apk.size : fail("apk.size");
  const sha256 =
    typeof apk.sha256 === "string" && SHA256_PATTERN.test(apk.sha256) ? apk.sha256 : fail("sha256");
  const url =
    typeof apk.url === "string" && apk.url.startsWith("https://") ? apk.url : fail("apk.url");
  const certificateSha256 =
    typeof record.certificateSha256 === "string" && SHA256_PATTERN.test(record.certificateSha256)
      ? record.certificateSha256
      : fail("certificateSha256");
  return { tag, versionCode, apk: { name, size, sha256, url }, certificateSha256 };
}
