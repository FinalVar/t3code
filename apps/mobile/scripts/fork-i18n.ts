#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - A one-shot maintenance script; synchronous Node APIs keep it small.
// Lists the fork's own UI strings and which locales still lack them in src/i18n/fork-translations.json.
// The committed catalogs stay exactly upstream's: this runs `gt generate`, reads what it adds to
// en.json, then puts every catalog back. `--prune` drops fork translations whose string is gone.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const MOBILE_DIR = NodePath.resolve(import.meta.dirname, "..");
const CATALOG_DIR = NodePath.join(MOBILE_DIR, "src/i18n/translations");
const EN_PATH = NodePath.join(CATALOG_DIR, "en.json");
const FORK_PATH = NodePath.join(MOBILE_DIR, "src/i18n/fork-translations.json");
const LOCALES = (
  JSON.parse(NodeFS.readFileSync(NodePath.join(MOBILE_DIR, "gt.config.json"), "utf8")) as {
    readonly locales: readonly string[];
  }
).locales;

type Catalog = Record<string, unknown>;

// gt generate also drops keys from the locale catalogs, so all of them go back afterwards.
const committed = new Map(
  NodeFS.readdirSync(CATALOG_DIR).map((name) => {
    const path = NodePath.join(CATALOG_DIR, name);
    return [path, NodeFS.readFileSync(path, "utf8")] as const;
  }),
);
const upstreamEn = committed.get(EN_PATH)!;
let generated: Catalog;
try {
  const result = NodeChildProcess.spawnSync(
    process.execPath,
    ["node_modules/gt/bin/main.js", "generate"],
    { cwd: MOBILE_DIR, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(`gt generate failed\n${result.stdout}${result.stderr}`);
  generated = JSON.parse(NodeFS.readFileSync(EN_PATH, "utf8")) as Catalog;
} finally {
  for (const [path, text] of committed) NodeFS.writeFileSync(path, text);
}

const upstream = JSON.parse(upstreamEn) as Catalog;
const forkKeys = Object.keys(generated).filter((key) => !(key in upstream));
const fork = JSON.parse(NodeFS.readFileSync(FORK_PATH, "utf8")) as Record<string, Catalog>;

let missing = 0;
for (const key of forkKeys) {
  const lacking = LOCALES.filter((locale) => fork[locale]?.[key] === undefined);
  if (lacking.length === 0) continue;
  missing += lacking.length;
  console.log(`${key} ${JSON.stringify(generated[key])}\n  missing: ${lacking.join(", ")}`);
}

const stale = Object.values(fork).flatMap((catalog) =>
  Object.keys(catalog).filter((key) => !forkKeys.includes(key)),
);
if (process.argv.includes("--prune") && stale.length > 0) {
  for (const catalog of Object.values(fork)) {
    for (const key of Object.keys(catalog)) if (!forkKeys.includes(key)) delete catalog[key];
  }
  NodeFS.writeFileSync(FORK_PATH, `${JSON.stringify(fork, null, 2)}\n`);
  console.log(`pruned ${new Set(stale).size} keys no longer in the source`);
} else if (stale.length > 0) {
  console.log(`${new Set(stale).size} fork keys are no longer in the source (run with --prune)`);
}
console.log(`${forkKeys.length} fork strings, ${missing} missing translations`);
process.exitCode = missing > 0 ? 1 : 0;
