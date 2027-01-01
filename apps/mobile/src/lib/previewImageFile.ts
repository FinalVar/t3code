import { Image } from "expo-image";

import type { FilePreviewItem } from "../components/ui/FilePreviewModal.types";
import { signedAssetFileRevision } from "../state/assets";
import { assetImageCacheKey } from "@t3tools/client-runtime/state/asset-image-cache-key";

const DOWNLOAD_RETRY_DELAYS_MS: readonly number[] = [500, 2_000];

const fileUri = (path: string) => (path.startsWith("file:") ? path : `file://${path}`);

// React Native's viewer cannot decode SVG, and the cached copy has no extension to say it is one.
const isSvg = (item: FilePreviewItem) =>
  "resource" in item &&
  (("path" in item.resource &&
    typeof item.resource.path === "string" &&
    /\.svg$/i.test(item.resource.path)) ||
    ("mimeType" in item.resource && item.resource.mimeType === "image/svg+xml") ||
    ("url" in item.resource && /\.svg(?:[?#]|$)/i.test(item.resource.url)));

const itemCacheKey = (item: FilePreviewItem) =>
  "resource" in item
    ? assetImageCacheKey(
        item.environmentId,
        item.resource,
        signedAssetFileRevision(item.environmentId, item.resource),
      )
    : undefined;

async function cachedFile(cacheKey: string): Promise<string | null> {
  const path = await Image.getCachePathAsync(cacheKey).catch(() => null);
  return path === null ? null : fileUri(path);
}

/**
 * The copy of a chat image expo-image already holds. The full-screen viewer has its own cache keyed
 * by signed URL, and every opening signs a new one, so it would download the image each time.
 */
export async function cachedPreviewImage(item: FilePreviewItem): Promise<string | null> {
  const cacheKey = isSvg(item) ? undefined : itemCacheKey(item);
  return cacheKey === undefined ? null : cachedFile(cacheKey);
}

/**
 * Fetches an image before the viewer shows it, since the viewer neither retries nor reports one it
 * could not load. Null when it never arrived.
 */
export async function downloadPreviewImage(
  item: FilePreviewItem,
  url: string,
  signal: AbortSignal,
): Promise<string | null> {
  if (isSvg(item) || !/^https?:/i.test(url)) return url;
  const cacheKey = itemCacheKey(item) ?? url;
  for (let attempt = 0; ; attempt += 1) {
    signal.throwIfAborted();
    // Stores the whole file on disk while decoding only a thumbnail of it.
    const image = await Image.loadAsync(
      { uri: url, cacheKey },
      { maxWidth: 64, maxHeight: 64 },
    ).catch(() => null);
    if (image !== null) {
      image.release();
      return (await cachedFile(cacheKey)) ?? url;
    }
    const delay = DOWNLOAD_RETRY_DELAYS_MS[attempt];
    if (delay === undefined) return null;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
