import type { DspSettings, EngineSnapshot, ProgressSnapshot, Track } from '../types/music';
import type {
  VoidAtmosEngine,
  VoidAtmosMode,
  VoidAtmosProfile,
  VoidEqBand,
  VoidPlaybackStatus,
  VoidProgressEvent,
  VoidStateChangeEvent,
  VoidUnsubscribe,
} from '../types/voidAudio';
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
const ATMOS_ENGINE_STORAGE_KEY = 'vanta.atmosEngine';
const ATMOS_PROFILE_STORAGE_KEY = 'vanta.atmosProfile';

function normalizeAtmosEngine(raw: unknown): VoidAtmosEngine | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'native') return 'native';
  if (lower === 'vanta') return 'vanta';
  return null;
}

function normalizeAtmosProfile(raw: unknown): VoidAtmosProfile | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'intimate' || lower === 'studio' || lower === 'cinema') {
    return lower;
  }
  return null;
}

function loadSavedAtmosEngine(): VoidAtmosEngine | null {
  try {
    return normalizeAtmosEngine(localStorage.getItem(ATMOS_ENGINE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function persistAtmosEngine(engine: VoidAtmosEngine): void {
  try {
    localStorage.setItem(ATMOS_ENGINE_STORAGE_KEY, engine);
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedAtmosProfile(): VoidAtmosProfile | null {
  try {
    return normalizeAtmosProfile(localStorage.getItem(ATMOS_PROFILE_STORAGE_KEY));
  } catch {
    return null;
  }
}

function persistAtmosProfile(profile: VoidAtmosProfile): void {
  try {
    localStorage.setItem(ATMOS_PROFILE_STORAGE_KEY, profile);
  } catch {
    // Ignore storage quota errors
  }
}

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
const NATIVE_POLL_INTERVAL_MS = 250;
const NATIVE_PROGRESS_STALE_MS = 600;

function normalizePlaybackStatus(raw: unknown): VoidPlaybackStatus | null {
  if (typeof raw !== 'string') return null;
  switch (raw.trim().toLowerCase()) {
    case 'playing':
      return 'playing';
    case 'paused':
      return 'paused';
    case 'loading':
    case 'buffering':
      return 'loading';
    case 'idle':
      return 'idle';
    case 'stopped':
    case 'ended':
      return 'stopped';
    case 'error':
      return 'error';
    default:
      return null;
  }
}

function finiteNumber(...candidates: unknown[]): number | undefined {
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return undefined;
}

function extractProgressMetrics(evt: VoidProgressEvent | VoidStateChangeEvent | null | undefined): {
  currentTime?: number;
  duration?: number;
  bufferRatio?: number;
} {
  if (!evt || typeof evt !== 'object') return {};

  const currentTime = finiteNumber(evt.positionSec, evt.currentTime, evt.position);
  const duration = finiteNumber(evt.durationSec, evt.duration);

  let bufferRatio = finiteNumber(evt.bufferRatio);
  if (bufferRatio === undefined) {
    const bufferedBytes = finiteNumber(evt.bufferedBytes);
    const totalBytes = finiteNumber(evt.totalBytes);
    if (bufferedBytes !== undefined && totalBytes !== undefined && totalBytes > 0) {
      bufferRatio = bufferedBytes / totalBytes;
    }
  }

  return { currentTime, duration, bufferRatio };
}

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
  private lastNativeProgressAt = 0;
  private seekLockUntil = 0;
  private seekLockTarget: number | null = null;
  private activeSwitchId = 0;
  private activeTrackSourcePath: string | null = null;
  private activeTrackGeneration: number | null = null;
  private trackSwitchLockUntil = 0;
  private lastPreloadedPath: string | null = null;
  private nativePollTimer: ReturnType<typeof setInterval> | null = null;
  private nativePollInFlight = false;

  private engineState: EngineSnapshot;
  private progressState: ProgressSnapshot = {
    currentTime: 0,
    duration: 0,
    switchId: 0,
    updatedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  };

  constructor() {
    const native = typeof window !== 'undefined' ? window.voidAudio : undefined;
    const savedDsp = loadSavedDsp();
    const savedAtmosEngine = loadSavedAtmosEngine();
    const savedAtmosProfile = loadSavedAtmosProfile();

    this.activeBackend = native ? 'native' : 'html';
    this.engineState = {
      mode: native ? 'native' : 'browser',
      atmosSupported: Boolean(native?.atmosSupported),
      nativeAtmosSupported: false,
      atmosEngine: savedAtmosEngine ?? 'vanta',
      activeAtmosEngine: null,
      atmosProfile: savedAtmosProfile ?? 'studio',
      status: 'idle',
      activeTrackId: null,
      activeSwitchId: 0,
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
    if (this.activeBackend === 'native' && this.engineState.status === 'playing') {
      this.startNativeProgressPoll();
    } else {
      this.stopNativeProgressPoll();
    }
    this.emitEngine();
  }

  private shouldIgnorePreSeekTick(incomingTime: number): boolean {
    if (this.seekLockTarget === null || Date.now() >= this.seekLockUntil) {
      this.seekLockUntil = 0;
      this.seekLockTarget = null;
      return false;
    }
    // Engine has caught up to the seek target — release optimistic lock early
    if (Math.abs(incomingTime - this.seekLockTarget) <= 1.5) {
      this.seekLockUntil = 0;
      this.seekLockTarget = null;
      return false;
    }
    return true;
  }

  private isStaleTrackEvent(
    evt: VoidStateChangeEvent | VoidProgressEvent | null | undefined,
    incomingTime?: number
  ): boolean {
    if (!evt || typeof evt !== 'object') return false;

    const rawPath = evt.trackPath ?? evt.source;
    const evtPath =
      typeof rawPath === 'string' && rawPath.trim() ? normalizeLocalPath(rawPath) : null;
    const evtGen =
      typeof evt.trackGeneration === 'number' && Number.isFinite(evt.trackGeneration)
        ? evt.trackGeneration
        : null;

    if (this.activeTrackSourcePath && evtPath && evtPath !== this.activeTrackSourcePath) {
      return true;
    }

    if (evtGen !== null) {
      if (this.activeTrackGeneration !== null && evtGen < this.activeTrackGeneration) {
        return true;
      }
      if (this.activeTrackGeneration === null || evtGen > this.activeTrackGeneration) {
        this.activeTrackGeneration = evtGen;
        this.trackSwitchLockUntil = 0;
      }
    } else if (evtPath && this.activeTrackSourcePath && evtPath === this.activeTrackSourcePath) {
      this.trackSwitchLockUntil = 0;
    }

    // Immediately after switching tracks, reject any stale pre-switch tick carrying an old mid-track timestamp
    if (Date.now() < this.trackSwitchLockUntil && typeof incomingTime === 'number') {
      if (incomingTime > 2.0) {
        return true;
      }
      if (incomingTime <= 1.5) {
        this.trackSwitchLockUntil = 0;
      }
    }

    return false;
  }

  private setProgressState(currentTime: number, duration?: number, force = false): void {
    if (!Number.isFinite(currentTime)) return;
    const safeCurrent = Math.max(0, currentTime);
    const nextDuration =
      typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? duration
        : this.progressState.duration;
    if (
      !force &&
      Math.abs(safeCurrent - this.progressState.currentTime) < 0.04 &&
      nextDuration === this.progressState.duration &&
      this.progressState.switchId === this.activeSwitchId
    ) {
      return;
    }
    this.progressState = {
      currentTime: safeCurrent,
      duration: nextDuration,
      switchId: this.activeSwitchId,
      updatedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    this.emitProgress();
  }

  private extractAtmosEnginePatch(
    evt: VoidStateChangeEvent | null | undefined
  ): Partial<EngineSnapshot> {
    if (!evt || typeof evt !== 'object') return {};
    const patch: Partial<EngineSnapshot> = {};

    if (typeof evt.atmosSupported === 'boolean') {
      patch.atmosSupported = evt.atmosSupported;
    }
    if (typeof evt.nativeAtmosSupported === 'boolean') {
      patch.nativeAtmosSupported = evt.nativeAtmosSupported;
    }
    const atmosEngine = normalizeAtmosEngine(evt.atmosEngine);
    if (atmosEngine) {
      patch.atmosEngine = atmosEngine;
    }
    if (evt.activeAtmosEngine === null) {
      patch.activeAtmosEngine = null;
    } else {
      const active = normalizeAtmosEngine(evt.activeAtmosEngine);
      if (active) {
        patch.activeAtmosEngine = active;
      }
    }
    const atmosProfile = normalizeAtmosProfile(evt.atmosProfile);
    if (atmosProfile) {
      patch.atmosProfile = atmosProfile;
    }

    return patch;
  }

  private async refreshNativeState(expectedSwitchId?: number): Promise<void> {
    const bridge = typeof window !== 'undefined' ? window.voidAudio : undefined;
    if (!bridge?.getState) return;
    const switchAtCall = expectedSwitchId ?? this.activeSwitchId;
    try {
      const snap = await bridge.getState();
      if (!snap || typeof snap !== 'object') return;
      if (switchAtCall !== this.activeSwitchId) return;
      if (this.isStaleTrackEvent(snap)) return;

      const patch = this.extractAtmosEnginePatch(snap);
      const codec = snap.codec ?? snap.codecBadge;
      if (codec) patch.liveCodec = codec;
      if (typeof snap.sampleRate === 'number' && snap.sampleRate > 0) {
        patch.liveSampleRate = snap.sampleRate;
      }
      if (typeof snap.bitDepth === 'number' && snap.bitDepth > 0) {
        patch.liveBitDepth = snap.bitDepth;
      }
      const atmosObjects = snap.atmosObjects ?? snap.atmosObjectCount;
      if (typeof atmosObjects === 'number') {
        patch.liveAtmosObjects = atmosObjects;
      }
      const snapError =
        typeof snap.error === 'string' && snap.error.trim()
          ? snap.error.trim()
          : typeof snap.errorMessage === 'string' && snap.errorMessage.trim()
            ? snap.errorMessage.trim()
            : null;
      if (snapError) {
        patch.status = 'error';
        patch.errorMessage = snapError;
      } else if (snap.loading === true) {
        patch.status = 'loading';
      }
      if (Object.keys(patch).length > 0) {
        this.setEngineState(patch);
      }
    } catch {
      // Ignore transient state refresh errors
    }
  }

  private startNativeProgressPoll(): void {
    if (this.nativePollTimer !== null) return;
    const bridge = typeof window !== 'undefined' ? window.voidAudio : undefined;
    if (!bridge || (!bridge.getState && !bridge.getPosition)) return;

    this.nativePollTimer = setInterval(() => {
      if (this.activeBackend !== 'native' || this.engineState.status !== 'playing') {
        this.stopNativeProgressPoll();
        return;
      }
      // Only poll as a lightweight fallback when native onProgress events aren't arriving
      if (Date.now() - this.lastNativeProgressAt < NATIVE_PROGRESS_STALE_MS) {
        return;
      }
      if (this.nativePollInFlight) return;
      this.nativePollInFlight = true;
      const switchAtCall = this.activeSwitchId;

      void (async () => {
        try {
          if (bridge.getState) {
            const snap = await bridge.getState();
            if (this.activeBackend !== 'native' || switchAtCall !== this.activeSwitchId) return;
            const { currentTime, duration, bufferRatio } = extractProgressMetrics(snap);
            if (this.isStaleTrackEvent(snap, currentTime)) return;
            if (currentTime !== undefined && !this.shouldIgnorePreSeekTick(currentTime)) {
              this.setProgressState(currentTime, duration);
            } else if (duration !== undefined && duration > 0) {
              this.setProgressState(this.progressState.currentTime, duration);
            }
            const patch = this.extractAtmosEnginePatch(snap);
            if (bufferRatio !== undefined) {
              const clamped = Math.max(0, Math.min(1, bufferRatio));
              if (Math.abs(clamped - this.engineState.bufferRatio) >= 0.02) {
                patch.bufferRatio = clamped;
              }
            }
            const snapError =
              typeof snap?.error === 'string' && snap.error.trim()
                ? snap.error.trim()
                : typeof snap?.errorMessage === 'string' && snap.errorMessage.trim()
                  ? snap.errorMessage.trim()
                  : null;
            if (snapError) {
              patch.status = 'error';
              patch.errorMessage = snapError;
            } else if (snap?.loading === true) {
              patch.status = 'loading';
            } else {
              const nextStatus = normalizePlaybackStatus(snap?.status ?? snap?.state);
              if (nextStatus && nextStatus !== this.engineState.status && nextStatus !== 'idle') {
                patch.status = nextStatus;
              }
            }
            const hasChanges = Object.entries(patch).some(
              ([k, v]) => this.engineState[k as keyof EngineSnapshot] !== v
            );
            if (hasChanges) {
              this.setEngineState(patch);
            }
          } else if (bridge.getPosition) {
            const pos = await bridge.getPosition();
            if (this.activeBackend !== 'native' || switchAtCall !== this.activeSwitchId) return;
            if (
              typeof pos === 'number' &&
              Number.isFinite(pos) &&
              !(Date.now() < this.trackSwitchLockUntil && pos > 2.0) &&
              !this.shouldIgnorePreSeekTick(pos)
            ) {
              this.setProgressState(pos);
            }
          }
        } catch {
          // Ignore transient bridge polling errors
        } finally {
          this.nativePollInFlight = false;
        }
      })();
    }, NATIVE_POLL_INTERVAL_MS);
  }

  private stopNativeProgressPoll(): void {
    if (this.nativePollTimer !== null) {
      clearInterval(this.nativePollTimer);
      this.nativePollTimer = null;
    }
    this.nativePollInFlight = false;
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
        const evtObj = evt && typeof evt === 'object' ? evt : null;
        const { currentTime, duration } = extractProgressMetrics(evtObj);
        if (evtObj && this.isStaleTrackEvent(evtObj, currentTime)) return;

        const normalizedStatus = normalizePlaybackStatus(
          typeof evt === 'string' ? evt : (evt?.status ?? evt?.state)
        );

        const patch: Partial<EngineSnapshot> =
          evtObj ? this.extractAtmosEnginePatch(evtObj) : {};
        const evtError =
          evtObj && typeof evtObj.error === 'string' && evtObj.error.trim()
            ? evtObj.error.trim()
            : evtObj && typeof evtObj.errorMessage === 'string' && evtObj.errorMessage.trim()
              ? evtObj.errorMessage.trim()
              : null;

        if (evtError) {
          patch.status = 'error';
          patch.errorMessage = evtError;
        } else if (evtObj?.loading === true && normalizedStatus !== 'playing') {
          patch.status = 'loading';
          patch.errorMessage = null;
        } else if (normalizedStatus) {
          patch.status = normalizedStatus;
          if (normalizedStatus !== 'error') {
            patch.errorMessage = null;
          }
        }

        if (evtObj) {
          const codec = evtObj.codec ?? evtObj.codecBadge;
          if (codec) patch.liveCodec = codec;
          if (typeof evtObj.sampleRate === 'number' && evtObj.sampleRate > 0) {
            patch.liveSampleRate = evtObj.sampleRate;
          }
          if (typeof evtObj.bitDepth === 'number' && evtObj.bitDepth > 0) {
            patch.liveBitDepth = evtObj.bitDepth;
          }
          const atmosObjects = evtObj.atmosObjects ?? evtObj.atmosObjectCount;
          if (typeof atmosObjects === 'number') {
            patch.liveAtmosObjects = atmosObjects;
          }
          const bitPerfectActive = evtObj.bitPerfectActive ?? evtObj.bitPerfect;
          if (typeof bitPerfectActive === 'boolean') {
            patch.bitPerfectActive = bitPerfectActive;
          }
          const dopActive = evtObj.dopActive ?? evtObj.isDop;
          if (typeof dopActive === 'boolean') {
            patch.dopActive = dopActive;
          }

          if (currentTime !== undefined) {
            this.lastNativeProgressAt = Date.now();
            if (!this.shouldIgnorePreSeekTick(currentTime)) {
              this.setProgressState(currentTime, duration);
            } else if (duration !== undefined && duration > 0) {
              this.setProgressState(this.progressState.currentTime, duration);
            }
          } else if (duration !== undefined && duration > 0) {
            this.setProgressState(this.progressState.currentTime, duration);
          }
        }

        if (Object.keys(patch).length > 0) {
          this.setEngineState(patch);
        }
      })
    );

    addUnsub(
      bridge.onProgress?.((evt) => {
        if (this.activeBackend !== 'native') return;
        const { currentTime, duration, bufferRatio } = extractProgressMetrics(evt);
        if (this.isStaleTrackEvent(evt, currentTime)) return;
        this.lastNativeProgressAt = Date.now();
        if (currentTime !== undefined) {
          if (!this.shouldIgnorePreSeekTick(currentTime)) {
            this.setProgressState(currentTime, duration);
          } else if (duration !== undefined && duration > 0) {
            this.setProgressState(this.progressState.currentTime, duration);
          }
        } else if (duration !== undefined && duration > 0) {
          this.setProgressState(this.progressState.currentTime, duration);
        }
        if (bufferRatio !== undefined) {
          const clamped = Math.max(0, Math.min(1, bufferRatio));
          if (Math.abs(clamped - this.engineState.bufferRatio) >= 0.02) {
            this.setEngineState({ bufferRatio: clamped });
          }
        }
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
          errorMessage: evt?.message || 'Native audio engine error',
        });
      })
    );

    addUnsub(
      bridge.onBufferUpdate?.((evt) => {
        if (this.activeBackend !== 'native') return;
        let ratio = finiteNumber(evt?.bufferRatio);
        if (ratio === undefined) {
          const buffered = finiteNumber(evt?.bufferedBytes);
          const total = finiteNumber(evt?.totalBytes);
          if (buffered !== undefined && total !== undefined && total > 0) {
            ratio = buffered / total;
          }
        }
        if (ratio !== undefined) {
          const clamped = Math.max(0, Math.min(1, ratio));
          if (Math.abs(clamped - this.engineState.bufferRatio) >= 0.02) {
            this.setEngineState({ bufferRatio: clamped });
          }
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
      // Inspect native engine capabilities first (including hardware-gated nativeAtmosSupported)
      let nativeAtmosSupported = false;
      if (bridge.getState) {
        const snap = await bridge.getState();
        nativeAtmosSupported = snap?.nativeAtmosSupported === true;
        const patch = this.extractAtmosEnginePatch(snap);
        patch.nativeAtmosSupported = nativeAtmosSupported;

        // Respect the engine's initial default ("native" when supported) unless the user explicitly saved a choice
        const explicitSavedEngine = loadSavedAtmosEngine();
        let needsRefresh = false;
        if (nativeAtmosSupported) {
          if (explicitSavedEngine !== null) {
            patch.atmosEngine = explicitSavedEngine;
          } else {
            patch.atmosEngine = normalizeAtmosEngine(snap?.atmosEngine) ?? 'native';
          }
        } else {
          patch.atmosEngine = 'vanta';
        }

        // Restore explicit Spatial Immersion BRIR profile if saved; otherwise adopt engine default
        const explicitSavedProfile = loadSavedAtmosProfile();
        if (explicitSavedProfile !== null) {
          patch.atmosProfile = explicitSavedProfile;
        } else {
          patch.atmosProfile = normalizeAtmosProfile(snap?.atmosProfile) ?? 'studio';
        }

        this.setEngineState(patch);

        if (nativeAtmosSupported && explicitSavedEngine !== null && bridge.setAtmosEngine) {
          await bridge.setAtmosEngine(explicitSavedEngine);
          needsRefresh = true;
        }
        if (explicitSavedProfile !== null && bridge.setAtmosProfile) {
          await bridge.setAtmosProfile(explicitSavedProfile);
          needsRefresh = true;
        }
        if (needsRefresh) {
          await this.refreshNativeState();
        }
      }

      await bridge.setVolume(volume);
      if ((this.engineState.atmosSupported || bridge.atmosSupported) && bridge.setAtmosMode) {
        await bridge.setAtmosMode(dsp.atmosMode);
      }
      if (bridge.setEq) {
        await bridge.setEq(dsp.eqBands);
      }
      if (bridge.setLoudnessNorm) {
        await bridge.setLoudnessNorm(dsp.loudnessNormalization, -14);
      } else if (bridge.setLoudnessNormalization) {
        await bridge.setLoudnessNormalization(dsp.loudnessNormalization, -14);
      }
      if (bridge.setLimiter) {
        await bridge.setLimiter(dsp.truePeakLimiter, -1.0);
      } else if (bridge.setTruePeakLimiter) {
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
    // Increment switch generation and synchronously snap progress to 0:00 before any async work
    const mySwitchId = ++this.activeSwitchId;
    this.activeTrack = track;
    this.activeTrackSourcePath =
      track.source.kind === 'native-path'
        ? normalizeLocalPath(track.source.path)
        : track.source.kind === 'remote-r2'
          ? track.source.url
          : null;
    this.lastNativeProgressAt = 0;
    this.seekLockUntil = 0;
    this.seekLockTarget = null;
    this.trackSwitchLockUntil = Date.now() + 900;

    this.progressState = {
      currentTime: 0,
      duration: track.duration || 0,
      switchId: mySwitchId,
      updatedAt: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    this.emitProgress();

    const isAtmosTrack = track.tier === 'atmos' || Boolean(track.isAtmos);
    this.setEngineState({
      activeTrackId: track.id,
      activeSwitchId: mySwitchId,
      status: 'loading',
      errorMessage: null,
      bufferRatio: 0,
      liveCodec: track.codec,
      liveSampleRate: track.sampleRate,
      liveBitDepth: track.bitDepth,
      liveAtmosObjects: track.atmosObjects,
      activeAtmosEngine: isAtmosTrack
        ? this.engineState.nativeAtmosSupported
          ? this.engineState.atmosEngine
          : 'vanta'
        : null,
    });

    const bridge = window.voidAudio;

    // 1. Native VOID-ENGINE path playback (strictly absolute OS paths or remote URLs — NEVER blob: or bare filenames)
    if (bridge && (track.source.kind === 'native-path' || track.source.kind === 'remote-r2')) {
      const sourceStr =
        track.source.kind === 'native-path'
          ? normalizeLocalPath(track.source.path)
          : track.source.url;

      if (track.source.kind === 'native-path' && !isAbsoluteOsPath(sourceStr)) {
        if (mySwitchId !== this.activeSwitchId) return;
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
        if (mySwitchId !== this.activeSwitchId) return;
        this.setEngineState({ status: 'playing', errorMessage: null });
        void this.refreshNativeState(mySwitchId);
      } catch (err) {
        if (mySwitchId !== this.activeSwitchId) return;
        const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Failed to start native playback';
        console.error('[VANTA] window.voidAudio.play failed:', sourceStr, err);
        this.setEngineState({
          status: 'error',
          errorMessage: msg,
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
    // Update UI state optimistically so Pause responds instantaneously
    this.setEngineState({ status: 'paused' });
    if (this.activeBackend === 'native' && window.voidAudio) {
      try {
        await window.voidAudio.pause();
      } catch (err) {
        this.setEngineState({
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Failed to pause native playback',
        });
      }
      return;
    }
    this.htmlAudio?.pause();
  }

  async resume(): Promise<void> {
    if (this.activeBackend === 'native' && window.voidAudio) {
      this.setEngineState({ status: 'playing', errorMessage: null });
      try {
        await window.voidAudio.resume();
      } catch (err) {
        this.setEngineState({
          status: 'error',
          errorMessage: err instanceof Error ? err.message : 'Failed to resume native playback',
        });
      }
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
    const normalized = normalizePlaybackStatus(this.engineState.status);
    const isActuallyPlaying =
      normalized === 'playing' ||
      (this.activeBackend === 'html' &&
        Boolean(
          this.htmlAudio && !this.htmlAudio.paused && !this.htmlAudio.ended && this.htmlAudio.src
        ));

    if (isActuallyPlaying) {
      await this.pause();
      return;
    }

    if (
      (normalized === 'error' || normalized === 'stopped' || normalized === 'idle') &&
      this.activeTrack
    ) {
      await this.playTrack(this.activeTrack);
      return;
    }

    await this.resume();
  }

  async stop(): Promise<void> {
    this.setEngineState({ status: 'stopped', activeAtmosEngine: null });
    if (this.activeBackend === 'native' && window.voidAudio) {
      try {
        await window.voidAudio.stop();
      } catch {
        // Ignore stop errors
      }
    } else if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.currentTime = 0;
    }
    this.setProgressState(0, this.progressState.duration, true);
  }

  async seek(seconds: number, durationHint?: number): Promise<void> {
    if (!Number.isFinite(seconds)) return;
    const effectiveDuration =
      this.progressState.duration > 0
        ? this.progressState.duration
        : typeof durationHint === 'number' && Number.isFinite(durationHint) && durationHint > 0
          ? durationHint
          : 0;
    const targetSec =
      effectiveDuration > 0
        ? Math.max(0, Math.min(seconds, effectiveDuration))
        : Math.max(0, seconds);

    // Hold a 550 ms optimistic lock so stale pre-seek engine ticks don't snap the slider back
    this.seekLockUntil = Date.now() + 550;
    this.seekLockTarget = targetSec;
    this.trackSwitchLockUntil = 0;
    this.lastNativeProgressAt = Date.now();
    this.setProgressState(targetSec, effectiveDuration || this.progressState.duration, true);

    if (this.activeBackend === 'native' && window.voidAudio) {
      try {
        await window.voidAudio.seek(targetSec);
      } catch (err) {
        console.error('[VANTA] window.voidAudio.seek failed:', targetSec, err);
      }
      return;
    }
    if (this.htmlAudio && Number.isFinite(targetSec)) {
      this.htmlAudio.currentTime = targetSec;
    }
  }

  preloadTrack(track: Track | null | undefined): void {
    if (!track || track.source.kind !== 'native-path') return;
    const path = normalizeLocalPath(track.source.path);
    if (!isAbsoluteOsPath(path) || path === this.lastPreloadedPath) return;
    const preloader = window.voidAudio?.preloadTrack;
    if (typeof preloader !== 'function') return;
    this.lastPreloadedPath = path;
    try {
      const result = preloader(path);
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch(() => {
          // Silent prefetch failure
        });
      }
    } catch {
      // Silent prefetch failure
    }
  }

  async setVolume(volume: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, Math.round(volume * 100) / 100));
    if (clamped > 0) this.lastVolumeBeforeMute = clamped;
    this.setEngineState({ volume: clamped, muted: clamped === 0 });
    if (window.voidAudio) {
      await window.voidAudio.setVolume(clamped);
    }
    if (this.htmlAudio) {
      this.htmlAudio.volume = clamped;
    }
  }

  adjustVolumeBy(delta: number): number {
    const base = this.engineState.muted ? 0 : this.engineState.volume;
    const next = Math.max(0, Math.min(1, Math.round((base + delta) * 100) / 100));
    void this.setVolume(next);
    return Math.round(next * 100);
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

  async setAtmosEngine(engine: VoidAtmosEngine): Promise<void> {
    persistAtmosEngine(engine);
    const isAtmosActive = Boolean(
      this.activeTrack && (this.activeTrack.tier === 'atmos' || this.activeTrack.isAtmos)
    );
    this.setEngineState({
      atmosEngine: engine,
      ...(isAtmosActive ? { activeAtmosEngine: engine } : {}),
    });

    if (window.voidAudio?.setAtmosEngine) {
      try {
        await window.voidAudio.setAtmosEngine(engine);
        await this.refreshNativeState();
      } catch (err) {
        console.error('[VANTA] window.voidAudio.setAtmosEngine failed:', err);
      }
    }
  }

  async setAtmosProfile(profile: VoidAtmosProfile): Promise<void> {
    persistAtmosProfile(profile);
    this.setEngineState({ atmosProfile: profile });

    if (window.voidAudio?.setAtmosProfile) {
      try {
        await window.voidAudio.setAtmosProfile(profile);
        await this.refreshNativeState();
      } catch (err) {
        console.error('[VANTA] window.voidAudio.setAtmosProfile failed:', err);
      }
    }
  }

  async setAtmosMode(mode: VoidAtmosMode): Promise<void> {
    this.updateDsp({ atmosMode: mode });
    if (
      (this.engineState.atmosSupported || window.voidAudio?.atmosSupported) &&
      window.voidAudio?.setAtmosMode
    ) {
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
    if (window.voidAudio?.setLoudnessNorm) {
      await window.voidAudio.setLoudnessNorm(enabled, -14);
    } else if (window.voidAudio?.setLoudnessNormalization) {
      await window.voidAudio.setLoudnessNormalization(enabled, -14);
    }
  }

  async setTruePeakLimiter(enabled: boolean): Promise<void> {
    this.updateDsp({ truePeakLimiter: enabled });
    if (window.voidAudio?.setLimiter) {
      await window.voidAudio.setLimiter(enabled, -1.0);
    } else if (window.voidAudio?.setTruePeakLimiter) {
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
    this.stopNativeProgressPoll();
    for (const unsub of this.nativeUnsubs) unsub();
    this.nativeUnsubs = [];
  }
}

export const audioEngine = new AudioEngineController();
