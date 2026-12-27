import type { Track } from '../types/music';
import type { VoidAudioMetadata, VoidPickedFile, VoidPickFilesOptions } from '../types/voidAudio';
import { probeBrowserFileMetadata } from './binaryMetadataParser';
import {
  ACCEPTED_AUDIO_EXTENSIONS,
  classifyAudioTrack,
  getBaseName,
  getExtension,
  isSupportedAudioFile,
  stripExtension,
} from './formatClassifier';
import { getOrCreatePreviewCover, resolveNativeCoverUrl } from './coverCache';

export interface TrackImportSummary {
  tracks: Track[];
  skippedCount: number;
  errors: string[];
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
  pickNativeFolders?(options?: VoidPickFilesOptions): Promise<TrackImportSummary>;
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

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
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

function extractMetadataCoverSources(meta?: VoidAudioMetadata): {
  previewCandidate?: string;
  fullCandidate?: string;
} {
  if (!meta) return {};

  const nonEmpty = (val: unknown): string | undefined =>
    typeof val === 'string' && val.trim().length > 0 ? val.trim() : undefined;

  // Ordered from inline data URLs (guaranteed to render in WKWebView) to path/URL fields
  const dataUrlCandidates = [
    nonEmpty(meta.coverDataUrl),
    nonEmpty(meta.coverArt),
    nonEmpty(meta.coverUrl),
    nonEmpty(meta.artwork),
    nonEmpty(meta.cover),
    nonEmpty(meta.coverThumbDataUrl),
    nonEmpty(meta.coverPreviewDataUrl),
  ].filter((v): v is string => Boolean(v));

  const inlineDataUrl = dataUrlCandidates.find((v) => v.startsWith('data:image/'));
  const previewCandidate =
    nonEmpty(meta.coverThumbDataUrl) ??
    nonEmpty(meta.coverPreviewDataUrl) ??
    inlineDataUrl ??
    dataUrlCandidates[0];

  const pathCandidate = nonEmpty(meta.coverLargePath) ?? nonEmpty(meta.coverPath);
  const fullCandidate =
    nonEmpty(meta.coverDataUrl) ??
    nonEmpty(meta.coverArt) ??
    nonEmpty(meta.coverUrl) ??
    nonEmpty(meta.artwork) ??
    nonEmpty(meta.cover) ??
    pathCandidate ??
    previewCandidate;

  return { previewCandidate, fullCandidate };
}

interface BuildTrackOutcome {
  track: Track | null;
  error?: string;
}

async function buildTrackFromNativePath(
  rawPath: string,
  sizeHint?: number
): Promise<BuildTrackOutcome> {
  const normalizedPath = normalizeLocalPath(rawPath);
  if (!normalizedPath || !isAbsoluteOsPath(normalizedPath)) {
    const msg = `Invalid local path (must be an absolute OS path): ${rawPath}`;
    console.error('[VANTA] Rejected local path:', msg);
    return { track: null, error: msg };
  }

  const fileName = getBaseName(normalizedPath);
  if (!isSupportedAudioFile(normalizedPath, sizeHint)) {
    const ext = getExtension(fileName);
    const reason =
      typeof sizeHint === 'number' && sizeHint <= 0
        ? 'file is empty (0 bytes)'
        : ext
          ? `unsupported file extension .${ext}`
          : 'missing or unsupported audio extension';
    const msg = `Skipped "${fileName}": ${reason}`;
    console.error('[VANTA] Rejected audio file:', normalizedPath, '-', reason);
    return { track: null, error: msg };
  }

  const ext = getExtension(fileName);
  let meta: VoidAudioMetadata | undefined;
  let probeError: string | undefined;

  if (window.voidAudio?.probeMetadata) {
    try {
      meta = await window.voidAudio.probeMetadata({
        source: normalizedPath,
        extractCover: true,
      });
    } catch (err) {
      const detail = formatErrorMessage(err);
      probeError = `Metadata probe failed for "${fileName}": ${detail}`;
      console.error('[VANTA] window.voidAudio.probeMetadata failed:', normalizedPath, err);
      meta = undefined;
    }
  }

  const classification = classifyAudioTrack(normalizedPath, meta);
  const id = makeTrackId(fileName);

  const { previewCandidate, fullCandidate } = extractMetadataCoverSources(meta);
  const coverFullSource = resolveNativeCoverUrl(fullCandidate);
  const coverPreviewUrl = await getOrCreatePreviewCover(id, previewCandidate, coverFullSource);

  const rawDuration =
    typeof meta?.duration === 'number' && Number.isFinite(meta.duration) && meta.duration > 0
      ? meta.duration
      : typeof meta?.durationSec === 'number' &&
          Number.isFinite(meta.durationSec) &&
          meta.durationSec > 0
        ? meta.durationSec
        : 0;

  return {
    track: {
      id,
      title: meta?.title?.trim() || fallbackTitleFromFileName(fileName),
      artist: meta?.artist?.trim() || '',
      album: meta?.album?.trim() || '',
      fileName,
      extension: `.${ext}`,
      fileSize: meta?.fileSize ?? sizeHint,
      duration: rawDuration,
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
    },
    error: probeError,
  };
}

async function buildTrackFromBrowserFile(file: File): Promise<BuildTrackOutcome> {
  if (!isSupportedAudioFile(file.name, file.size)) {
    const ext = getExtension(file.name);
    const reason =
      file.size <= 0
        ? 'file is empty (0 bytes)'
        : ext
          ? `unsupported file extension .${ext}`
          : 'unsupported file';
    const msg = `Skipped "${file.name}": ${reason}`;
    console.error('[VANTA] Rejected browser file:', file.name, '-', reason);
    return { track: null, error: msg };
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
    track: {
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
    },
  };
}

export function hasNativeFilePicker(): boolean {
  return Boolean(
    typeof window.voidAudio?.pickFiles === 'function' ||
      typeof window.voidAudio?.pickFolders === 'function' ||
      (window.voidFilesystem &&
        (typeof window.voidFilesystem.openAudioDialog === 'function' ||
          typeof window.voidFilesystem.openFileDialog === 'function'))
  );
}

export function hasNativeFolderPicker(): boolean {
  return Boolean(
    typeof window.voidAudio?.pickFolders === 'function' ||
      typeof window.voidAudio?.pickFiles === 'function'
  );
}

export const localTrackSource: TrackSourceProvider = {
  id: 'local',
  label: 'Local Audio Files',

  async pickNativeFolders(options?: VoidPickFilesOptions): Promise<TrackImportSummary> {
    const extList = options?.extensions ?? [...ACCEPTED_AUDIO_EXTENSIONS];

    if (typeof window.voidAudio?.pickFolders === 'function') {
      try {
        const pickedPaths = await window.voidAudio.pickFolders({
          multiple: options?.multiple ?? true,
          directories: true,
          mode: 'folders',
          extensions: extList,
        });

        if (!Array.isArray(pickedPaths) || pickedPaths.length === 0) {
          return { tracks: [], skippedCount: 0, errors: [] };
        }

        return this.importFromPaths(pickedPaths);
      } catch (err) {
        const msg = `Native folder picker failed: ${formatErrorMessage(err)}`;
        console.error('[VANTA] window.voidAudio.pickFolders failed:', err);
        return { tracks: [], skippedCount: 0, errors: [msg] };
      }
    }

    if (typeof window.voidAudio?.pickFiles === 'function') {
      return this.pickNativeTracks?.({
        multiple: options?.multiple ?? true,
        directories: true,
        mode: 'folders',
        extensions: extList,
      }) ?? { tracks: [], skippedCount: 0, errors: [] };
    }

    return { tracks: [], skippedCount: 0, errors: [] };
  },

  async pickNativeTracks(options?: VoidPickFilesOptions): Promise<TrackImportSummary> {
    // 1. Prefer window.voidAudio.pickFiles (VOID-ENGINE max native picker)
    if (typeof window.voidAudio?.pickFiles === 'function') {
      try {
        const pickedPaths = await window.voidAudio.pickFiles({
          multiple: options?.multiple ?? true,
          directories: options?.directories ?? false,
          ...(options?.mode ? { mode: options.mode } : {}),
          extensions: options?.extensions ?? [...ACCEPTED_AUDIO_EXTENSIONS],
        });

        if (!Array.isArray(pickedPaths) || pickedPaths.length === 0) {
          return { tracks: [], skippedCount: 0, errors: [] };
        }

        return this.importFromPaths(pickedPaths);
      } catch (err) {
        const msg = `Native file picker failed: ${formatErrorMessage(err)}`;
        console.error('[VANTA] window.voidAudio.pickFiles failed:', err);
        return { tracks: [], skippedCount: 0, errors: [msg] };
      }
    }

    // 2. Fallback to window.voidFilesystem if injected
    const fs = window.voidFilesystem;
    if (!fs) return { tracks: [], skippedCount: 0, errors: [] };

    let picked: Array<string | VoidPickedFile> | null = null;
    try {
      if (typeof fs.openAudioDialog === 'function') {
        picked = await fs.openAudioDialog({
          multiple: options?.multiple ?? true,
          extensions: options?.extensions ?? [...ACCEPTED_AUDIO_EXTENSIONS],
        });
      } else if (typeof fs.openFileDialog === 'function') {
        picked = await fs.openFileDialog({
          multiple: options?.multiple ?? true,
          filters: [
            { name: 'Audiophile & Standard Audio', extensions: [...ACCEPTED_AUDIO_EXTENSIONS] },
          ],
        });
      }
    } catch (err) {
      const msg = `File dialog failed: ${formatErrorMessage(err)}`;
      console.error('[VANTA] window.voidFilesystem file dialog failed:', err);
      return { tracks: [], skippedCount: 0, errors: [msg] };
    }

    if (!picked || picked.length === 0) {
      return { tracks: [], skippedCount: 0, errors: [] };
    }

    const tracks: Track[] = [];
    const errors: string[] = [];
    let skippedCount = 0;

    for (const item of picked) {
      const path = typeof item === 'string' ? item : item.path;
      const size = typeof item === 'string' ? undefined : item.size;
      const outcome = await buildTrackFromNativePath(path, size);
      if (outcome.track) tracks.push(outcome.track);
      else skippedCount += 1;
      if (outcome.error) errors.push(outcome.error);
    }

    return { tracks, skippedCount, errors };
  },

  async importFromPaths(paths: string[]): Promise<TrackImportSummary> {
    const tracks: Track[] = [];
    const errors: string[] = [];
    let skippedCount = 0;

    for (const rawPath of paths) {
      const clean = normalizeLocalPath(rawPath);
      if (!clean) continue;
      const outcome = await buildTrackFromNativePath(clean);
      if (outcome.track) tracks.push(outcome.track);
      else skippedCount += 1;
      if (outcome.error) errors.push(outcome.error);
    }

    return { tracks, skippedCount, errors };
  },

  async importFromBrowserFiles(files: FileList | File[]): Promise<TrackImportSummary> {
    const list = Array.from(files);
    const tracks: Track[] = [];
    const errors: string[] = [];
    let skippedCount = 0;

    for (const file of list) {
      const outcome = await buildTrackFromBrowserFile(file);
      if (outcome.track) tracks.push(outcome.track);
      else skippedCount += 1;
      if (outcome.error) errors.push(outcome.error);
    }

    return { tracks, skippedCount, errors };
  },
};
