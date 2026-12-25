import type { DspSettings, EngineSnapshot, ProgressSnapshot, Track } from '../types/music';
import type { VoidAtmosMode, VoidEqBand, VoidUnsubscribe } from '../types/voidAudio';
import { isAbsoluteOsPath, normalizeLocalPath } from './sources';

export const DEFAULT_EQ_BANDS: VoidEqBand[] = [
  { frequency: 32, gainDb: 0, q: 1.0 },
  { frequency: 64, gainDb: 0, q: 1.0 },
  { frequency: 125, gainDb: 0, q: 1.0 },
  { frequency: 250, gainDb: 0, q: 1.0 },
  { frequency: 500, gainDb: 0, q: 1.0 },
  { frequency: 1000, gainDb: 0, q: 1.0 },
  { frequency: 2000, gainDb: 0, q: 1.0 },
  { frequency: 4000, gainDb: 0, q: 1.0 },
  { frequency: 8000, gainDb: 0, q: 1.0 },
  { frequency: 16000, gainDb: 0, q: 1.0 },
];

const DSP_STORAGE_KEY = 'vanta.dsp.v1';

function loadSavedDsp(): DspSettings {
  const fallback: DspSettings = {
    atmosMode: 'binaural',
    eqBands: DEFAULT_EQ_BANDS.map((b) => ({ ...b })),
    loudnessNormalization: true,
    truePeakLimiter: true,
    bitPerfect: false,
    selectedDeviceId: 'default',
  };

  try {
    const raw = localStorage.getItem(DSP_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DspSettings>;
    return {
      atmosMode:
        parsed.atmosMode === 'binaural' ||
        parsed.atmosMode === 'speaker' ||
        parsed.atmosMode === 'stereo'
          ? parsed.atmosMode
          : fallback.atmosMode,
      eqBands:
        Array.isArray(parsed.eqBands) && parsed.eqBands.length === DEFAULT_EQ_BANDS.length
          ? parsed.eqBands
          : fallback.eqBands,
      loudnessNormalization:
        typeof parsed.loudnessNormalization === 'boolean'
          ? parsed.loudnessNormalization
          : fallback.loudnessNormalization,
      truePeakLimiter:
        typeof parsed.truePeakLimiter === 'boolean'
          ? parsed.truePeakLimiter
          : fallback.truePeakLimiter,
      bitPerfect:
        typeof parsed.bitPerfect === 'boolean' ? parsed.bitPerfect : fallback.bitPerfect,
      selectedDeviceId:
        typeof parsed.selectedDeviceId === 'string' && parsed.selectedDeviceId
          ? parsed.selectedDeviceId
          : 'default',
    };
  } catch {
    return fallback;
  }
}

function persistDsp(dsp: DspSettings): void {
  try {
    localStorage.setItem(DSP_STORAGE_KEY, JSON.stringify(dsp));
  } catch {
    // Ignore storage quota errors
  }
}

type Listener = () => void;

const BROWSER_PLAYABLE_EXTS = new Set(['.mp3', '.mp4', '.wav', '.aac', '.ogg', '.m4a']);

/**
 * Typed adapter wrapping window.voidAudio (Rust native audio engine + Cavern Atmos decoder)
 * with graceful HTML5 <audio> fallback.
 *
 * Guarantees that bare filenames or blob: URLs are NEVER sent to window.voidAudio.play().
 */
class AudioEngineController {
  private engineListeners = new Set<Listener>();
  private progressListeners = new Set<Listener>();
  private trackEndListeners = new Set<() => void>();
  private nativeUnsubs: VoidUnsubscribe[] = [];
  private htmlAudio: HTMLAudioElement | null = null;
  private activeTrack: Track | null = null;
  private activeBackend: 'native' | 'html' = 'html';
  private lastVolumeBeforeMute = 0.85;

  private engineState: EngineSnapshot;
  private progressState: ProgressSnapshot = { currentTime: 0, duration: 0 };

  constructor() {
    const native = typeof window !== 'undefined' ? window.voidAudio : undefined;
    const savedDsp = loadSavedDsp();

    this.activeBackend = native ? 'native' : 'html';
    this.engineState = {
      mode: native ? 'native' : 'browser',
      atmosSupported: Boolean(native?.atmosSupported),
      status: 'idle',
      activeTrackId: null,
      volume: 0.85,
      muted: false,
      bufferRatio: 0,
      errorMessage: null,
      dsp: savedDsp,
      outputDevices: [{ id: 'default', name: 'System Default Output', isDefault: true }],
    };

    if (native) {
      this.bindNativeBridge();
    } else if (typeof window !== 'undefined') {
      this.ensureHtmlAudio();
    }
  }

  private emitEngine(): void {
    for (const listener of this.engineListeners) {
      listener();
    }
  }

  private emitProgress(): void {
    for (const listener of this.progressListeners) {
      listener();
    }
  }

  private setEngineState(patch: Partial<EngineSnapshot>): void {
    this.engineState = { ...this.engineState, ...patch };
    this.emitEngine();
  }

  private setProgressState(currentTime: number, duration?: number): void {
    const nextDuration =
      typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? duration
        : this.progressState.duration;
    if (
      Math.abs(currentTime - this.progressState.currentTime) < 0.04 &&
      nextDuration === this.progressState.duration
    ) {
      return;
    }
    this.progressState = {
      currentTime: Math.max(0, currentTime),
      duration: nextDuration,
    };
    this.emitProgress();
  }

  private bindNativeBridge(): void {
    const bridge = window.voidAudio;
    if (!bridge) return;

    const addUnsub = (unsub?: VoidUnsubscribe | void) => {
      if (typeof unsub === 'function') this.nativeUnsubs.push(unsub);
    };

    addUnsub(
      bridge.onStateChange?.((evt) => {
        if (this.activeBackend !== 'native') return;
        this.setEngineState({
          status: evt.status,
          liveCodec: evt.codec ?? this.engineState.liveCodec,
          liveSampleRate: evt.sampleRate ?? this.engineState.liveSampleRate,
          liveBitDepth: evt.bitDepth ?? this.engineState.liveBitDepth,
          liveAtmosObjects: evt.atmosObjects ?? this.engineState.liveAtmosObjects,
          bitPerfectActive: evt.bitPerfectActive ?? this.engineState.bitPerfectActive,
          dopActive: evt.dopActive ?? this.engineState.dopActive,
          errorMessage: evt.status === 'error' ? this.engineState.errorMessage : null,
        });
      })
    );

    addUnsub(
      bridge.onProgress?.((evt) => {
        if (this.activeBackend !== 'native') return;
        this.setProgressState(evt.currentTime, evt.duration);
      })
    );

    addUnsub(
      bridge.onTrackEnd?.(() => {
        if (this.activeBackend !== 'native') return;
        this.setEngineState({ status: 'stopped' });
        for (const cb of this.trackEndListeners) cb();
      })
    );

    addUnsub(
      bridge.onError?.((evt) => {
        if (this.activeBackend !== 'native') return;
        this.setEngineState({
          status: 'error',
          errorMessage: evt.message || 'Native audio engine error',
        });
      })
    );

    addUnsub(
      bridge.onBufferUpdate?.((evt) => {
        if (this.activeBackend !== 'native') return;
        const clamped = Math.max(0, Math.min(1, evt.bufferRatio));
        if (Math.abs(clamped - this.engineState.bufferRatio) >= 0.02) {
          this.setEngineState({ bufferRatio: clamped });
        }
      })
    );

    void this.syncInitialNativeSettings();
  }

  private async syncInitialNativeSettings(): Promise<void> {
    const bridge = window.voidAudio;
    if (!bridge) return;
    const { dsp, volume } = this.engineState;
    try {
      await bridge.setVolume(volume);
      if (bridge.atmosSupported && bridge.setAtmosMode) {
        await bridge.setAtmosMode(dsp.atmosMode);
      }
      if (bridge.setEq) {
        await bridge.setEq(dsp.eqBands);
      }
      if (bridge.setLoudnessNormalization) {
        await bridge.setLoudnessNormalization(dsp.loudnessNormalization, -14);
      }
      if (bridge.setTruePeakLimiter) {
        await bridge.setTruePeakLimiter(dsp.truePeakLimiter, -1.0);
      }
      if (bridge.setBitPerfect) {
        await bridge.setBitPerfect(dsp.bitPerfect);
      }
      await this.refreshOutputDevices();
    } catch {
      // Non-fatal during initial bridge sync
    }
  }

  private ensureHtmlAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (this.htmlAudio) return this.htmlAudio;

    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.engineState.volume;

    audio.addEventListener('play', () => {
      if (this.activeBackend !== 'html') return;
      this.setEngineState({ status: 'playing', errorMessage: null });
    });
    audio.addEventListener('playing', () => {
      if (this.activeBackend !== 'html') return;
      this.setEngineState({ status: 'playing', errorMessage: null });
    });
    audio.addEventListener('pause', () => {
      if (this.activeBackend !== 'html') return;
      if (!audio.ended && this.engineState.status !== 'idle') {
        this.setEngineState({ status: 'paused' });
      }
    });
    audio.addEventListener('waiting', () => {
      if (this.activeBackend !== 'html') return;
      if (!audio.paused) {
        this.setEngineState({ status: 'loading' });
      }
    });
    audio.addEventListener('loadedmetadata', () => {
      if (this.activeBackend !== 'html') return;
      this.setProgressState(audio.currentTime, audio.duration);
    });
    audio.addEventListener('timeupdate', () => {
      if (this.activeBackend !== 'html') return;
      this.setProgressState(audio.currentTime, audio.duration);
    });
    audio.addEventListener('progress', () => {
      if (this.activeBackend !== 'html') return;
      if (audio.duration > 0 && audio.buffered.length > 0) {
        const end = audio.buffered.end(audio.buffered.length - 1);
        this.setEngineState({ bufferRatio: Math.max(0, Math.min(1, end / audio.duration)) });
      }
    });
    audio.addEventListener('ended', () => {
      if (this.activeBackend !== 'html') return;
      this.setEngineState({ status: 'stopped' });
      for (const cb of this.trackEndListeners) cb();
    });
    audio.addEventListener('error', () => {
      if (this.activeBackend !== 'html') return;
      this.setEngineState({
        status: 'error',
        errorMessage:
          'This audio format requires the VANTA desktop app for native decoding.',
      });
    });

    this.htmlAudio = audio;
    return audio;
  }

  subscribeEngine = (listener: Listener): VoidUnsubscribe => {
    this.engineListeners.add(listener);
    return () => this.engineListeners.delete(listener);
  };

  subscribeProgress = (listener: Listener): VoidUnsubscribe => {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  };

  onTrackEnd(cb: () => void): VoidUnsubscribe {
    this.trackEndListeners.add(cb);
    return () => this.trackEndListeners.delete(cb);
  }

  getEngineSnapshot = (): EngineSnapshot => this.engineState;

  getProgressSnapshot = (): ProgressSnapshot => this.progressState;

  async playTrack(track: Track): Promise<void> {
    this.activeTrack = track;
    this.progressState = { currentTime: 0, duration: track.duration || 0 };
    this.emitProgress();

    this.setEngineState({
      activeTrackId: track.id,
      status: 'loading',
      errorMessage: null,
      bufferRatio: 0,
      liveCodec: track.codec,
      liveSampleRate: track.sampleRate,
      liveBitDepth: track.bitDepth,
      liveAtmosObjects: track.atmosObjects,
    });

    const bridge = window.voidAudio;

    // 1. Native VOID-ENGINE path playback (strictly absolute OS paths or remote URLs — NEVER blob: or bare filenames)
    if (bridge && (track.source.kind === 'native-path' || track.source.kind === 'remote-r2')) {
      const sourceStr =
        track.source.kind === 'native-path'
          ? normalizeLocalPath(track.source.path)
          : track.source.url;

      if (track.source.kind === 'native-path' && !isAbsoluteOsPath(sourceStr)) {
        this.setEngineState({
          status: 'error',
          errorMessage:
            'Invalid local path. Use Upload / Select Audio Files, Add Folder, or drag files directly from Finder.',
        });
        return;
      }

      this.htmlAudio?.pause();
      this.activeBackend = 'native';

      try {
        await bridge.play({ source: sourceStr });
        this.setEngineState({ status: 'playing', errorMessage: null });
      } catch (err) {
        this.setEngineState({
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Failed to start native playback',
        });
      }
      return;
    }

    // 2. Browser File object without an OS path while inside VOID-ENGINE:
    // NEVER send blob: URLs or bare filenames to window.voidAudio.
    // Route standard formats to HTML5 <audio> fallback; guide user for DSD/Atmos.
    if (bridge && track.source.kind === 'browser-file') {
      try {
        await bridge.stop();
      } catch {
        // Ignore
      }

      if (
        track.tier === 'dsd' ||
        track.tier === 'atmos' ||
        !BROWSER_PLAYABLE_EXTS.has(track.extension.toLowerCase())
      ) {
        this.activeBackend = 'native';
        this.setEngineState({
          status: 'error',
          errorMessage:
            'This file has no OS disk path. Use Upload / Select Audio Files, Add Folder, or drag files directly from Finder for native playback.',
        });
        return;
      }
    }

    // 3. HTML5 <audio> playback (standard browser mode or browser-file standard fallback)
    const audio = this.ensureHtmlAudio();
    if (!audio) return;

    if (track.source.kind === 'native-path') {
      this.setEngineState({
        status: 'error',
        errorMessage:
          'Local OS file paths require the VANTA desktop app. Select files using the picker in browser mode.',
      });
      return;
    }

    if (track.tier === 'dsd') {
      this.setEngineState({
        status: 'error',
        errorMessage:
          'DSD (.dsf / .dff) playback requires the VANTA desktop app (Native DoP / PCM Decimation).',
      });
      return;
    }

    const url =
      track.source.kind === 'browser-file'
        ? track.source.objectUrl
        : track.source.kind === 'remote-r2'
          ? track.source.url
          : '';

    if (!url) return;

    this.activeBackend = 'html';
    audio.volume = this.engineState.muted ? 0 : this.engineState.volume;
    audio.src = url;
    try {
      await audio.play();
      this.setEngineState({ status: 'playing', errorMessage: null });
    } catch (err) {
      this.setEngineState({
        status: 'error',
        errorMessage:
          err instanceof Error
            ? err.message
            : 'Browser cannot decode this format. Open in the VANTA desktop app for DSD and Dolby Atmos.',
      });
    }
  }

  async pause(): Promise<void> {
    if (this.activeBackend === 'native' && window.voidAudio) {
      await window.voidAudio.pause();
      this.setEngineState({ status: 'paused' });
      return;
    }
    this.htmlAudio?.pause();
    this.setEngineState({ status: 'paused' });
  }

  async resume(): Promise<void> {
    if (this.activeBackend === 'native' && window.voidAudio) {
      await window.voidAudio.resume();
      this.setEngineState({ status: 'playing', errorMessage: null });
      return;
    }
    const audio = this.ensureHtmlAudio();
    if (!audio) return;
    if (!audio.src && this.activeTrack) {
      await this.playTrack(this.activeTrack);
      return;
    }
    try {
      await audio.play();
      this.setEngineState({ status: 'playing', errorMessage: null });
    } catch (err) {
      this.setEngineState({
        status: 'error',
        errorMessage:
          err instanceof Error
            ? err.message
            : 'Browser cannot decode this format. Open in the VANTA desktop app.',
      });
    }
  }

  async togglePlayPause(): Promise<void> {
    const isActuallyPlaying =
      this.engineState.status === 'playing' ||
      (this.activeBackend === 'html' &&
        Boolean(this.htmlAudio && !this.htmlAudio.paused && !this.htmlAudio.ended && this.htmlAudio.src));

    if (isActuallyPlaying) {
      await this.pause();
      return;
    }

    if (this.engineState.status === 'error' && this.activeTrack) {
      await this.playTrack(this.activeTrack);
      return;
    }

    await this.resume();
  }

  async stop(): Promise<void> {
    if (this.activeBackend === 'native' && window.voidAudio) {
      await window.voidAudio.stop();
    } else if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.currentTime = 0;
    }
    this.setProgressState(0, this.progressState.duration);
    this.setEngineState({ status: 'stopped' });
  }

  async seek(seconds: number): Promise<void> {
    const clamped = Math.max(0, Math.min(seconds, this.progressState.duration || seconds));
    this.setProgressState(clamped, this.progressState.duration);
    if (this.activeBackend === 'native' && window.voidAudio) {
      await window.voidAudio.seek(clamped);
      return;
    }
    if (this.htmlAudio && Number.isFinite(clamped)) {
      this.htmlAudio.currentTime = clamped;
    }
  }

  async setVolume(volume: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, volume));
    if (clamped > 0) this.lastVolumeBeforeMute = clamped;
    this.setEngineState({ volume: clamped, muted: clamped === 0 });
    if (window.voidAudio) {
      await window.voidAudio.setVolume(clamped);
    }
    if (this.htmlAudio) {
      this.htmlAudio.volume = clamped;
    }
  }

  async toggleMute(): Promise<void> {
    if (this.engineState.muted || this.engineState.volume === 0) {
      await this.setVolume(this.lastVolumeBeforeMute || 0.85);
    } else {
      this.lastVolumeBeforeMute = this.engineState.volume;
      await this.setVolume(0);
    }
  }

  private updateDsp(patch: Partial<DspSettings>): DspSettings {
    const nextDsp: DspSettings = { ...this.engineState.dsp, ...patch };
    persistDsp(nextDsp);
    this.setEngineState({ dsp: nextDsp });
    return nextDsp;
  }

  async setAtmosMode(mode: VoidAtmosMode): Promise<void> {
    this.updateDsp({ atmosMode: mode });
    if (window.voidAudio?.atmosSupported && window.voidAudio.setAtmosMode) {
      await window.voidAudio.setAtmosMode(mode);
    }
  }

  async setEqBand(index: number, gainDb: number): Promise<void> {
    const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
    const nextBands = this.engineState.dsp.eqBands.map((band, i) =>
      i === index ? { ...band, gainDb: clamped } : band
    );
    this.updateDsp({ eqBands: nextBands });
    if (window.voidAudio?.setEq) {
      await window.voidAudio.setEq(nextBands);
    }
  }

  async resetEq(): Promise<void> {
    const flat = DEFAULT_EQ_BANDS.map((b) => ({ ...b }));
    this.updateDsp({ eqBands: flat });
    if (window.voidAudio?.setEq) {
      await window.voidAudio.setEq(flat);
    }
  }

  async setLoudnessNormalization(enabled: boolean): Promise<void> {
    this.updateDsp({ loudnessNormalization: enabled });
    if (window.voidAudio?.setLoudnessNormalization) {
      await window.voidAudio.setLoudnessNormalization(enabled, -14);
    }
  }

  async setTruePeakLimiter(enabled: boolean): Promise<void> {
    this.updateDsp({ truePeakLimiter: enabled });
    if (window.voidAudio?.setTruePeakLimiter) {
      await window.voidAudio.setTruePeakLimiter(enabled, -1.0);
    }
  }

  async setBitPerfect(enabled: boolean): Promise<void> {
    this.updateDsp({ bitPerfect: enabled });
    if (window.voidAudio?.setBitPerfect) {
      await window.voidAudio.setBitPerfect(enabled);
    }
  }

  async refreshOutputDevices(): Promise<void> {
    if (!window.voidAudio?.listOutputDevices) return;
    try {
      const devices = await window.voidAudio.listOutputDevices();
      if (Array.isArray(devices) && devices.length > 0) {
        const defaultDev = devices.find((d) => d.isDefault) ?? devices[0];
        const hasSelected = devices.some((d) => d.id === this.engineState.dsp.selectedDeviceId);
        this.setEngineState({
          outputDevices: devices,
          dsp: {
            ...this.engineState.dsp,
            selectedDeviceId: hasSelected ? this.engineState.dsp.selectedDeviceId : defaultDev.id,
          },
        });
      }
    } catch {
      // Keep default output device list on error
    }
  }

  async selectOutputDevice(deviceId: string): Promise<void> {
    this.updateDsp({ selectedDeviceId: deviceId });
    if (window.voidAudio?.selectOutputDevice) {
      await window.voidAudio.selectOutputDevice(deviceId);
    }
  }

  dispose(): void {
    for (const unsub of this.nativeUnsubs) unsub();
    this.nativeUnsubs = [];
  }
}

export const audioEngine = new AudioEngineController();
