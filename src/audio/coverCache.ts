/**
 * Two-stage progressive cover art loader & local cache.
 * Stage 1: Lightweight downscaled WebP preview for track lists (zero scroll lag).
 * Stage 2: Serialized one-by-one background high-res loader backed by Cache API
 *          (with in-memory LRU fallback) so playback is never blocked.
 */

const CACHE_NAME = 'vanta-cover-art-v1';
const memoryPreviewCache = new Map<string, string>();
const memoryFullCache = new Map<string, string>();

let bgQueue: Promise<void> = Promise.resolve();

function buildCacheKey(trackId: string, stage: 'preview' | 'full'): string {
  return `https://vanta.local/covers/${encodeURIComponent(trackId)}/${stage}`;
}

export function resolveNativeCoverUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  ) {
    return trimmed;
  }
  if (window.voidFilesystem?.getFileUrl) {
    return window.voidFilesystem.getFileUrl(trimmed);
  }
  return trimmed.startsWith('file://') ? trimmed : `file://${trimmed}`;
}

async function downscaleToWebpDataUrl(sourceUrl: string, maxDim = 96): Promise<string | undefined> {
  try {
    const img = new Image();
    if (!sourceUrl.startsWith('data:') && !sourceUrl.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = sourceUrl;
    });

    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim)
    );
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, width, height);

    try {
      const webp = canvas.toDataURL('image/webp', 0.72);
      if (webp.startsWith('data:image/webp')) return webp;
    } catch {
      // Fall through to JPEG
    }

    try {
      const jpeg = canvas.toDataURL('image/jpeg', 0.75);
      if (jpeg.startsWith('data:image/jpeg')) return jpeg;
    } catch {
      // Fall through to undefined so caller uses original data URL
    }

    return undefined;
  } catch {
    return undefined;
  }
}

async function readFromCacheStorage(key: string): Promise<string | undefined> {
  if (typeof caches === 'undefined') return undefined;
  try {
    const cache = await caches.open(CACHE_NAME);
    const match = await cache.match(key);
    if (!match) return undefined;
    const blob = await match.blob();
    return URL.createObjectURL(blob);
  } catch {
    return undefined;
  }
}

async function writeToCacheStorage(key: string, sourceUrl: string): Promise<string | undefined> {
  // Never pass file:// or inline data: URLs through fetch() + Cache API in WKWebView
  if (sourceUrl.startsWith('data:') || sourceUrl.startsWith('file://')) {
    return sourceUrl;
  }
  if (typeof caches === 'undefined') return sourceUrl;
  try {
    const response = await fetch(sourceUrl);
    if (!response.ok) return sourceUrl;
    const cloned = response.clone();
    const cache = await caches.open(CACHE_NAME);
    await cache.put(key, cloned);
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  } catch {
    return sourceUrl;
  }
}

/**
 * Returns a lightweight downscaled preview URL immediately if cached,
 * or creates one asynchronously from the raw cover source.
 * If the source is a data:image/... URL and downscaling fails, falls back immediately
 * to the original data URL.
 */
export async function getOrCreatePreviewCover(
  trackId: string,
  previewSource?: string,
  fullSource?: string
): Promise<string | undefined> {
  const cached = memoryPreviewCache.get(trackId);
  if (cached) return cached;

  const resolvedPreview = resolveNativeCoverUrl(previewSource);
  if (resolvedPreview) {
    // If native already provided a compact data:image/... thumbnail, render it directly
    memoryPreviewCache.set(trackId, resolvedPreview);
    return resolvedPreview;
  }

  const cacheKey = buildCacheKey(trackId, 'preview');
  const stored = await readFromCacheStorage(cacheKey);
  if (stored) {
    memoryPreviewCache.set(trackId, stored);
    return stored;
  }

  const resolvedFull = resolveNativeCoverUrl(fullSource);
  if (!resolvedFull) return undefined;

  const downscaled = await downscaleToWebpDataUrl(resolvedFull, 96);
  const finalPreview = downscaled ?? resolvedFull;
  memoryPreviewCache.set(trackId, finalPreview);
  if (downscaled && !downscaled.startsWith('data:')) {
    void writeToCacheStorage(cacheKey, downscaled);
  }
  return finalPreview;
}

/**
 * Enqueues a single high-res cover fetch & local cache operation on a serialized
 * background queue so covers load cleanly one-by-one without blocking audio playback.
 */
export function queueHighResCoverLoad(
  trackId: string,
  fullSource?: string
): Promise<string | undefined> {
  const cached = memoryFullCache.get(trackId);
  if (cached) return Promise.resolve(cached);

  const resolvedFull = resolveNativeCoverUrl(fullSource);
  if (!resolvedFull) return Promise.resolve(undefined);

  // Inline data:image/... URLs are already in memory; return directly without Cache API fetch
  if (resolvedFull.startsWith('data:')) {
    memoryFullCache.set(trackId, resolvedFull);
    return Promise.resolve(resolvedFull);
  }

  const task = bgQueue.then(async () => {
    const existing = memoryFullCache.get(trackId);
    if (existing) return existing;

    const cacheKey = buildCacheKey(trackId, 'full');
    const stored = await readFromCacheStorage(cacheKey);
    if (stored) {
      memoryFullCache.set(trackId, stored);
      return stored;
    }

    const cachedUrl = (await writeToCacheStorage(cacheKey, resolvedFull)) ?? resolvedFull;
    memoryFullCache.set(trackId, cachedUrl);
    return cachedUrl;
  });

  // Keep queue chain alive even if an individual image fails
  bgQueue = task.then(
    () => undefined,
    () => undefined
  );

  return task;
}
