import type {
  VoidAtmosEngine,
  VoidAtmosMode,
  VoidAtmosProfile,
  VoidEqBand,
  VoidOutputDevice,
  VoidPlaybackStatus,
} from './voidAudio';

export type ThemeMode = 'black' | 'white';

export type AppView = 'home' | 'add' | 'library' | 'player';

export type FormatTier = 'dsd' | 'atmos' | 'hires' | 'lossless' | 'standard';

export type FormatBadgeLabel =
  | 'DSD512'
  | 'DSD256'
  | 'DSD128'
  | 'DSD64'
  | 'DSD'
  | 'Dolby Atmos · Hi-Res Lossless'
  | 'Dolby Atmos · Lossless'
  | 'Dolby Atmos'
  | 'Hi-Res Lossless'
  | 'Lossless'
  | 'Standard';

/**
 * Modular source abstraction so Phase 2 (Cloudflare R2 samples & Google Drive
 * encrypted .vaud vault) can plug in without modifying player UI components.
 */
export type TrackSource =
  | {
      kind: 'native-path';
      path: string;
    }
  | {
      kind: 'browser-file';
      file: File;
      objectUrl: string;
    }
  | {
      kind: 'remote-r2';
      url: string;
      key: string;
    }
  | {
      kind: 'gdrive-vaud';
      fileId: string;
      encrypted: true;
    };

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  fileName: string;
  extension: string;
  fileSize?: number;
  duration: number;
  tier: FormatTier;
  badge: FormatBadgeLabel;
  codec: string;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  dsdRate?: number;
  isAtmos?: boolean;
  atmosObjects?: number;
  source: TrackSource;
  coverPreviewUrl?: string;
  coverFullSource?: string;
  lyricsRaw?: string;
  addedAt: number;
}

export interface LyricLine {
  time: number | null; // seconds; null for plain unsynced lyrics
  text: string;
  isRtl: boolean;
}

export interface ParsedLyrics {
  mode: 'synced' | 'unsynced';
  isRtl: boolean;
  lines: LyricLine[];
}

export interface DspSettings {
  atmosMode: VoidAtmosMode;
  eqBands: VoidEqBand[];
  loudnessNormalization: boolean;
  truePeakLimiter: boolean;
  bitPerfect: boolean;
  selectedDeviceId: string;
}

export interface EngineSnapshot {
  mode: 'native' | 'browser';
  atmosSupported: boolean;
  nativeAtmosSupported: boolean;
  atmosEngine: VoidAtmosEngine;
  activeAtmosEngine: VoidAtmosEngine | null;
  atmosProfile: VoidAtmosProfile;
  status: VoidPlaybackStatus;
  activeTrackId: string | null;
  activeSwitchId: number;
  volume: number;
  muted: boolean;
  bufferRatio: number;
  errorMessage: string | null;
  dsp: DspSettings;
  outputDevices: VoidOutputDevice[];
  liveCodec?: string;
  liveSampleRate?: number;
  liveBitDepth?: number;
  liveAtmosObjects?: number;
  bitPerfectActive?: boolean;
  dopActive?: boolean;
}

export interface ProgressSnapshot {
  currentTime: number;
  duration: number;
  switchId: number;
  updatedAt: number;
}
