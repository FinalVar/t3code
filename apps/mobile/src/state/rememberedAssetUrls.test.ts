import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const environmentId = EnvironmentId.make("remembered-environment");
const file = {
  _tag: "media-file",
  threadId: ThreadId.make("remembered-thread"),
  path: "/repo/shot.png",
} as const;
const signed = {
  _tag: "Success",
  url: "https://host.test/api/assets/old-signature.png",
  expiresAt: 1,
  fileRevision: "revision-1",
  imageDimensions: { width: 40, height: 30 },
} as const;

const rows = new Map<string, string>();
const askedFor: string[] = [];
let downloaded = true;
const database = {
  loadCache: (_environment: string, _kind: string, key: string) =>
    Effect.succeed(Option.fromNullishOr(rows.get(key))),
  saveCache: (_environment: string, _kind: string, key: string, _version: number, row: string) =>
    Effect.sync(() => void rows.set(key, row)),
};

// A fresh module has nothing in memory, as after the app restarts.
async function restart() {
  vi.resetModules();
  const module = await import("./rememberedAssetUrls");
  module.attachRememberedAssetUrlDatabase(
    database as unknown as Parameters<typeof module.attachRememberedAssetUrlDatabase>[0],
    async (cacheKey) => {
      askedFor.push(cacheKey);
      return downloaded;
    },
  );
  const read = async (resource: Parameters<typeof module.rememberedAssetUrlAtom>[1]) => {
    const registry = AtomRegistry.make();
    const atom = module.rememberedAssetUrlAtom(environmentId, resource);
    const release = registry.mount(atom);
    await vi.waitFor(() => expect(AsyncResult.isSuccess(registry.get(atom))).toBe(true));
    const result = registry.get(atom);
    release();
    return AsyncResult.isSuccess(result) ? result.value : undefined;
  };
  return { ...module, read };
}

beforeEach(() => {
  rows.clear();
  askedFor.length = 0;
  downloaded = true;
});

it("finds a downloaded image again after a restart, before the host answers", async () => {
  (await restart()).rememberAssetUrl(environmentId, file, signed);
  const app = await restart();
  expect(app.rememberedFileRevision(environmentId, file)).toBeUndefined();
  expect(await app.read(file)).toEqual(signed);
  // The file's own revision names it in the cache; its expired URL does not.
  expect(askedFor).toEqual([expect.stringContaining("revision-1")]);
  expect(app.rememberedFileRevision(environmentId, file)).toBe("revision-1");
});

it("leaves an image that needs a download to the host's own URL", async () => {
  const app = await restart();
  app.rememberAssetUrl(environmentId, file, signed);
  downloaded = false;
  expect(await app.read(file)).toBeNull();
  expect(await app.read({ ...file, path: "/repo/unknown.png" })).toBeNull();
});

it("ignores SVGs and unreadable records", async () => {
  const app = await restart();
  const svg = { ...file, path: "/repo/chart.svg" };
  app.rememberAssetUrl(environmentId, svg, signed);
  expect(rows.size).toBe(0);
  rows.set(JSON.stringify(file), "{broken");
  expect(await app.read(file)).toBeNull();
});
