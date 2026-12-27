export type VoidAtmosMode = 'binaural' | 'speaker' | 'stereo';

export type VoidAtmosEngine = 'vanta' | 'native';

export type VoidAtmosProfile = 'intimate' | 'studio' | 'cinema';

export type VoidPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped' | 'error';

export interface VoidEqBand {
  frequency: number;
  gainDb: number;
  q?: number;
}

export interface VoidOutputDevice {
  id: string;
  name: string;
  isDefault?: boolean;
  sampleRates?: number[];
  supportsDop?: boolean;
}

export interface VoidAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  duration?: number;
  durationSec?: number;
  codec?: string;
  codecBadge?: string;
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  bitrate?: number;
  isDsd?: boolean;
  dsdRate?: number; // e.g., 64, 128, 256
  isAtmos?: boolean;
  atmosObjects?: number;
  atmosBedChannels?: string;
  coverDataUrl?: string;
  coverThumbDataUrl?: string;
  coverPreviewDataUrl?: string;
  coverLargePath?: string;
  coverPath?: string;
  coverArt?: string;
  coverUrl?: string;
  artwork?: string;
  cover?: string;
  lyrics?: string;
  lyricsSynced?: boolean;
  fileSize?: number;
}

export interface VoidPlayRequest {
  source: string;
  startTime?: number;
  headers?: Record<string, string>;
}

export interface VoidProbeRequest {
  source: string;
  extractCover?: boolean;
}

export interface VoidStateChangeEvent {
  status?: VoidPlaybackStatus | string;
  state?: VoidPlaybackStatus | string;
  loading?: boolean;
  error?: string | null;
  errorMessage?: string | null;
  source?: string;
  trackPath?: string;
  trackGeneration?: number;
  codec?: string;
  codecBadge?: string;
  sampleRate?: number;
  bitDepth?: number;
  atmosMode?: VoidAtmosMode;
  atmosSupported?: boolean;
  nativeAtmosSupported?: boolean;
  atmosEngine?: VoidAtmosEngine | string;
  activeAtmosEngine?: VoidAtmosEngine | string | null;
  atmosProfile?: VoidAtmosProfile | string;
  atmosObjects?: number;
  atmosObjectCount?: number;
  bitPerfectActive?: boolean;
  bitPerfect?: boolean;
  dopActive?: boolean;
  isDop?: boolean;
  currentTime?: number;
  position?: number;
  positionSec?: number;
  duration?: number;
  durationSec?: number;
  bufferedBytes?: number;
  totalBytes?: number;
  bufferRatio?: number;
}

export interface VoidProgressEvent {
  source?: string;
  trackPath?: string;
  trackGeneration?: number;
  currentTime?: number;
  position?: number;
  positionSec?: number;
  duration?: number;
  durationSec?: number;
  bufferedBytes?: number;
  totalBytes?: number;
  bufferRatio?: number;
}

export interface VoidBufferEvent {
  bufferedSeconds?: number;
  bufferRatio?: number; // 0..1
  bufferedBytes?: number;
  totalBytes?: number;
}

export interface VoidErrorEvent {
  code?: string;
  message: string;
  recoverable?: boolean;
}

export type VoidUnsubscribe = () => void;

export interface VoidPickFilesOptions {
  multiple?: boolean;
  directories?: boolean;
  mode?: 'files' | 'folders' | 'both';
  extensions?: string[];
}

export interface VoidAudioBridge {
  readonly version?: string;
  readonly atmosSupported?: boolean;
  readonly nativeAtmosSupported?: boolean;
  pickFiles?(options?: VoidPickFilesOptions): Promise<string[]>;
  pickFolders?(options?: VoidPickFilesOptions): Promise<string[]>;
  play(request: VoidPlayRequest): Promise<void> | void;
  pause(): Promise<void> | void;
  resume(): Promise<void> | void;
  stop(): Promise<void> | void;
  seek(seconds: number): Promise<void> | void;
  setVolume(volume: number): Promise<void> | void;
  getState?(): Promise<VoidStateChangeEvent>;
  getPosition?(): Promise<number>;
  probeMetadata(request: VoidProbeRequest): Promise<VoidAudioMetadata>;
  preloadTrack?(path: string): Promise<void> | void;
  saveLibrary?(data: unknown): Promise<void> | void;
  loadLibrary?(): Promise<unknown>;
  grantFolderAccess?(folderPath?: string): Promise<boolean | void> | void;
  setAtmosMode?(mode: VoidAtmosMode): Promise<void> | void;
  setAtmosEngine?(engine: VoidAtmosEngine): Promise<void> | void;
  setAtmosProfile?(profile: VoidAtmosProfile): Promise<void> | void;
  setEq?(bands: VoidEqBand[]): Promise<void> | void;
  setLoudnessNormalization?(enabled: boolean, targetLufs?: number): Promise<void> | void;
  setLoudnessNorm?(enabled: boolean, targetLufs?: number): Promise<void> | void;
  setTruePeakLimiter?(enabled: boolean, ceilingDb?: number): Promise<void> | void;
  setLimiter?(enabled: boolean, ceilingDb?: number): Promise<void> | void;
  setBitPerfect?(enabled: boolean): Promise<void> | void;
  listOutputDevices?(): Promise<VoidOutputDevice[]>;
  selectOutputDevice?(deviceId: string): Promise<void> | void;
  onStateChange?(cb: (event: VoidStateChangeEvent) => void): VoidUnsubscribe | void;
  onProgress?(cb: (event: VoidProgressEvent) => void): VoidUnsubscribe | void;
  onTrackEnd?(cb: () => void): VoidUnsubscribe | void;
  onError?(cb: (event: VoidErrorEvent) => void): VoidUnsubscribe | void;
  onBufferUpdate?(cb: (event: VoidBufferEvent) => void): VoidUnsubscribe | void;
}

export interface VoidPickedFile {
  path: string;
  name?: string;
  size?: number;
}

export interface VoidFilesystemBridge {
  openAudioDialog?(options?: {
    multiple?: boolean;
    extensions?: string[];
  }): Promise<Array<string | VoidPickedFile> | null>;
  openFileDialog?(options?: {
    multiple?: boolean;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<Array<string | VoidPickedFile> | null>;
  readTextFile?(path: string): Promise<string>;
  getFileUrl?(path: string): string;
}

declare global {
  interface Window {
    voidAudio?: VoidAudioBridge;
    voidFilesystem?: VoidFilesystemBridge;
  }
}
