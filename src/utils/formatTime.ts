import { isTrueHdAtmosCodec, resolveAtmosBadge } from '../audio/formatClassifier';
import type { EngineSnapshot, Track } from '../types/music';
import type { VoidAtmosProfile } from '../types/voidAudio';

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatSampleRate(hz?: number): string {
  if (!hz || hz <= 0) return '';
  if (hz >= 1_000_000) {
    return `${(hz / 1_000_000).toFixed(1)} MHz`;
  }
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1)} kHz`;
}

function formatBrirProfileLabel(profile: VoidAtmosProfile): string {
  switch (profile) {
    case 'intimate':
      return 'VANTA Intimate BRIR';
    case 'cinema':
      return 'VANTA Cinema BRIR';
    case 'studio':
    default:
      return 'VANTA Studio BRIR';
  }
}

export function buildTechSpecReadout(track: Track, engine: EngineSnapshot): string {
  const sampleRate = engine.liveSampleRate ?? track.sampleRate;
  const bitDepth = engine.liveBitDepth ?? track.bitDepth;
  const codec = engine.liveCodec ?? track.codec;
  const atmosObjects = engine.liveAtmosObjects ?? track.atmosObjects;

  if (track.tier === 'dsd') {
    const rateLabel =
      track.dsdRate === 512
        ? '22.6 MHz'
        : track.dsdRate === 256
          ? '11.3 MHz'
          : track.dsdRate === 128
            ? '5.6 MHz'
            : sampleRate
              ? formatSampleRate(sampleRate)
              : '2.8 MHz';
    const transport = engine.dopActive || engine.dsp.bitPerfect ? 'Native DoP' : 'PCM Decimation';
    return `1-bit · ${rateLabel} · ${track.badge} · ${transport}`;
  }

  if (track.tier === 'atmos' || track.isAtmos) {
    const atmosBadge = resolveAtmosBadge(codec, sampleRate);
    const isTrueHd =
      atmosBadge === 'Dolby Atmos · Hi-Res Lossless' ||
      atmosBadge === 'Dolby Atmos · Lossless' ||
      track.badge === 'Dolby Atmos · Hi-Res Lossless' ||
      track.badge === 'Dolby Atmos · Lossless' ||
      isTrueHdAtmosCodec(codec);

    const isNativeAtmos = engine.activeAtmosEngine === 'native';
    const rendererLabel = isNativeAtmos
      ? 'Native Spatial Audio'
      : formatBrirProfileLabel(engine.atmosProfile);

    if (isTrueHd) {
      const bits = bitDepth && bitDepth > 0 ? bitDepth : 24;
      const defaultRate =
        atmosBadge === 'Dolby Atmos · Hi-Res Lossless' ||
        track.badge === 'Dolby Atmos · Hi-Res Lossless'
          ? 96000
          : 48000;
      const sr = formatSampleRate(sampleRate ?? defaultRate);
      return `${bits}-bit · ${sr} · TrueHD · ${rendererLabel}`;
    }

    const sr = formatSampleRate(sampleRate ?? 48000);
    const objLabel = atmosObjects ? `${atmosObjects} Objects` : 'Spatial Objects';
    return `${sr} · ${objLabel} · ${rendererLabel}`;
  }

  const parts: string[] = [];
  if (bitDepth) parts.push(`${bitDepth}-bit`);
  if (sampleRate) parts.push(formatSampleRate(sampleRate));
  if (codec) parts.push(codec.toUpperCase());
  if (engine.bitPerfectActive && engine.mode === 'native') {
    parts.push('Bit-Perfect');
  }
  return parts.length > 0 ? parts.join(' · ') : track.extension.replace('.', '').toUpperCase();
}
