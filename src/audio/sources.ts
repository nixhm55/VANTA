import type { Track } from '../types/music';
import type { VoidAudioMetadata, VoidPickedFile, VoidPickFilesOptions } from '../types/voidAudio';
import { probeBrowserFileMetadata } from './binaryMetadataParser';
import {
  ACCEPTED_AUDIO_EXTENSIONS,
  classifyAudioTrack,
  getBaseName,
  getExtension,
  isJunkOrUnsupportedFile,
  stripExtension,
} from './formatClassifier';
import { getOrCreatePreviewCover, resolveNativeCoverUrl } from './coverCache';

export interface TrackImportSummary {
  tracks: Track[];
  skippedCount: number;
}

/**
 * Modular source provider contract.
 * Phase 1 implements LocalTrackSource (native VOID-ENGINE paths + browser File fallback).
 * Phase 2 can implement R2SampleSource and GoogleDriveVaudSource with the same shape.
 */
export interface TrackSourceProvider {
  readonly id: string;
  readonly label: string;
  pickNativeTracks?(options?: VoidPickFilesOptions): Promise<TrackImportSummary>;
  importFromPaths(paths: string[]): Promise<TrackImportSummary>;
  importFromBrowserFiles(files: FileList | File[]): Promise<TrackImportSummary>;
}

