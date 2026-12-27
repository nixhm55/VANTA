import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  FolderKey,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { resolveAtmosBadge } from '../audio/formatClassifier';
import { FormatBadge } from '../components/FormatMarks';
import { LyricsPanel } from '../components/LyricsPanel';
import { ProtectedCover } from '../components/ProtectedCover';
import type { EngineSnapshot, Track } from '../types/music';
import { buildTechSpecReadout, formatDuration } from '../utils/formatTime';

interface PlayerPageProps {
  track: Track;
  queue: Track[];
  engine: EngineSnapshot;
  ambienceEnabled: boolean;
  onSelectTrack: (track: Track) => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenDsp: () => void;
  onAttachLyrics: (trackId: string, rawText: string) => void;
}

interface ScrubbableSeekBarProps {
  trackId: string;
  fallbackDuration: number;
  isPlaying: boolean;
  isLoading: boolean;
}

/**
 * Isolated progress bar subscriber so continuous playback ticks never re-render
 * the Now Playing screen. Uses 60fps requestAnimationFrame DOM interpolation
 * between engine ticks, snaps instantaneously to 0% on track switches with zero
 * backwards animation, and preserves isSeeking/draftTime + 550ms optimistic lock.
 */
function ScrubbableSeekBar({
  trackId,
  fallbackDuration,
  isPlaying,
  isLoading,
}: ScrubbableSeekBarProps) {
  const progress = useSyncExternalStore(
    audioEngine.subscribeProgress,
    audioEngine.getProgressSnapshot
  );

  const [isSeeking, setIsSeeking] = useState(false);
  const [draftTime, setDraftTime] = useState<number | null>(null);
  const isSeekingRef = useRef(false);
  const draftTimeRef = useRef<number | null>(null);

  const barRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const lastRenderedSecRef = useRef<number>(-1);
  const lastSwitchKeyRef = useRef<string>(`${trackId}:${progress.switchId}`);

  const duration =
    Number.isFinite(progress.duration) && progress.duration > 0
      ? progress.duration
      : Number.isFinite(fallbackDuration) && fallbackDuration > 0
        ? fallbackDuration
        : 0;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  const paintVisualPosition = useCallback((sec: number, dur: number) => {
    const safeSec = Number.isFinite(sec) ? Math.max(0, sec) : 0;
    const clampedSec = dur > 0 ? Math.min(safeSec, dur) : safeSec;
    const pct = dur > 0 ? Math.max(0, Math.min(100, (clampedSec / dur) * 100)) : 0;

    if (fillRef.current) {
      fillRef.current.style.width = `${pct}%`;
    }
    if (thumbRef.current) {
      thumbRef.current.style.left = `${pct}%`;
    }
    const wholeSec = Math.floor(clampedSec);
    if (timeTextRef.current && wholeSec !== lastRenderedSecRef.current) {
      lastRenderedSecRef.current = wholeSec;
      timeTextRef.current.textContent = formatDuration(clampedSec);
    }
  }, []);

  // Synchronously snap to 0% with zero backwards transition whenever track or switchId changes
  useLayoutEffect(() => {
    const nextKey = `${trackId}:${progress.switchId}`;
    if (nextKey !== lastSwitchKeyRef.current) {
      lastSwitchKeyRef.current = nextKey;
      isSeekingRef.current = false;
      draftTimeRef.current = null;
      setIsSeeking(false);
      setDraftTime(null);
      lastRenderedSecRef.current = -1;
      paintVisualPosition(0, durationRef.current);
    }
  }, [trackId, progress.switchId, paintVisualPosition]);

  // Paint immediately when non-seeking engine progress updates or draftTime updates
  useLayoutEffect(() => {
    const targetSec =
      isSeeking && draftTime !== null ? draftTime : progress.currentTime;
    paintVisualPosition(targetSec, duration);
  }, [isSeeking, draftTime, progress.currentTime, duration, paintVisualPosition]);

  // Smooth 60fps rAF interpolation between native engine progress ticks while playing
  useEffect(() => {
    if (!isPlaying || isLoading || isSeeking || duration <= 0) return;

    let rafId = 0;
    const baseTime = progress.currentTime;
    const baseUpdatedAt = progress.updatedAt;

    const tick = (now: number) => {
      if (isSeekingRef.current) return;
      const elapsedSec = Math.max(0, (now - baseUpdatedAt) / 1000);
      // Cap forward extrapolation to 1.2s so stalls don't run far ahead of actual audio
      const interpolated = Math.min(durationRef.current, baseTime + Math.min(elapsedSec, 1.2));
      paintVisualPosition(interpolated, durationRef.current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isLoading, isSeeking, duration, progress.currentTime, progress.updatedAt, paintVisualPosition]);

  const timeFromClientX = useCallback((clientX: number): number => {
    const el = barRef.current;
    const dur = durationRef.current;
    if (!el || dur <= 0) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * dur;
  }, []);

  const commitSeek = useCallback((explicitTarget?: number) => {
    const rawTarget = explicitTarget ?? draftTimeRef.current;
    isSeekingRef.current = false;
    draftTimeRef.current = null;
    setIsSeeking(false);
    setDraftTime(null);

    if (rawTarget === null || !Number.isFinite(rawTarget)) return;
    const dur = durationRef.current;
    const clampedSec = dur > 0 ? Math.max(0, Math.min(rawTarget, dur)) : Math.max(0, rawTarget);
    paintVisualPosition(clampedSec, dur);
    void audioEngine.seek(clampedSec, dur);
  }, [paintVisualPosition]);

  useEffect(() => {
    if (!isSeeking) return;

    const handleGlobalMove = (e: PointerEvent) => {
      if (!isSeekingRef.current) return;
      const nextSec = timeFromClientX(e.clientX);
      draftTimeRef.current = nextSec;
      setDraftTime(nextSec);
    };

    const handleGlobalRelease = () => {
      if (isSeekingRef.current) {
        commitSeek();
      }
    };

    window.addEventListener('pointermove', handleGlobalMove);
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    window.addEventListener('mouseup', handleGlobalRelease);
    window.addEventListener('touchend', handleGlobalRelease);
    return () => {
      window.removeEventListener('pointermove', handleGlobalMove);
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
      window.removeEventListener('mouseup', handleGlobalRelease);
      window.removeEventListener('touchend', handleGlobalRelease);
    };
  }, [isSeeking, timeFromClientX, commitSeek]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const nextSec = timeFromClientX(e.clientX);
    isSeekingRef.current = true;
    draftTimeRef.current = nextSec;
    setIsSeeking(true);
    setDraftTime(nextSec);
    paintVisualPosition(nextSec, durationRef.current);
  };

  const displayTime =
    isSeeking && draftTime !== null
      ? draftTime
      : Number.isFinite(progress.currentTime)
        ? Math.max(0, progress.currentTime)
        : 0;

  return (
    <div className="w-full space-y-2 select-none">
      <div
        ref={barRef}
        role="slider"
        aria-label="Seek track position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(displayTime)}
        onPointerDown={handlePointerDown}
        className="group relative w-full h-5 flex items-center cursor-pointer touch-none"
      >
        {/* Base Track */}
        <div className="relative w-full h-[2.5px] rounded-full bg-[var(--border-strong)] overflow-hidden">
          {/* Thin loading shimmer while large track prepares */}
          {isLoading && (
            <div
              aria-hidden="true"
              className="vanta-progress-shimmer absolute inset-y-0 left-0 w-2/5 rounded-full bg-gradient-to-r from-transparent via-[var(--fg-muted)] to-transparent"
            />
          )}
          {/* Active Fill Bar — zero CSS width transition so resets & rAF frames are instant */}
          <div
            ref={fillRef}
            className="absolute inset-y-0 left-0 rounded-full bg-[var(--fg)]"
            style={{ width: '0%', willChange: 'width' }}
          />
        </div>

        {/* Crisp Monochrome Thumb */}
        <div
          ref={thumbRef}
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[11px] h-[11px] rounded-full bg-[var(--fg)] transition-transform duration-150 ${
            isSeeking
              ? 'scale-125 shadow-[0_0_10px_var(--glow-rim)]'
              : 'group-hover:scale-120 group-hover:shadow-[0_0_10px_var(--glow-rim)]'
          }`}
          style={{ left: '0%', willChange: 'left' }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--fg-muted)]">
        <span ref={timeTextRef}>{formatDuration(displayTime)}</span>
        <span>{duration > 0 ? formatDuration(duration) : '—:—'}</span>
      </div>
    </div>
  );
}

type SidePanelMode = 'none' | 'lyrics' | 'queue';

function getParentDirectory(filePath: string): string {
  const trimmed = filePath.replace(/[\\/]+$/, '');
  const idx = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return idx > 0 ? trimmed.slice(0, idx) : '/';
}

export function PlayerPage({
  track,
  queue,
  engine,
  ambienceEnabled,
  onSelectTrack,
  onPrev,
  onNext,
  onOpenDsp,
  onAttachLyrics,
}: PlayerPageProps) {
  const [sidePanel, setSidePanel] = useState<SidePanelMode>('none');
  const [grantingAccess, setGrantingAccess] = useState(false);

  const isPlaying = engine.status === 'playing';
  const isLoading = engine.status === 'loading';
  const isPermissionError = Boolean(
    engine.errorMessage && /operation not permitted|os error 1|\beperm\b/i.test(engine.errorMessage)
  );
  const canGrantFolderAccess = Boolean(
    isPermissionError &&
      track.source.kind === 'native-path' &&
      typeof window !== 'undefined' &&
      typeof window.voidAudio?.grantFolderAccess === 'function'
  );
  const activeBadge =
    track.tier === 'atmos' || track.isAtmos
      ? resolveAtmosBadge(engine.liveCodec ?? track.codec, engine.liveSampleRate ?? track.sampleRate)
      : track.badge;
  const techSpec = buildTechSpecReadout(track, engine);
  const togglePanel = (target: 'lyrics' | 'queue') =>
    setSidePanel((curr) => (curr === target ? 'none' : target));

  const handleGrantFolderAccess = async () => {
    if (track.source.kind !== 'native-path' || !window.voidAudio?.grantFolderAccess) return;
    const parentDir = getParentDirectory(track.source.path);
    setGrantingAccess(true);
    try {
      const result = await window.voidAudio.grantFolderAccess(parentDir);
      if (result !== false) {
        await audioEngine.playTrack(track);
      }
    } catch (err) {
      console.error('[VANTA] window.voidAudio.grantFolderAccess failed:', parentDir, err);
    } finally {
      setGrantingAccess(false);
    }
  };

  return (
    <main className="vanta-player-enter relative min-h-dvh w-full flex items-center justify-center px-6 pt-20 pb-12 overflow-hidden">
      {/* Optional subtle monochrome soft ambience behind active cover */}
      {ambienceEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden"
        >
          <div
            className="w-[520px] h-[520px] rounded-full blur-[130px] opacity-60"
            style={{
              background: 'radial-gradient(circle, var(--glow-soft) 0%, transparent 70%)',
            }}
          />
        </div>
      )}

      <div
        className={`relative z-10 w-full transition-all duration-300 grid gap-10 items-center ${
          sidePanel !== 'none'
            ? 'max-w-5xl lg:grid-cols-[minmax(320px,420px)_1fr]'
            : 'max-w-md grid-cols-1'
        }`}
      >
        {/* Primary Player Column */}
        <div className="flex flex-col items-center w-full">
          {/* Large Protected Square Cover Art */}
          <ProtectedCover
            trackId={track.id}
            previewUrl={track.coverPreviewUrl}
            fullSource={track.coverFullSource}
            quality="high"
            alt={track.title}
            className="w-full max-w-[340px] sm:max-w-[360px] aspect-square shadow-[0_24px_70px_rgba(0,0,0,0.45)]"
            roundedClass="rounded-2xl"
          />

          {/* Track Info + Active Monochrome Format Badge + Live Technical Spec */}
          <div className="w-full max-w-[360px] mt-7 text-center">
            <h1 className="text-xl sm:text-2xl font-medium tracking-[-0.025em] text-[var(--fg)] truncate">
              {track.title}
            </h1>
            {track.artist && (
              <p className="text-sm text-[var(--fg-muted)] truncate mt-1">
                {track.artist}
              </p>
            )}

            <div className="mt-4 flex flex-col items-center gap-2">
              <FormatBadge tier={track.tier} label={activeBadge} />
              <div className="text-[11px] tracking-[0.04em] text-[var(--fg-subtle)] tabular-nums">
                {techSpec}
              </div>
            </div>
          </div>

          {/* Native / Fallback Error Banner */}
          {engine.errorMessage && (
            <div
              role="alert"
              className="w-full max-w-[360px] mt-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex flex-col gap-2.5 text-left"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[var(--fg)] shrink-0 mt-0.5" />
                <p className="text-xs text-[var(--fg-muted)] leading-relaxed break-words flex-1 min-w-0">
                  {engine.errorMessage}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                {canGrantFolderAccess && (
                  <button
                    type="button"
                    disabled={grantingAccess}
                    onClick={() => void handleGrantFolderAccess()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)] text-[11px] font-medium transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
                  >
                    {grantingAccess ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <FolderKey className="w-3 h-3" />
                    )}
                    <span>Grant Folder Access</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void audioEngine.playTrack(track)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border)] hover:border-[var(--border-strong)] text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-all active:scale-95 shrink-0 cursor-pointer"
                  aria-label="Retry playback"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}

          {/* Scrubbable Seek Bar */}
          <div className="w-full max-w-[360px] mt-6">
            <ScrubbableSeekBar
              trackId={track.id}
              fallbackDuration={track.duration}
              isPlaying={isPlaying}
              isLoading={isLoading}
            />
          </div>

          {/* Transport Controls */}
          <div className="w-full max-w-[360px] mt-5 flex items-center justify-center gap-7">
            <button
              type="button"
              onClick={onPrev}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-surface-hover)] transition-all active:scale-90 cursor-pointer"
              aria-label="Previous track"
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => void audioEngine.togglePlayPause()}
              className="w-12 h-12 flex items-center justify-center text-[var(--fg)] transition-transform hover:scale-110 active:scale-90 cursor-pointer"
              aria-label={isLoading ? 'Loading track' : isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading ? (
                <Loader2 className="w-7 h-7 animate-spin text-[var(--fg-muted)]" />
              ) : isPlaying ? (
                <Pause className="w-8 h-8 fill-current stroke-none" />
              ) : (
                <Play className="w-8 h-8 fill-current stroke-none translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-surface-hover)] transition-all active:scale-90 cursor-pointer"
              aria-label="Next track"
            >
              <SkipForward className="w-5 h-5" />
            </button>
          </div>

          {/* Volume Slider */}
          <div className="w-full max-w-[360px] mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => void audioEngine.toggleMute()}
              className="text-[var(--fg-muted)] hover:text-[var(--fg)] transition-all active:scale-90 cursor-pointer"
              aria-label={engine.muted ? 'Unmute' : 'Mute'}
            >
              {engine.muted || engine.volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={engine.muted ? 0 : engine.volume}
              onChange={(e) => void audioEngine.setVolume(Number.parseFloat(e.target.value))}
              aria-label="Volume"
              className="vanta-range flex-1"
            />
          </div>

          {/* Bottom Utility Actions: Lyrics, Up Next, Audio Engine / DSP */}
          <div className="w-full max-w-[360px] mt-6 pt-5 border-t border-[var(--border)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => togglePanel('lyrics')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs transition-all active:scale-95 cursor-pointer ${
                sidePanel === 'lyrics'
                  ? 'border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)]'
                  : 'border-[var(--border)] bg-[var(--bg-pill)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
              }`}
            >
              <MessageSquareQuote className="w-3.5 h-3.5" />
              <span>Lyrics</span>
            </button>

            <button
              type="button"
              onClick={() => togglePanel('queue')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs transition-all active:scale-95 cursor-pointer ${
                sidePanel === 'queue'
                  ? 'border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)]'
                  : 'border-[var(--border)] bg-[var(--bg-pill)] text-[var(--fg-muted)] hover:text-[var(--fg)] hover:border-[var(--border-strong)]'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>Up Next</span>
            </button>

            <button
              type="button"
              onClick={onOpenDsp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] transition-all active:scale-95 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>DSP</span>
            </button>
          </div>
        </div>

        {/* Collapsible Split Side Panel: Lyrics OR Up Next Queue */}
        {sidePanel !== 'none' && (
          <section className="w-full h-[460px] lg:h-[540px] rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] p-6 flex flex-col overflow-hidden">
            {sidePanel === 'lyrics' ? (
              <LyricsPanel
                lyricsRaw={track.lyricsRaw}
                onAttachLyrics={(raw) => onAttachLyrics(track.id, raw)}
              />
            ) : (
              <div className="flex flex-col h-full">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
                  <span className="text-[11px] uppercase tracking-[0.18em] text-[var(--fg-muted)]">
                    Up Next
                  </span>
                  <span className="text-[11px] text-[var(--fg-subtle)] tabular-nums">
                    {queue.length} track{queue.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto vanta-scroll divide-y divide-[var(--border)]">
                  {queue.map((item) => {
                    const isCurrent = item.id === track.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectTrack(item)}
                        className={`w-full py-3 px-2 flex items-center gap-3 text-left transition-all active:scale-[0.99] cursor-pointer rounded-lg ${
                          isCurrent
                            ? 'bg-[var(--bg-surface-hover)]'
                            : 'hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <ProtectedCover
                          trackId={item.id}
                          previewUrl={item.coverPreviewUrl}
                          fullSource={item.coverFullSource}
                          quality="preview"
                          alt={item.title}
                          className="w-9 h-9"
                          roundedClass="rounded-md"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-[var(--fg)] truncate">
                            {item.title}
                          </div>
                          <div className="text-[11px] text-[var(--fg-muted)] truncate">
                            {item.artist}
                          </div>
                        </div>
                        <FormatBadge tier={item.tier} label={item.badge} compact />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
