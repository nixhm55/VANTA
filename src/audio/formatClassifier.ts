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
    extensions: '.m4a (E-AC-3 JOC), .ec3',
    spec: '16-Object Spatial Audio · Cavern Binaural, Speaker Virtualizer & Stereo',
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
const JUNK_EXTENSIONS = new Set(['m3u', 'm3u8', 'pls', 'cue', 'log', 'nfo', 'txt', 'lrc', 'jpg', 'jpeg', 'png', 'webp']);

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

export interface ClassificationResult {
  tier: FormatTier;
  badge: FormatBadgeLabel;
  codec: string;
  dsdRate?: number;
  isAtmos: boolean;
}

export function classifyAudioTrack(
  fileNameOrPath: string,
  meta?: VoidAudioMetadata
): ClassificationResult {
  const ext = getExtension(fileNameOrPath);
  const lowerName = fileNameOrPath.toLowerCase();
  const codecUpper = (meta?.codec ?? '').toUpperCase();

  // 1. DSD (.dsf, .dff or native DSD metadata)
  if (ext === 'dsf' || ext === 'dff' || meta?.isDsd || codecUpper.includes('DSD')) {
    let dsdRate = meta?.dsdRate;
    if (!dsdRate) {
      if (meta?.sampleRate && meta.sampleRate >= 10_000_000) dsdRate = 256;
      else if (meta?.sampleRate && meta.sampleRate >= 5_000_000) dsdRate = 128;
      else if (lowerName.includes('dsd256') || lowerName.includes('11.2') || lowerName.includes('11.3')) {
        dsdRate = 256;
      } else if (lowerName.includes('dsd128') || lowerName.includes('5.6')) {
        dsdRate = 128;
      } else {
        dsdRate = 64;
      }
    }
    const badge: FormatBadgeLabel =
      dsdRate === 256 ? 'DSD256' : dsdRate === 128 ? 'DSD128' : dsdRate === 64 ? 'DSD64' : 'DSD';
    return {
      tier: 'dsd',
      badge,
      codec: badge,
      dsdRate,
      isAtmos: false,
    };
  }

  // 2. Dolby Atmos (.ec3, E-AC-3 JOC, or native Atmos metadata)
  if (
    ext === 'ec3' ||
    meta?.isAtmos ||
    codecUpper.includes('EC-3') ||
    codecUpper.includes('EAC3') ||
    codecUpper.includes('JOC') ||
    codecUpper.includes('ATMOS') ||
    (ext === 'm4a' && (lowerName.includes('atmos') || lowerName.includes('joc') || lowerName.includes('ec3')))
  ) {
    return {
      tier: 'atmos',
      badge: 'Dolby Atmos',
      codec: meta?.codec || 'E-AC-3 JOC',
      isAtmos: true,
    };
  }

  // 3. Lossless / Hi-Res Lossless
  const isLosslessExt = ext === 'flac' || ext === 'wav' || ext === 'aiff' || ext === 'aif';
  const isAlac = codecUpper.includes('ALAC') || (ext === 'm4a' && !codecUpper.includes('AAC'));

  if (isLosslessExt || isAlac) {
    const sampleRate = meta?.sampleRate ?? 0;
    const bitDepth = meta?.bitDepth ?? 0;
    const isHiRes =
      sampleRate > 48_000 ||
      bitDepth > 16 ||
      ext === 'wav' ||
      ext === 'aiff' ||
      ext === 'aif' ||
      lowerName.includes('24bit') ||
      lowerName.includes('24-bit') ||
      lowerName.includes('96khz') ||
      lowerName.includes('192khz') ||
      lowerName.includes('176.4') ||
      lowerName.includes('hires') ||
      lowerName.includes('hi-res');

    const defaultCodec =
      ext === 'm4a' ? 'ALAC' : ext === 'aif' ? 'AIFF' : ext.toUpperCase();

    return {
      tier: isHiRes ? 'hires' : 'lossless',
      badge: isHiRes ? 'Hi-Res Lossless' : 'Lossless',
      codec: meta?.codec || defaultCodec,
      isAtmos: false,
    };
  }

  // 4. Standard everyday audio (.mp3, .mp4, .aac, .ogg)
  return {
    tier: 'standard',
    badge: 'Standard',
    codec: meta?.codec || ext.toUpperCase() || 'AUDIO',
    isAtmos: false,
  };
}
