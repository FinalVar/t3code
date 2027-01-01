import type { AssetUrlState as SharedAssetUrlState } from "@t3tools/client-runtime/state/assets";
import type { AssetResource } from "@t3tools/contracts/assets";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Atom from "effect/reactivity/Atom";

import { assetImageCacheKey } from "@t3tools/client-runtime/state/asset-image-cache-key";
import type * as MobileDatabase from "../persistence/mobile-database";

type SignedAssetUrl = Extract<SharedAssetUrlState, { readonly _tag: "Success" }>;

const CACHE_KIND = "asset-url";
const CACHE_SCHEMA_VERSION = 1;

const StoredAssetUrl = Schema.Struct({
  url: Schema.String,
  expiresAt: Schema.Number,
  fileRevision: Schema.optionalKey(Schema.String),
  imageDimensions: Schema.optionalKey(
    Schema.Struct({ width: Schema.Number, height: Schema.Number }),
  ),
});
const decodeStored = Schema.decodeUnknownEffect(Schema.fromJsonString(StoredAssetUrl));

let database: MobileDatabase.MobileDatabase["Service"] | undefined;

const isInImageCache = async (cacheKey: string) => {
  const { Image } = await import("expo-image");
  return (await Image.getCachePathAsync(cacheKey).catch(() => null)) !== null;
};
let isDownloaded = isInImageCache;

export function attachRememberedAssetUrlDatabase(
  service: MobileDatabase.MobileDatabase["Service"],
  imageIsDownloaded = isInImageCache,
) {
  database = service;
  isDownloaded = imageIsDownloaded;
}

const remembered = new Map<string, SignedAssetUrl>();

const rememberedKey = (environmentId: EnvironmentId, resource: AssetResource) =>
  JSON.stringify([environmentId, resource]);
const parseRememberedKey = (key: string) =>
  JSON.parse(key) as readonly [EnvironmentId, AssetResource];
const storedKey = (resource: AssetResource) => JSON.stringify(resource);

// An SVG is parsed from a fetch of its URL, not shown from the image cache.
const isImageCached = (resource: AssetResource) =>
  !("path" in resource && typeof resource.path === "string" && /\.svg$/i.test(resource.path));

/** Keeps what the host signed for an image, which is what finds the image in the cache later. */
export function rememberAssetUrl(
  environmentId: EnvironmentId,
  resource: AssetResource,
  signed: SignedAssetUrl,
): void {
  if (!isImageCached(resource)) return;
  const key = rememberedKey(environmentId, resource);
  if (remembered.get(key)?.url === signed.url) return;
  remembered.set(key, signed);
  if (!database) return;
  const { url, expiresAt, fileRevision, imageDimensions } = signed;
  void Effect.runPromise(
    database
      .saveCache(
        environmentId,
        CACHE_KIND,
        storedKey(resource),
        CACHE_SCHEMA_VERSION,
        JSON.stringify({ url, expiresAt, fileRevision, imageDimensions }),
      )
      .pipe(Effect.ignore),
  );
}

/** The file revision last signed for an image, for a viewer opened before the host answers. */
export function rememberedFileRevision(
  environmentId: EnvironmentId,
  resource: AssetResource,
): string | undefined {
  return remembered.get(rememberedKey(environmentId, resource))?.fileRevision;
}

const loadRemembered = Effect.fn("rememberedAssetUrl.load")(function* (key: string) {
  const [environmentId, resource] = parseRememberedKey(key);
  if (!isImageCached(resource)) return null;
  let signed = remembered.get(key);
  if (signed === undefined && database) {
    const stored = yield* database.loadCache(environmentId, CACHE_KIND, storedKey(resource)).pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.succeed(null), onSome: decodeStored })),
      Effect.orElseSucceed(() => null),
    );
    if (stored !== null) {
      signed = { _tag: "Success", ...stored };
      remembered.set(key, signed);
    }
  }
  if (signed === undefined) return null;
  // The URL may have expired, so it only stands in for a file that needs no download.
  const cacheKey = assetImageCacheKey(environmentId, resource, signed.fileRevision) ?? signed.url;
  return (yield* Effect.promise(() => isDownloaded(cacheKey))) ? signed : null;
});

const rememberedAssetUrlFamily = Atom.family((key: string) =>
  Atom.make(loadRemembered(key)).pipe(
    // A row that comes back later must look again: the image may have loaded since.
    Atom.setIdleTTL(0),
    Atom.withLabel("remembered-asset-url"),
  ),
);

/** The last signed URL of an image already on this device, or null when it has to be fetched. */
export function rememberedAssetUrlAtom(environmentId: EnvironmentId, resource: AssetResource) {
  return rememberedAssetUrlFamily(rememberedKey(environmentId, resource));
}
