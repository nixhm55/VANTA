import type { FormatBadgeLabel, FormatTier, Track } from '../types/music';
import { classifyAudioTrack, getBaseName, getExtension } from './formatClassifier';
import { isAbsoluteOsPath, normalizeLocalPath } from './sources';

const IDB_NAME = 'vanta_music_library_v1';
const IDB_VERSION = 1;
const IDB_STORE = 'library_state';
const IDB_KEY = 'session_v1';

// Never persist huge full-resolution base64 covers — keep only small thumbnail data URLs
const MAX_COVER_THUMB_CHARS = 64_000;

export interface PersistedTrackRecord {
  id: string;
  path?: string;
  remoteUrl?: string;
  remoteKey?: string;
  title: string;
  artist: string;
  album: string;
  fileName: string;
  extension: string;
  fileSize?: number;
  duration: number;
  format: FormatTier;
  badge: FormatBadgeLabel;
  codecBadge: string;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  dsdRate?: number;
  isAtmos?: boolean;
  atmosObjects?: number;
  coverThumbDataUrl?: string;
  lyricsRaw?: string;
  addedAt: number;
  /** Stored only in browser IndexedDB (never serialized to native JSON) */
  browserFile?: File;
}

export interface PersistedLibraryPayload {
  version: 1;
  savedAt: number;
  activeTrackId: string | null;
  tracks: PersistedTrackRecord[];
}

export interface LoadedLibrarySession {
  tracks: Track[];
  activeTrackId: string | null;
}

function sanitizeCoverThumb(url: string | undefined): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed.startsWith('data:image/')) return undefined;
  if (trimmed.length > MAX_COVER_THUMB_CHARS) return undefined;
  return trimmed;
}

function serializeTrack(track: Track, includeBrowserFile: boolean): PersistedTrackRecord | null {
  const coverThumbDataUrl = sanitizeCoverThumb(track.coverPreviewUrl);

  const base: PersistedTrackRecord = {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    fileName: track.fileName,
    extension: track.extension,
    fileSize: track.fileSize,
    duration: Number.isFinite(track.duration) ? track.duration : 0,
    format: track.tier,
    badge: track.badge,
    codecBadge: track.codec,
    sampleRate: track.sampleRate,
    bitDepth: track.bitDepth,
    channels: track.channels,
    dsdRate: track.dsdRate,
    isAtmos: track.isAtmos,
    atmosObjects: track.atmosObjects,
    coverThumbDataUrl,
    lyricsRaw: track.lyricsRaw,
    addedAt: track.addedAt,
  };

  if (track.source.kind === 'native-path') {
    const cleanPath = normalizeLocalPath(track.source.path);
    if (!isAbsoluteOsPath(cleanPath)) return null;
    return { ...base, path: cleanPath };
  }

  if (track.source.kind === 'remote-r2') {
    return {
      ...base,
      remoteUrl: track.source.url,
      remoteKey: track.source.key,
    };
  }

  if (track.source.kind === 'browser-file' && includeBrowserFile) {
    return {
      ...base,
      browserFile: track.source.file,
    };
  }

  return null;
}

function deserializeTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<PersistedTrackRecord> & {
    tier?: FormatTier;
    codec?: string;
    coverPreviewUrl?: string;
  };

  let source: Track['source'] | null = null;
  let fallbackName = rec.fileName || 'Untitled';

  if (typeof rec.path === 'string' && isAbsoluteOsPath(normalizeLocalPath(rec.path))) {
    const cleanPath = normalizeLocalPath(rec.path);
    source = { kind: 'native-path', path: cleanPath };
    fallbackName = rec.fileName || getBaseName(cleanPath);
  } else if (typeof rec.remoteUrl === 'string' && rec.remoteUrl.trim()) {
    source = {
      kind: 'remote-r2',
      url: rec.remoteUrl.trim(),
      key: rec.remoteKey || rec.id || fallbackName,
    };
  } else if (rec.browserFile instanceof File) {
    source = {
      kind: 'browser-file',
      file: rec.browserFile,
      objectUrl: URL.createObjectURL(rec.browserFile),
    };
    fallbackName = rec.fileName || rec.browserFile.name;
  }

  if (!source) return null;

  const ext = rec.extension
    ? rec.extension.startsWith('.')
      ? rec.extension
      : `.${rec.extension}`
    : `.${getExtension(fallbackName)}`;

  const fallbackClass = classifyAudioTrack(fallbackName, {
    codec: rec.codecBadge ?? rec.codec,
    codecBadge: rec.codecBadge ?? rec.codec,
    sampleRate: rec.sampleRate,
    bitDepth: rec.bitDepth,
    dsdRate: rec.dsdRate,
    isAtmos: rec.isAtmos,
  });

  const coverThumb = sanitizeCoverThumb(rec.coverThumbDataUrl ?? rec.coverPreviewUrl);

  return {
    id:
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id
        : `restored-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title: typeof rec.title === 'string' && rec.title.trim() ? rec.title : fallbackName,
    artist: typeof rec.artist === 'string' ? rec.artist : '',
    album: typeof rec.album === 'string' ? rec.album : '',
    fileName: fallbackName,
    extension: ext,
    fileSize: typeof rec.fileSize === 'number' ? rec.fileSize : undefined,
    duration: typeof rec.duration === 'number' && Number.isFinite(rec.duration) ? rec.duration : 0,
    tier: rec.format ?? rec.tier ?? fallbackClass.tier,
    badge: rec.badge ?? fallbackClass.badge,
    codec: rec.codecBadge ?? rec.codec ?? fallbackClass.codec,
    sampleRate: typeof rec.sampleRate === 'number' ? rec.sampleRate : undefined,
    bitDepth: typeof rec.bitDepth === 'number' ? rec.bitDepth : undefined,
    channels: typeof rec.channels === 'number' ? rec.channels : undefined,
    dsdRate: typeof rec.dsdRate === 'number' ? rec.dsdRate : fallbackClass.dsdRate,
    isAtmos: typeof rec.isAtmos === 'boolean' ? rec.isAtmos : fallbackClass.isAtmos,
    atmosObjects: typeof rec.atmosObjects === 'number' ? rec.atmosObjects : undefined,
    source,
    coverPreviewUrl: coverThumb,
    // Keep coverFullSource undefined on persisted hydrate so we never duplicate large base64 strings
    coverFullSource: undefined,
    lyricsRaw: typeof rec.lyricsRaw === 'string' ? rec.lyricsRaw : undefined,
    addedAt: typeof rec.addedAt === 'number' ? rec.addedAt : Date.now(),
  };
}

function parseRawPayload(raw: unknown): LoadedLibrarySession {
  if (!raw) return { tracks: [], activeTrackId: null };

  let data: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { tracks: [], activeTrackId: null };
    try {
      data = JSON.parse(trimmed);
    } catch {
      return { tracks: [], activeTrackId: null };
    }
  }

  let rawTracks: unknown[] = [];
  let activeTrackId: string | null = null;

  if (Array.isArray(data)) {
    rawTracks = data;
  } else if (data && typeof data === 'object') {
    const obj = data as { tracks?: unknown; activeTrackId?: unknown };
    if (Array.isArray(obj.tracks)) {
      rawTracks = obj.tracks;
    }
    if (typeof obj.activeTrackId === 'string' && obj.activeTrackId.trim()) {
      activeTrackId = obj.activeTrackId;
    }
  }

  const tracks: Track[] = [];
  const seenIds = new Set<string>();
  const seenPaths = new Set<string>();

  for (const item of rawTracks) {
    const hydrated = deserializeTrack(item);
    if (!hydrated) continue;
    if (seenIds.has(hydrated.id)) continue;
    if (hydrated.source.kind === 'native-path') {
      if (seenPaths.has(hydrated.source.path)) continue;
      seenPaths.add(hydrated.source.path);
    }
    seenIds.add(hydrated.id);
    tracks.push(hydrated);
  }

  if (activeTrackId && !tracks.some((t) => t.id === activeTrackId)) {
    activeTrackId = null;
  }

  return { tracks, activeTrackId };
}

function openLibraryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbLoadLibrary(): Promise<LoadedLibrarySession> {
  const db = await openLibraryDb();
  if (!db) return { tracks: [], activeTrackId: null };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(parseRawPayload(req.result));
      };
      req.onerror = () => {
        db.close();
        resolve({ tracks: [], activeTrackId: null });
      };
    } catch {
      db.close();
      resolve({ tracks: [], activeTrackId: null });
    }
  });
}

async function idbSaveLibrary(payload: PersistedLibraryPayload): Promise<void> {
  const db = await openLibraryDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(payload, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function hasNativeLibraryBridge(): boolean {
  return Boolean(
    typeof window !== 'undefined' &&
      typeof window.voidAudio?.saveLibrary === 'function' &&
      typeof window.voidAudio?.loadLibrary === 'function'
  );
}

export async function loadPersistedLibrary(): Promise<LoadedLibrarySession> {
  if (hasNativeLibraryBridge()) {
    try {
      const raw = await window.voidAudio!.loadLibrary!();
      const parsed = parseRawPayload(raw);
      if (parsed.tracks.length > 0) {
        return parsed;
      }
      // Fall back to IndexedDB if native store is empty (e.g. first launch after upgrade)
      const idbSession = await idbLoadLibrary();
      if (idbSession.tracks.length > 0) {
        return idbSession;
      }
      return parsed;
    } catch (err) {
      console.error('[VANTA] window.voidAudio.loadLibrary failed:', err);
      return idbLoadLibrary();
    }
  }

  return idbLoadLibrary();
}

export async function savePersistedLibrary(
  tracks: Track[],
  activeTrackId: string | null
): Promise<void> {
  const useNative = hasNativeLibraryBridge();

  if (useNative) {
    const records = tracks
      .map((t) => serializeTrack(t, false))
      .filter((r): r is PersistedTrackRecord => r !== null);

    const payload: PersistedLibraryPayload = {
      version: 1,
      savedAt: Date.now(),
      activeTrackId: activeTrackId && records.some((r) => r.id === activeTrackId) ? activeTrackId : null,
      tracks: records,
    };

    try {
      await window.voidAudio!.saveLibrary!(payload);
    } catch (err) {
      console.error('[VANTA] window.voidAudio.saveLibrary failed:', err);
    }
    // Also mirror lightweight native records to IndexedDB as a resilient backup
    await idbSaveLibrary(payload);
    return;
  }

  // Browser-only mode: persist in IndexedDB (never localStorage)
  const records = tracks
    .map((t) => serializeTrack(t, true))
    .filter((r): r is PersistedTrackRecord => r !== null);

  const payload: PersistedLibraryPayload = {
    version: 1,
    savedAt: Date.now(),
    activeTrackId: activeTrackId && records.some((r) => r.id === activeTrackId) ? activeTrackId : null,
    tracks: records,
  };

  await idbSaveLibrary(payload);
}
