import type { FormatBadgeLabel, FormatTier } from '../types/music';
import type { VoidAudioMetadata } from '../types/voidAudio';

export interface SupportedFormatEntry {
  tier: FormatTier;
  name: string;
  extensions: string;
  spec: string;
}

export const SUPPORTED_FORMAT_DIRECTORY: readonly SupportedFormatEntry[] = [
  {
    tier: 'dsd',
    name: 'DSD',
    extensions: '.dsf, .dff',
    spec: 'DSD64 2.8 MHz up to DSD256 11.3 MHz · Native DoP & Real-Time PCM Decimation',
  },
  {
    tier: 'atmos',
    name: 'Dolby Atmos',
    extensions: '.m4a (E-AC-3 JOC), .ec3, .eac3, .mka, .mkv, .thd, .mlp',
    spec: 'TrueHD Lossless & E-AC-3 JOC Spatial Objects · Cavern Binaural, Speaker Virtualizer & Stereo',
  },
  {
    tier: 'hires',
    name: 'Hi-Res Lossless',
    extensions: '.m4a (ALAC), .flac, .wav, .aiff',
    spec: 'Up to 24-bit / 192 kHz Studio Master',
  },
  {
    tier: 'lossless',
    name: 'Lossless',
    extensions: '.m4a (ALAC), .flac',
    spec: '16-bit / 44.1–48 kHz CD Quality',
  },
  {
    tier: 'standard',
    name: 'Standard',
    extensions: '.mp3, .mp4, .aac, .ogg',
    spec: 'Universal everyday audio playback',
  },
] as const;

export const ACCEPTED_AUDIO_EXTENSIONS = [
  'dsf',
  'dff',
  'ec3',
  'eac3',
  'mka',
  'mkv',
  'thd',
  'mlp',
  'm4a',
  'flac',
  'wav',
  'aiff',
  'aif',
  'mp3',
  'mp4',
  'aac',
  'ogg',
] as const;

export const FILE_INPUT_ACCEPT = ACCEPTED_AUDIO_EXTENSIONS.map((ext) => `.${ext}`).join(',');

const JUNK_EXACT_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', 'icon\r', 'icon']);
const JUNK_EXTENSIONS = new Set([
  'm3u',
  'm3u8',
  'pls',
  'cue',
  'log',
  'nfo',
  'txt',
  'lrc',
  'jpg',
  'jpeg',
  'png',
  'webp',
]);

export function getExtension(fileNameOrPath: string): string {
  const normalized = fileNameOrPath.replace(/\\/g, '/');
  const base = normalized.split('/').pop() ?? normalized;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function getBaseName(fileNameOrPath: string): string {
  const normalized = fileNameOrPath.replace(/\\/g, '/');
  return normalized.split('/').pop() ?? normalized;
}

export function stripExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(0, dot) : fileName;
}

/**
 * Automatically filters out OS junk files (.DS_Store, Icon\r, .m3u, 0-byte files)
 * and non-audio files.
 */
export function isJunkOrUnsupportedFile(fileNameOrPath: string, size?: number): boolean {
  const base = getBaseName(fileNameOrPath);
  const lowerBase = base.toLowerCase();

  if (!base || base.startsWith('._') || JUNK_EXACT_NAMES.has(lowerBase) || base.includes('\r')) {
    return true;
  }

  if (typeof size === 'number' && size <= 0) {
    return true;
  }

  const ext = getExtension(base);
  if (!ext || JUNK_EXTENSIONS.has(ext)) {
    return true;
  }

  return !(ACCEPTED_AUDIO_EXTENSIONS as readonly string[]).includes(ext);
}

export function isSupportedAudioFile(fileNameOrPath: string, size?: number): boolean {
  return !isJunkOrUnsupportedFile(fileNameOrPath, size);
}

export interface ClassificationResult {
  tier: FormatTier;
  badge: FormatBadgeLabel;
  codec: string;
  dsdRate?: number;
  isAtmos: boolean;
}

export type AtmosBadgeLabel =
  | 'Dolby Atmos · Hi-Res Lossless'
  | 'Dolby Atmos · Lossless'
  | 'Dolby Atmos';

export function isTrueHdAtmosCodec(codec?: string): boolean {
  const upper = (codec ?? '').trim().toUpperCase();
  return (
    upper === 'DOLBY ATMOS HI-RES' ||
    upper === 'DOLBY ATMOS LOSSLESS' ||
    upper.includes('ATMOS HI-RES') ||
    upper.includes('ATMOS LOSSLESS') ||
    upper.includes('TRUEHD')
  );
}

