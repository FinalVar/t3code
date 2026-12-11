#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - A one-shot release script; synchronous Node APIs keep it small.
// Builds, signs and (with --publish) releases the fork's Android APK, the same on a PC and in CI.
// See apps/mobile/FORK.md for the signing setup.
import * as NodeChildProcess from "node:child_process";
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

import {
  FORK_RELEASE_MANIFEST_NAME,
  forkReleaseVersionCode,
  formatForkReleaseTag,
  parseForkReleaseManifest,
  parseForkReleaseTag,
  type ForkReleaseManifest,
} from "../src/features/updates/fork-release.ts";

const MOBILE_DIR = NodePath.resolve(import.meta.dirname, "..");
const REPO_ROOT = NodePath.resolve(MOBILE_DIR, "../..");
const ANDROID_DIR = NodePath.join(MOBILE_DIR, "android");
// oxlint-disable-next-line t3code/no-global-process-runtime -- a plain Node script, not Effect code
const WINDOWS = process.platform === "win32";
// Rotate on Android 9+ (APK signature scheme v3.0), not only 13+, the apksigner default.
const ROTATION_MIN_SDK = "28";

const { values: options } = NodeUtil.parseArgs({
  options: {
    tag: { type: "string" },
    abi: { type: "string", default: "arm64-v8a" },
    notes: { type: "string" },
    repo: { type: "string", default: process.env.GITHUB_REPOSITORY ?? "FinalVar/t3code" },
    "skip-prebuild": { type: "boolean", default: false },
    "skip-build": { type: "boolean", default: false },
    publish: { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  // Thrown, not exited, so the prebuild below still puts the build caches back.
  throw new Error(`fork-android-release: ${message}`);
}

function run(
  command: string,
  args: readonly string[],
  settings: {
    readonly cwd?: string;
    readonly env?: NodeJS.ProcessEnv;
    readonly capture?: boolean;
  } = {},
): string {
  // .bat and .cmd shims only start through cmd.exe.
  const viaCmd = WINDOWS && /\.(bat|cmd)$/i.test(command);
  const result = NodeChildProcess.spawnSync(
    viaCmd ? "cmd.exe" : command,
    viaCmd ? ["/d", "/s", "/c", command, ...args] : args,
    {
      cwd: settings.cwd ?? REPO_ROOT,
      env: settings.env ?? process.env,
      encoding: "utf8",
      stdio: settings.capture ? ["ignore", "pipe", "pipe"] : "inherit",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (result.error) fail(`${command}: ${result.error.message}`);
  if (result.status !== 0) {
    fail(
      `${command} ${args.join(" ")} exited ${result.status}\n${result.stdout ?? ""}${result.stderr ?? ""}`,
    );
  }
  return result.stdout ?? "";
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) fail(`${name} is not set (see apps/mobile/FORK.md)`);
  return value;
}

function sha256(buffer: Buffer): string {
  return NodeCrypto.createHash("sha256").update(buffer).digest("hex");
}

function buildTools(): { readonly apksigner: string; readonly aapt2: string } {
  const sdk =
    process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? fail("ANDROID_HOME is not set");
  const root = NodePath.join(sdk, "build-tools");
  const versions = NodeFS.readdirSync(root).sort((left, right) =>
    left.localeCompare(right, undefined, { numeric: true }),
  );
  const latest = versions.at(-1) ?? fail(`no build-tools in ${root}`);
  return {
    apksigner: NodePath.join(root, latest, WINDOWS ? "apksigner.bat" : "apksigner"),
    aapt2: NodePath.join(root, latest, WINDOWS ? "aapt2.exe" : "aapt2"),
  };
}

/** Today's next free tag, counting the tags already on the remote. */
function nextReleaseTag(version: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.T3CODE_FORK_RELEASE_TZ ?? "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  const date = `${part("year")}${part("month")}${part("day")}`;
  const remote = run("git", ["ls-remote", "--tags", "origin", "refs/tags/android-v*"], {
    capture: true,
  });
  const taken = remote
    .split("\n")
    .map((line) => parseForkReleaseTag(line.split("refs/tags/")[1]?.replace(/\^\{\}$/, "") ?? ""))
    .filter((tag) => tag !== null && tag.date === date)
    .map((tag) => tag!.sequence);
  return formatForkReleaseTag({ version, date, sequence: Math.max(0, ...taken) + 1 });
}

function certificateSha256(store: string, alias: string, passwordEnv: string): string {
  const keytool = process.env.JAVA_HOME
    ? NodePath.join(process.env.JAVA_HOME, "bin", WINDOWS ? "keytool.exe" : "keytool")
    : "keytool";
  const pem = run(
    keytool,
    ["-exportcert", "-rfc", "-alias", alias, "-keystore", store, "-storepass:env", passwordEnv],
    { capture: true },
  );
  const base64 = pem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, "").replace(/\s+/g, "");
  return sha256(Buffer.from(base64, "base64"));
}

function releaseNotes(input: {
  readonly body: string;
  readonly manifest: ForkReleaseManifest;
  readonly abi: string;
}): string {
  // Builds before 2026-12-11 find the checksum in this text: keep "SHA-256: <hex>" first.
  return `${input.body.trim()}

### 安装说明
- 架构：\`${input.abi}\`
- 包名：\`com.t3tools.t3code.dev\`（可在「设置 → 关于 → 更新」直接应用内覆盖安装）
- versionCode：${input.manifest.versionCode}
- SHA-256: ${input.manifest.apk.sha256}
- 签名证书 SHA-256：\`${input.manifest.certificateSha256}\`
`;
}

function defaultNotesBody(tag: string): string {
  const previous = run(
    "git",
    ["describe", "--tags", "--abbrev=0", "--match", "android-v*", "HEAD^"],
    {
      capture: true,
    },
  ).trim();
  const log = run(
    "git",
    [
      "log",
      // The fork's own line only: an upstream merge lists as one entry, not its commits.
      "--first-parent",
      "--format=- %s",
      `${previous}..HEAD`,
      "--",
      "apps/mobile",
      "packages/client-runtime",
      ".github/workflows/fork-android-release.yml",
    ],
    { capture: true },
  ).trim();
  return `### ${tag}\n${log || "- 无移动端改动"}`;
}

const appConfigVersion = (() => {
  const source = NodeFS.readFileSync(NodePath.join(MOBILE_DIR, "app.config.ts"), "utf8");
  return (
    /T3CODE_MOBILE_VERSION \?\? "(\d+\.\d+\.\d+)"/.exec(source)?.[1] ??
    fail("no version in app.config.ts")
  );
})();
const tag = options.tag ?? nextReleaseTag(appConfigVersion);
const versionCode = forkReleaseVersionCode(tag);
const abi = options.abi;
const outDir = NodePath.join(MOBILE_DIR, "build", "fork-release", tag);
NodeFS.mkdirSync(outDir, { recursive: true });
console.log(`release ${tag} (versionCode ${versionCode}, ${abi}) -> ${outDir}`);

const buildEnv: NodeJS.ProcessEnv = {
  ...process.env,
  APP_VARIANT: "development",
  EXPO_NO_GIT_STATUS: "1",
  T3CODE_MOBILE_UPDATES_ENABLED: "0",
  T3CODE_FORK_RELEASE_TAG: tag,
};

if (!options["skip-prebuild"]) {
  // As scripts/mobile-native-client.ts does: a clean prebuild keeps Gradle's and CMake's caches,
  // so only what changed rebuilds.
  const saved = NodePath.join(MOBILE_DIR, ".android-cache");
  const caches = [".gradle", "app/.cxx"];
  const move = (from: string, to: string) => {
    for (const cache of caches) {
      const source = NodePath.join(from, cache);
      const target = NodePath.join(to, cache);
      if (!NodeFS.existsSync(source) || NodeFS.existsSync(target)) continue;
      NodeFS.mkdirSync(NodePath.dirname(target), { recursive: true });
      NodeFS.renameSync(source, target);
    }
  };
  NodeFS.rmSync(saved, { recursive: true, force: true });
  move(ANDROID_DIR, saved);
  try {
    run(
      process.execPath,
      [
        NodePath.join(MOBILE_DIR, "node_modules/expo/bin/cli"),
        "prebuild",
        "--clean",
        "--platform",
        "android",
        "--no-install",
      ],
      { cwd: MOBILE_DIR, env: buildEnv },
    );
  } finally {
    move(saved, ANDROID_DIR);
    NodeFS.rmSync(saved, { recursive: true, force: true });
  }
}

const unsignedApk = NodePath.join(ANDROID_DIR, "app/build/outputs/apk/release/app-release.apk");
if (!options["skip-build"]) {
  const initScript = process.env.T3CODE_GRADLE_INIT_SCRIPT;
  run(
    NodePath.join(ANDROID_DIR, WINDOWS ? "gradlew.bat" : "gradlew"),
    [
      "app:assembleRelease",
      `-PreactNativeArchitectures=${abi}`,
      "--console=plain",
      ...(initScript ? ["--init-script", initScript] : []),
    ],
    { cwd: ANDROID_DIR, env: buildEnv },
  );
}
if (!NodeFS.existsSync(unsignedApk)) fail(`no APK at ${unsignedApk}`);

const tools = buildTools();
const store = requireEnv("T3CODE_ANDROID_SIGNING_STORE");
const alias = requireEnv("T3CODE_ANDROID_SIGNING_KEY_ALIAS");
requireEnv("T3CODE_ANDROID_SIGNING_STORE_PASSWORD");
const keyPasswordEnv = process.env.T3CODE_ANDROID_SIGNING_KEY_PASSWORD
  ? "T3CODE_ANDROID_SIGNING_KEY_PASSWORD"
  : "T3CODE_ANDROID_SIGNING_STORE_PASSWORD";
const lineage = process.env.T3CODE_ANDROID_SIGNING_LINEAGE?.trim();
const apkName = `t3code-android-${abi}-${tag.replace(/^android-v[\d.]+-/, "")}.apk`;
const signedApk = NodePath.join(outDir, apkName);
const releaseSigner = [
  "--ks",
  store,
  "--ks-key-alias",
  alias,
  "--ks-pass",
  "env:T3CODE_ANDROID_SIGNING_STORE_PASSWORD",
  "--key-pass",
  `env:${keyPasswordEnv}`,
];
// With a lineage, the key it rotated from signs first (v1/v2, which cannot rotate) and the
// release key signs v3 with the lineage, so installs signed by the old key update in place.
const signers = lineage
  ? [
      "--lineage",
      lineage,
      "--rotation-min-sdk-version",
      ROTATION_MIN_SDK,
      "--ks",
      process.env.T3CODE_ANDROID_SIGNING_OLD_STORE ??
        NodePath.join(ANDROID_DIR, "app/debug.keystore"),
      "--ks-key-alias",
      process.env.T3CODE_ANDROID_SIGNING_OLD_ALIAS ?? "androiddebugkey",
      "--ks-pass",
      `pass:${process.env.T3CODE_ANDROID_SIGNING_OLD_PASSWORD ?? "android"}`,
      "--next-signer",
      ...releaseSigner,
    ]
  : releaseSigner;
run(tools.apksigner, [
  "sign",
  "--v4-signing-enabled",
  "false",
  ...signers,
  "--out",
  signedApk,
  unsignedApk,
]);

const certificate = certificateSha256(store, alias, "T3CODE_ANDROID_SIGNING_STORE_PASSWORD");
const verify = run(tools.apksigner, ["verify", "--print-certs", "--verbose", signedApk], {
  capture: true,
});
if (!verify.toLowerCase().includes(certificate)) {
  fail(`apksigner does not report the release certificate ${certificate}\n${verify}`);
}
const badging = run(tools.aapt2, ["dump", "badging", signedApk], { capture: true });
if (!badging.includes(`versionCode='${versionCode}'`)) {
  fail(`APK versionCode is not ${versionCode}: ${badging.split("\n")[0]}`);
}

const apkBytes = NodeFS.readFileSync(signedApk);
const manifest = parseForkReleaseManifest({
  tag,
  versionCode,
  apk: {
    name: apkName,
    size: apkBytes.length,
    sha256: sha256(apkBytes),
    url: `https://github.com/${options.repo}/releases/download/${tag}/${apkName}`,
  },
  certificateSha256: certificate,
});
const manifestPath = NodePath.join(outDir, FORK_RELEASE_MANIFEST_NAME);
NodeFS.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
const notesPath = NodePath.join(outDir, "notes.md");
const body = options.notes ? NodeFS.readFileSync(options.notes, "utf8") : defaultNotesBody(tag);
NodeFS.writeFileSync(notesPath, releaseNotes({ body, manifest, abi }));
console.log(`signed ${signedApk}\n  sha256 ${manifest.apk.sha256}\n  certificate ${certificate}`);

if (options.publish) {
  const head = run("git", ["rev-parse", "HEAD"], { capture: true }).trim();
  run("git", ["fetch", "--quiet", "origin"]);
  const containing = run("git", ["branch", "--remotes", "--contains", head], { capture: true });
  if (!containing.includes("origin/")) fail(`${head} is not pushed to origin; push it first`);
  const parsed = parseForkReleaseTag(tag)!;
  const date = `${parsed.date.slice(0, 4)}-${parsed.date.slice(4, 6)}-${parsed.date.slice(6)}`;
  run("gh", [
    "release",
    "create",
    tag,
    signedApk,
    manifestPath,
    "--repo",
    options.repo,
    "--target",
    head,
    "--title",
    `T3 Code Android (${abi}) ${date} r${parsed.sequence}`,
    "--notes-file",
    notesPath,
    "--latest",
  ]);
  console.log(`published ${tag}`);
}