function makeTrackId(seed: string): string {
  return `${seed}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Normalizes a local OS path: strips surrounding quotes, strips file:// prefix,
 * and safely percent-decodes %20 / Unicode sequences.
 */
export function normalizeLocalPath(raw: string): string {
  let clean = raw.trim().replace(/^['"]|['"]$/g, '');
  if (clean.toLowerCase().startsWith('file://')) {
    clean = clean.slice(7);
    // Windows file:///C:/... -> C:/...
    if (/^\/[A-Za-z]:/.test(clean)) {
      clean = clean.slice(1);
    }
    try {
      clean = decodeURIComponent(clean);
    } catch {
      // Keep as-is if malformed percent encoding
    }
  }
  return clean;
}

export function isAbsoluteOsPath(path: string): boolean {
  if (!path || path.startsWith('blob:') || path.startsWith('http://') || path.startsWith('https://')) {
    return false;
  }
  // POSIX absolute (/Users/...) or Windows absolute (C:\... or C:/... or \\server\...)
  return path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith('\\\\');
}

/**
 * Fallback display title only when embedded title tag is missing.
 * Strips leading track numbers (e.g. "01 - " or "01. ") without inventing an artist.
 */
function fallbackTitleFromFileName(fileName: string): string {
  const clean = stripExtension(fileName)
    .replace(/^\d{1,3}\s*[-._)]\s*/, '')
    .replace(/_/g, ' ')
    .trim();
  return clean || stripExtension(fileName) || 'Untitled';
}

async function probeBrowserAudioDuration(objectUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = 'metadata';
    const cleanup = () => {
      audio.removeAttribute('src');
      audio.load();
    };
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      cleanup();
      resolve(dur);
    };
    audio.onerror = () => {
      cleanup();
      resolve(0);
    };
    audio.src = objectUrl;
  });
}

async function buildTrackFromNativePath(
  rawPath: string,
  sizeHint?: number
): Promise<Track | null> {
  const normalizedPath = normalizeLocalPath(rawPath);
  if (!normalizedPath || !isAbsoluteOsPath(normalizedPath)) return null;
  if (isJunkOrUnsupportedFile(normalizedPath, sizeHint)) return null;

  const fileName = getBaseName(normalizedPath);
  const ext = getExtension(fileName);
  let meta: VoidAudioMetadata | undefined;

  if (window.voidAudio?.probeMetadata) {
    try {
      meta = await window.voidAudio.probeMetadata({
        source: normalizedPath,
        extractCover: true,
      });
    } catch {
      meta = undefined;
    }
  }

  const classification = classifyAudioTrack(normalizedPath, meta);
  const id = makeTrackId(fileName);

  const coverFullSource = resolveNativeCoverUrl(meta?.coverDataUrl ?? meta?.coverPath);
  const coverPreviewUrl = await getOrCreatePreviewCover(
    id,
    meta?.coverPreviewDataUrl,
    coverFullSource
  );

  return {
    id,
    title: meta?.title?.trim() || fallbackTitleFromFileName(fileName),
    artist: meta?.artist?.trim() || '',
    album: meta?.album?.trim() || '',
    fileName,
    extension: `.${ext}`,
    fileSize: meta?.fileSize ?? sizeHint,
    duration: meta?.duration ?? 0,
    tier: classification.tier,
    badge: classification.badge,
    codec: classification.codec,
    sampleRate: meta?.sampleRate,
    bitDepth: meta?.bitDepth,
    channels: meta?.channels,
    dsdRate: classification.dsdRate,
    isAtmos: classification.isAtmos,
    atmosObjects: meta?.atmosObjects,
    source: {
      kind: 'native-path',
      path: normalizedPath,
    },
    coverPreviewUrl,
    coverFullSource,
    lyricsRaw: meta?.lyrics,
    addedAt: Date.now(),
  };
}

async function buildTrackFromBrowserFile(file: File): Promise<Track | null> {
  if (isJunkOrUnsupportedFile(file.name, file.size)) {
    return null;
  }

  const ext = getExtension(file.name);
  const objectUrl = URL.createObjectURL(file);
  const id = makeTrackId(file.name);

  // Inspect real binary container headers & embedded tags (DSF/DFF/M4A/FLAC/WAV/MP3)
  const meta = await probeBrowserFileMetadata(file);
  const classification = classifyAudioTrack(file.name, meta);

  let duration = meta.duration ?? 0;
  if (duration <= 0 && classification.tier !== 'dsd') {
    duration = await probeBrowserAudioDuration(objectUrl);
  }

  const coverFullSource = meta.coverDataUrl;
  const coverPreviewUrl = coverFullSource
    ? await getOrCreatePreviewCover(id, undefined, coverFullSource)
    : undefined;

  return {
    id,
    title: meta.title?.trim() || fallbackTitleFromFileName(file.name),
    artist: meta.artist?.trim() || '',
    album: meta.album?.trim() || '',
    fileName: file.name,
    extension: `.${ext}`,
    fileSize: file.size,
    duration,
    tier: classification.tier,
    badge: classification.badge,
    codec: classification.codec,
    sampleRate: meta.sampleRate,
    bitDepth: meta.bitDepth,
    channels: meta.channels,
    dsdRate: classification.dsdRate,
    isAtmos: classification.isAtmos,
    atmosObjects: meta.atmosObjects,
    source: {
      kind: 'browser-file',
      file,
      objectUrl,
    },
    coverPreviewUrl,
    coverFullSource,
    lyricsRaw: meta.lyrics,
    addedAt: Date.now(),
  };
}

export function hasNativeFilePicker(): boolean {
  return Boolean(
    typeof window.voidAudio?.pickFiles === 'function' ||
      (window.voidFilesystem &&
        (typeof window.voidFilesystem.openAudioDialog === 'function' ||
          typeof window.voidFilesystem.openFileDialog === 'function'))
  );
}

export const localTrackSource: TrackSourceProvider = {
  id: 'local',
  label: 'Local Audio Files',

  async pickNativeTracks(options?: VoidPickFilesOptions): Promise<TrackImportSummary> {
    // 1. Prefer window.voidAudio.pickFiles (VOID-ENGINE max native picker)
    if (typeof window.voidAudio?.pickFiles === 'function') {
      const pickedPaths = await window.voidAudio.pickFiles({
        multiple: options?.multiple ?? true,
        directories: options?.directories ?? false,
        extensions: options?.extensions ?? [...ACCEPTED_AUDIO_EXTENSIONS],
      });

      if (!Array.isArray(pickedPaths) || pickedPaths.length === 0) {
        return { tracks: [], skippedCount: 0 };
      }

      return this.importFromPaths(pickedPaths);
    }

    // 2. Fallback to window.voidFilesystem if injected
    const fs = window.voidFilesystem;
    if (!fs) return { tracks: [], skippedCount: 0 };

    let picked: Array<string | VoidPickedFile> | null = null;
    if (typeof fs.openAudioDialog === 'function') {
      picked = await fs.openAudioDialog({
        multiple: options?.multiple ?? true,
        extensions: options?.extensions ?? [...ACCEPTED_AUDIO_EXTENSIONS],
      });
    } else if (typeof fs.openFileDialog === 'function') {
      picked = await fs.openFileDialog({
        multiple: options?.multiple ?? true,
        filters: [{ name: 'Audiophile & Standard Audio', extensions: [...ACCEPTED_AUDIO_EXTENSIONS] }],
      });
    }

    if (!picked || picked.length === 0) {
      return { tracks: [], skippedCount: 0 };
    }

    const tracks: Track[] = [];
    let skippedCount = 0;

    for (const item of picked) {
      const path = typeof item === 'string' ? item : item.path;
      const size = typeof item === 'string' ? undefined : item.size;
      const track = await buildTrackFromNativePath(path, size);
      if (track) tracks.push(track);
      else skippedCount += 1;
    }

    return { tracks, skippedCount };
  },

  async importFromPaths(paths: string[]): Promise<TrackImportSummary> {
    const tracks: Track[] = [];
    let skippedCount = 0;

    for (const rawPath of paths) {
      const clean = normalizeLocalPath(rawPath);
      if (!clean) continue;
      const track = await buildTrackFromNativePath(clean);
      if (track) tracks.push(track);
      else skippedCount += 1;
    }

    return { tracks, skippedCount };
  },

  async importFromBrowserFiles(files: FileList | File[]): Promise<TrackImportSummary> {
    const list = Array.from(files);
    const tracks: Track[] = [];
    let skippedCount = 0;

    for (const file of list) {
      const track = await buildTrackFromBrowserFile(file);
      if (track) tracks.push(track);
      else skippedCount += 1;
    }

    return { tracks, skippedCount };
  },
};