export function resolveAtmosBadge(codec?: string, sampleRate?: number): AtmosBadgeLabel {
  const upper = (codec ?? '').trim().toUpperCase();
  const sr = typeof sampleRate === 'number' && Number.isFinite(sampleRate) ? sampleRate : 0;

  if (
    upper === 'DOLBY ATMOS HI-RES' ||
    upper.includes('ATMOS HI-RES') ||
    (upper.includes('TRUEHD') && sr > 48_000)
  ) {
    return 'Dolby Atmos · Hi-Res Lossless';
  }

  if (
    upper === 'DOLBY ATMOS LOSSLESS' ||
    upper.includes('ATMOS LOSSLESS') ||
    upper.includes('TRUEHD')
  ) {
    return sr > 48_000 ? 'Dolby Atmos · Hi-Res Lossless' : 'Dolby Atmos · Lossless';
  }

  return 'Dolby Atmos';
}

export function classifyAudioTrack(
  fileNameOrPath: string,
  meta?: VoidAudioMetadata
): ClassificationResult {
  const ext = getExtension(fileNameOrPath);
  const rawCodec = (meta?.codecBadge ?? meta?.codec ?? '').trim();
  const codecUpper = rawCodec.toUpperCase();

  // 1. DSD (.dsf, .dff or native DSD metadata — strictly from binary samplingFreq / dsdRate)
  if (ext === 'dsf' || ext === 'dff' || meta?.isDsd || codecUpper.includes('DSD')) {
    let dsdRate = meta?.dsdRate;
    if (!dsdRate && meta?.sampleRate) {
      if (meta.sampleRate >= 20_000_000) dsdRate = 512;
      else if (meta.sampleRate >= 10_000_000) dsdRate = 256;
      else if (meta.sampleRate >= 5_000_000) dsdRate = 128;
      else if (meta.sampleRate >= 2_000_000) dsdRate = 64;
    }
    if (!dsdRate) {
      if (codecUpper.includes('512')) dsdRate = 512;
      else if (codecUpper.includes('256')) dsdRate = 256;
      else if (codecUpper.includes('128')) dsdRate = 128;
      else if (codecUpper.includes('64')) dsdRate = 64;
    }
    const badge: FormatBadgeLabel =
      dsdRate === 512
        ? 'DSD512'
        : dsdRate === 256
          ? 'DSD256'
          : dsdRate === 128
            ? 'DSD128'
            : dsdRate === 64
              ? 'DSD64'
              : 'DSD';
    return {
      tier: 'dsd',
      badge,
      codec: badge,
      dsdRate,
      isAtmos: false,
    };
  }

  // 2. Dolby Atmos (TrueHD Hi-Res, TrueHD Lossless, or E-AC-3 JOC — strictly from binary / native metadata)
  const isTrueHdExt = ext === 'thd' || ext === 'mlp';
  if (
    ext === 'ec3' ||
    ext === 'eac3' ||
    isTrueHdExt ||
    meta?.isAtmos ||
    codecUpper.includes('EC-3') ||
    codecUpper.includes('EAC3') ||
    codecUpper.includes('AC-3') ||
    codecUpper.includes('JOC') ||
    codecUpper.includes('ATMOS') ||
    codecUpper.includes('TRUEHD')
  ) {
    const effectiveCodec = rawCodec || (isTrueHdExt ? 'TrueHD Atmos' : 'E-AC-3 JOC');
    const badge = resolveAtmosBadge(effectiveCodec, meta?.sampleRate);
    return {
      tier: 'atmos',
      badge,
      codec: effectiveCodec,
      isAtmos: true,
    };
  }

  // 3. Lossless / Hi-Res Lossless (strictly from real container codec, bitDepth & sampleRate)
  const isLosslessExt = ext === 'flac' || ext === 'wav' || ext === 'aiff' || ext === 'aif';
  const isAlac = codecUpper.includes('ALAC');
  const isEmbeddedFlac = codecUpper.includes('FLAC');

  if (isLosslessExt || isAlac || isEmbeddedFlac) {
    const sampleRate = meta?.sampleRate ?? 0;
    const bitDepth = meta?.bitDepth ?? 0;
    const isHiRes = sampleRate > 48_000 || bitDepth > 16;

    const defaultCodec =
      isAlac ? 'ALAC' : isEmbeddedFlac ? 'FLAC' : ext === 'aif' ? 'AIFF' : ext.toUpperCase();

    return {
      tier: isHiRes ? 'hires' : 'lossless',
      badge: isHiRes ? 'Hi-Res Lossless' : 'Lossless',
      codec: rawCodec || defaultCodec,
      isAtmos: false,
    };
  }

  // 4. Standard everyday audio (.mp3, .mp4, .m4a AAC, .aac, .ogg)
  return {
    tier: 'standard',
    badge: 'Standard',
    codec: rawCodec || ext.toUpperCase() || 'AUDIO',
    isAtmos: false,
  };
}
