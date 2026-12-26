import { useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  ListMusic,
  MessageSquareQuote,
  Pause,
  Play,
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

/**
 * Isolated progress bar subscriber so continuous playback ticks only re-render
 * this tiny seek bar rather than the entire Now Playing screen.
 */
function ScrubbableSeekBar({ fallbackDuration }: { fallbackDuration: number }) {
  const progress = useSyncExternalStore(
    audioEngine.subscribeProgress,
    audioEngine.getProgressSnapshot
  );
  const [draggingTime, setDraggingTime] = useState<number | null>(null);
  const draggingRef = useRef<number | null>(null);

  const duration =
    Number.isFinite(progress.duration) && progress.duration > 0
      ? progress.duration
      : Number.isFinite(fallbackDuration) && fallbackDuration > 0
        ? fallbackDuration
        : 0;
  const rawDisplay = draggingTime ?? progress.currentTime;
  const displayTime = Number.isFinite(rawDisplay) ? Math.max(0, rawDisplay) : 0;
  const max = duration > 0 ? duration : 1;

  const commitSeek = () => {
    const target = draggingRef.current;
    if (target !== null) {
      draggingRef.current = null;
      setDraggingTime(null);
      void audioEngine.seek(target);
    }
  };

  return (
    <div className="w-full space-y-2">
      <input
        type="range"
        min={0}
        max={max}
        step={0.1}
        value={Math.min(displayTime, max)}
        onChange={(e) => {
          const val = Number.parseFloat(e.target.value);
          if (Number.isFinite(val)) {
            draggingRef.current = val;
            setDraggingTime(val);
          }
        }}
        onPointerUp={commitSeek}
        onMouseUp={commitSeek}
        onTouchEnd={commitSeek}
        onKeyUp={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            commitSeek();
          }
        }}
        aria-label="Seek track position"
        className="vanta-range w-full"
      />
      <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--fg-muted)]">
        <span>{formatDuration(displayTime)}</span>
        <span>{duration > 0 ? formatDuration(duration) : '—:—'}</span>
      </div>
    </div>
  );
}

type SidePanelMode = 'none' | 'lyrics' | 'queue';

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

  const isPlaying = engine.status === 'playing';
  const activeBadge =
    track.tier === 'atmos' || track.isAtmos
      ? resolveAtmosBadge(engine.liveCodec ?? track.codec, engine.liveSampleRate ?? track.sampleRate)
      : track.badge;
  const techSpec = buildTechSpecReadout(track, engine);
  const togglePanel = (target: 'lyrics' | 'queue') =>
    setSidePanel((curr) => (curr === target ? 'none' : target));

  return (
    <main className="relative min-h-dvh w-full flex items-center justify-center px-6 pt-20 pb-12 overflow-hidden">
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
            <div className="w-full max-w-[360px] mt-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex items-start gap-2.5 text-left">
              <AlertCircle className="w-4 h-4 text-[var(--fg-muted)] shrink-0 mt-0.5" />
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                {engine.errorMessage}
              </p>
            </div>
          )}

          {/* Scrubbable Seek Bar */}
          <div className="w-full max-w-[360px] mt-6">
            <ScrubbableSeekBar fallbackDuration={track.duration} />
          </div>

          {/* Transport Controls */}
          <div className="w-full max-w-[360px] mt-5 flex items-center justify-center gap-7">
            <button
              type="button"
              onClick={onPrev}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
              aria-label="Previous track"
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => void audioEngine.togglePlayPause()}
              className="w-12 h-12 flex items-center justify-center text-[var(--fg)] transition-transform hover:scale-110 active:scale-95 cursor-pointer"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-8 h-8 fill-current stroke-none" />
              ) : (
                <Play className="w-8 h-8 fill-current stroke-none translate-x-[1px]" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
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
              className="text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs transition-colors cursor-pointer ${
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs transition-colors cursor-pointer ${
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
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
                        className={`w-full py-3 px-2 flex items-center gap-3 text-left transition-colors cursor-pointer rounded-lg ${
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
