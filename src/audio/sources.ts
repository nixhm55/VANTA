import type { Track } from '../types/music';
import type { VoidAudioMetadata, VoidPickedFile } from '../types/voidAudio';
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
  pickNativeTracks?(): Promise<TrackImportSummary>;
  importFromPaths(paths: string[]): Promise<TrackImportSummary>;
  importFromBrowserFiles(files: FileList | File[]): Promise<TrackImportSummary>;
}

function makeTrackId(seed: string): string {
  return `${seed}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function parseFilenameFallback(fileName: string): { title: string; artist: string } {
  const clean = stripExtension(fileName).replace(/_/g, ' ').trim();
  const dashIdx = clean.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < clean.length - 3) {
    return {
      artist: clean.slice(0, dashIdx).trim(),
      title: clean.slice(dashIdx + 3).trim(),
    };
  }
  return {
    title: clean || 'Untitled Track',
    artist: 'Unknown Artist',
  };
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
  const trimmedPath = rawPath.trim();
  if (!trimmedPath) return null;
  if (isJunkOrUnsupportedFile(trimmedPath, sizeHint)) return null;

  const fileName = getBaseName(trimmedPath);
  const ext = getExtension(fileName);
  let meta: VoidAudioMetadata | undefined;

  if (window.voidAudio?.probeMetadata) {
    try {
      meta = await window.voidAudio.probeMetadata({
        source: trimmedPath,
        extractCover: true,
      });
    } catch {
      meta = undefined;
    }
  }

  const classification = classifyAudioTrack(trimmedPath, meta);
  const fallback = parseFilenameFallback(fileName);
  const id = makeTrackId(fileName);

  const coverFullSource = resolveNativeCoverUrl(meta?.coverDataUrl ?? meta?.coverPath);
  const coverPreviewUrl = await getOrCreatePreviewCover(
    id,
    meta?.coverPreviewDataUrl,
    coverFullSource
  );

  return {
    id,
    title: meta?.title?.trim() || fallback.title,
    artist: meta?.artist?.trim() || fallback.artist,
    album: meta?.album?.trim() || 'Local Library',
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
      path: trimmedPath,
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
  const classification = classifyAudioTrack(file.name);
  const fallback = parseFilenameFallback(file.name);
  const duration =
    classification.tier === 'dsd' ? 0 : await probeBrowserAudioDuration(objectUrl);

  return {
    id: makeTrackId(file.name),
    title: fallback.title,
    artist: fallback.artist,
    album: 'Local Library',
    fileName: file.name,
    extension: `.${ext}`,
    fileSize: file.size,
    duration,
    tier: classification.tier,
    badge: classification.badge,
    codec: classification.codec,
    dsdRate: classification.dsdRate,
    isAtmos: classification.isAtmos,
    source: {
      kind: 'browser-file',
      file,
      objectUrl,
    },
    addedAt: Date.now(),
  };
}

export function hasNativeFilePicker(): boolean {
  return Boolean(
    window.voidFilesystem &&
      (typeof window.voidFilesystem.openAudioDialog === 'function' ||
        typeof window.voidFilesystem.openFileDialog === 'function')
  );
}

export const localTrackSource: TrackSourceProvider = {
  id: 'local',
  label: 'Local Audio Files',

  async pickNativeTracks(): Promise<TrackImportSummary> {
    const fs = window.voidFilesystem;
    if (!fs) return { tracks: [], skippedCount: 0 };

    let picked: Array<string | VoidPickedFile> | null = null;
    if (typeof fs.openAudioDialog === 'function') {
      picked = await fs.openAudioDialog({
        multiple: true,
        extensions: [...ACCEPTED_AUDIO_EXTENSIONS],
      });
    } else if (typeof fs.openFileDialog === 'function') {
      picked = await fs.openFileDialog({
        multiple: true,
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
      const clean = rawPath.trim().replace(/^['"]|['"]$/g, '');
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
