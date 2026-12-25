import type { DspSettings, EngineSnapshot, ProgressSnapshot, Track } from '../types/music';
import type { VoidAtmosMode, VoidEqBand, VoidUnsubscribe } from '../types/voidAudio';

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

/**
 * Typed adapter wrapping window.voidAudio (Rust native audio engine + Cavern Atmos decoder)
 * with graceful HTML5 <audio> fallback for standard browser preview.
 *
 * Uses two separate external-store channels (engine state vs. progress time) so
 * continuous playback ticks never trigger unnecessary React re-renders across the UI.
 */
class AudioEngineController {
  private engineListeners = new Set<Listener>();
  private progressListeners = new Set<Listener>();
  private trackEndListeners = new Set<() => void>();
  private nativeUnsubs: VoidUnsubscribe[] = [];
  private htmlAudio: HTMLAudioElement | null = null;
  private activeTrack: Track | null = null;
  private lastVolumeBeforeMute = 0.85;

  private engineState: EngineSnapshot;
  private progressState: ProgressSnapshot = { currentTime: 0, duration: 0 };

  constructor() {
    const native = typeof window !== 'undefined' ? window.voidAudio : undefined;
    const savedDsp = loadSavedDsp();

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
      this.initHtmlFallback();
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
        this.setProgressState(evt.currentTime, evt.duration);
      })
    );

    addUnsub(
      bridge.onTrackEnd?.(() => {
        this.setEngineState({ status: 'stopped' });
        for (const cb of this.trackEndListeners) cb();
      })
    );

    addUnsub(
      bridge.onError?.((evt) => {
        this.setEngineState({
          status: 'error',
          errorMessage: evt.message || 'Native audio engine error',
        });
      })
    );

    addUnsub(
      bridge.onBufferUpdate?.((evt) => {
        const clamped = Math.max(0, Math.min(1, evt.bufferRatio));
        if (Math.abs(clamped - this.engineState.bufferRatio) >= 0.02) {
          this.setEngineState({ bufferRatio: clamped });
        }
      })
    );

    // Apply persisted DSP defaults to the native engine on startup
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

  private initHtmlFallback(): void {
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = this.engineState.volume;

    audio.addEventListener('play', () => {
      this.setEngineState({ status: 'playing', errorMessage: null });
    });
    audio.addEventListener('playing', () => {
      this.setEngineState({ status: 'playing', errorMessage: null });
    });
    audio.addEventListener('pause', () => {
      if (!audio.ended && this.engineState.status !== 'idle') {
        this.setEngineState({ status: 'paused' });
      }
    });
    audio.addEventListener('waiting', () => {
      if (!audio.paused) {
        this.setEngineState({ status: 'loading' });
      }
    });
    audio.addEventListener('loadedmetadata', () => {
      this.setProgressState(audio.currentTime, audio.duration);
    });
    audio.addEventListener('timeupdate', () => {
      this.setProgressState(audio.currentTime, audio.duration);
    });
    audio.addEventListener('progress', () => {
      if (audio.duration > 0 && audio.buffered.length > 0) {
        const end = audio.buffered.end(audio.buffered.length - 1);
        this.setEngineState({ bufferRatio: Math.max(0, Math.min(1, end / audio.duration)) });
      }
    });
    audio.addEventListener('ended', () => {
      this.setEngineState({ status: 'stopped' });
      for (const cb of this.trackEndListeners) cb();
    });
    audio.addEventListener('error', () => {
      this.setEngineState({
        status: 'error',
        errorMessage:
          'Browser preview cannot decode this format natively. Open inside VOID-ENGINE for DSD, Dolby Atmos, and Hi-Res ALAC playback.',
      });
    });

    this.htmlAudio = audio;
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
    if (bridge) {
      const sourceStr =
        track.source.kind === 'native-path'
          ? track.source.path
          : track.source.kind === 'browser-file'
            ? track.source.objectUrl
            : track.source.kind === 'remote-r2'
              ? track.source.url
              : track.source.fileId;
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

    // Standard Browser HTML5 <audio> fallback
    if (!this.htmlAudio) return;

    if (track.source.kind === 'native-path') {
      this.setEngineState({
        status: 'error',
        errorMessage:
          'Local OS file paths require VOID-ENGINE native runtime. In browser preview, select files using the file picker.',
      });
      return;
    }

    if (track.tier === 'dsd') {
      this.setEngineState({
        status: 'error',
        errorMessage:
          'DSD (.dsf / .dff) playback requires VOID-ENGINE native Rust audio engine (Native DoP / PCM Decimation).',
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

    this.htmlAudio.src = url;
    try {
      await this.htmlAudio.play();
    } catch (err) {
      this.setEngineState({
        status: 'error',
        errorMessage:
          err instanceof Error
            ? err.message
            : 'Browser cannot decode this audio format. Use VOID-ENGINE for full audiophile support.',
      });
    }
  }

  async pause(): Promise<void> {
    if (window.voidAudio) {
      await window.voidAudio.pause();
      this.setEngineState({ status: 'paused' });
      return;
    }
    this.htmlAudio?.pause();
  }

  async resume(): Promise<void> {
    if (window.voidAudio) {
      await window.voidAudio.resume();
      this.setEngineState({ status: 'playing', errorMessage: null });
      return;
    }
    if (this.htmlAudio) {
      if (!this.htmlAudio.src && this.activeTrack) {
        await this.playTrack(this.activeTrack);
        return;
      }
      try {
        await this.htmlAudio.play();
        this.setEngineState({ status: 'playing', errorMessage: null });
      } catch (err) {
        this.setEngineState({
          status: 'error',
          errorMessage:
            err instanceof Error
              ? err.message
              : 'Browser cannot decode this audio format. Use VOID-ENGINE for native playback.',
        });
      }
    }
  }

  async togglePlayPause(): Promise<void> {
    const isActuallyPlaying =
      this.engineState.status === 'playing' ||
      Boolean(this.htmlAudio && !this.htmlAudio.paused && !this.htmlAudio.ended && this.htmlAudio.src);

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
    if (window.voidAudio) {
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
    if (window.voidAudio) {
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
      return;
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
