import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Play, Plus, Trash2, Volume2 } from 'lucide-react';
import {
  DolbyDoubleDSvg,
  DsdLogoSvg,
  FormatBadge,
  TwinWaveIcon,
} from '../components/FormatMarks';
import { ProtectedCover } from '../components/ProtectedCover';
import type { EngineSnapshot, Track } from '../types/music';
import { formatDuration, formatFileSize, formatSampleRate } from '../utils/formatTime';

interface LibraryPageProps {
  tracks: Track[];
  activeTrackId: string | null;
  engine: EngineSnapshot;
  onSelectTrack: (track: Track) => void;
  onRemoveTrack: (trackId: string) => void;
  onAddSong: () => void;
}

type FormatFilterKey = 'all' | 'dsd' | 'atmos' | 'lossless' | 'hires';

interface FilterTabDef {
  key: FormatFilterKey;
  label: string;
}

const FILTER_TABS: FilterTabDef[] = [
  { key: 'all', label: 'All' },
  { key: 'dsd', label: 'DSD' },
  { key: 'atmos', label: 'Dolby Atmos' },
  { key: 'lossless', label: 'Lossless' },
  { key: 'hires', label: 'Hi-Res Lossless' },
];

const MAX_STAGGER_ROWS = 14;
const STAGGER_STEP_MS = 35;

function matchesFilter(track: Track, filter: FormatFilterKey): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'dsd':
      return track.tier === 'dsd';
    case 'atmos':
      return track.tier === 'atmos' || Boolean(track.isAtmos);
    case 'lossless':
      return track.tier === 'lossless';
    case 'hires':
      return track.tier === 'hires';
  }
}

interface IndicatorGeom {
  left: number;
  width: number;
  ready: boolean;
  stretching: boolean;
}

export function LibraryPage({
  tracks,
  activeTrackId,
  engine,
  onSelectTrack,
  onRemoveTrack,
  onAddSong,
}: LibraryPageProps) {
  const [activeFilter, setActiveFilter] = useState<FormatFilterKey>('all');
  const [cascadeGeneration, setCascadeGeneration] = useState(0);

  const tabBarRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Partial<Record<FormatFilterKey, HTMLButtonElement | null>>>({});
  const prevGeomRef = useRef<{ left: number; width: number } | null>(null);
  const stretchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [indicator, setIndicator] = useState<IndicatorGeom>({
    left: 0,
    width: 0,
    ready: false,
    stretching: false,
  });

  const filteredTracks = useMemo(
    () => tracks.filter((track) => matchesFilter(track, activeFilter)),
    [tracks, activeFilter]
  );

  const measureTab = useCallback((key: FormatFilterKey) => {
    const btn = tabRefs.current[key];
    if (!btn) return null;
    return {
      left: btn.offsetLeft,
      width: btn.offsetWidth,
    };
  }, []);

  // Measure active tab and run elastic stretch-and-glide underline animation
  useLayoutEffect(() => {
    const next = measureTab(activeFilter);
    if (!next) return;

    if (stretchTimerRef.current !== null) {
      clearTimeout(stretchTimerRef.current);
      stretchTimerRef.current = null;
    }

    const prev = prevGeomRef.current;
    if (!prev) {
      prevGeomRef.current = next;
      setIndicator({ left: next.left, width: next.width, ready: true, stretching: false });
      return;
    }

    if (Math.abs(prev.left - next.left) < 1 && Math.abs(prev.width - next.width) < 1) {
      prevGeomRef.current = next;
      setIndicator({ left: next.left, width: next.width, ready: true, stretching: false });
      return;
    }

    // Phase 1: stretch toward target tab so the underline visibly pulls across
    const movingRight = next.left > prev.left;
    const bridgeLeft = movingRight ? prev.left : next.left;
    const bridgeRight = movingRight ? next.left + next.width : prev.left + prev.width;
    const fullSpan = bridgeRight - bridgeLeft;
    const stretchWidth = Math.min(fullSpan, Math.max(prev.width, next.width) + fullSpan * 0.32);
    const stretchLeft = movingRight
      ? prev.left + (next.left - prev.left) * 0.25
      : Math.max(next.left, prev.left + prev.width - stretchWidth);

    setIndicator({
      left: stretchLeft,
      width: stretchWidth,
      ready: true,
      stretching: true,
    });

    // Phase 2: glide and settle crisply onto the target tab
    stretchTimerRef.current = setTimeout(() => {
      prevGeomRef.current = next;
      setIndicator({
        left: next.left,
        width: next.width,
        ready: true,
        stretching: false,
      });
      stretchTimerRef.current = null;
    }, 105);
  }, [activeFilter, measureTab]);

  // Keep underline aligned on resize
  useEffect(() => {
    const syncInstant = () => {
      const curr = measureTab(activeFilter);
      if (!curr) return;
      prevGeomRef.current = curr;
      setIndicator({ left: curr.left, width: curr.width, ready: true, stretching: false });
    };

    const bar = tabBarRef.current;
    const ro = typeof ResizeObserver !== 'undefined' && bar ? new ResizeObserver(syncInstant) : null;
    if (ro && bar) ro.observe(bar);
    window.addEventListener('resize', syncInstant);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', syncInstant);
      if (stretchTimerRef.current !== null) {
        clearTimeout(stretchTimerRef.current);
      }
    };
  }, [activeFilter, measureTab]);

  const handleTabClick = (key: FormatFilterKey) => {
    const nextFilter: FormatFilterKey = key === activeFilter && key !== 'all' ? 'all' : key;
    if (nextFilter !== activeFilter) {
      setActiveFilter(nextFilter);
      setCascadeGeneration((g) => g + 1);
    }
  };

  const renderTabEmblem = (key: FormatFilterKey) => {
    switch (key) {
      case 'dsd':
        return <DsdLogoSvg className="h-[11px] w-auto shrink-0" />;
      case 'atmos':
        return <DolbyDoubleDSvg className="h-[10px] w-auto shrink-0" />;
      case 'lossless':
      case 'hires':
        return <TwinWaveIcon className="h-[11px] w-auto shrink-0" />;
      default:
        return null;
    }
  };

  return (
    <main className="min-h-dvh w-full max-w-4xl mx-auto px-6 pt-24 pb-20">
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light tracking-[-0.03em] text-[var(--fg)]">
            Library
          </h1>
          <p className="text-xs text-[var(--fg-muted)] mt-1.5 tabular-nums">
            {activeFilter === 'all'
              ? `${tracks.length} local track${tracks.length === 1 ? '' : 's'} ready for playback`
              : `${filteredTracks.length} of ${tracks.length} track${tracks.length === 1 ? '' : 's'}`}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddSong}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] text-xs text-[var(--fg)] transition-all active:scale-95 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Your Song</span>
        </button>
      </div>

      {/* Minimal Format Filter Tab Bar with Elastic Sliding Underline */}
      {tracks.length > 0 && (
        <div className="mb-6 border-b border-[var(--border)] overflow-x-auto vanta-scroll">
          <div
            ref={tabBarRef}
            role="tablist"
            aria-label="Filter library by audio format"
            className="relative inline-flex items-center gap-5 sm:gap-7 min-w-max pb-3"
          >
            {FILTER_TABS.map((tab) => {
              const isSelected = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabRefs.current[tab.key] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabClick(tab.key)}
                  className={`inline-flex items-center gap-1.5 text-xs tracking-[0.02em] transition-colors duration-200 cursor-pointer whitespace-nowrap select-none py-0.5 ${
                    isSelected
                      ? 'text-[var(--fg)] font-medium'
                      : 'text-[var(--fg-muted)] hover:text-[var(--fg)]'
                  }`}
                >
                  {renderTabEmblem(tab.key)}
                  <span>{tab.label}</span>
                </button>
              );
            })}

            {/* Elastic gliding underline */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] rounded-full bg-[var(--fg)]"
              style={{
                opacity: indicator.ready ? 1 : 0,
                width: `${indicator.width}px`,
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                transition: indicator.ready
                  ? indicator.stretching
                    ? 'transform 115ms cubic-bezier(0.22, 1, 0.36, 1), width 115ms cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), width 360ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : 'none',
                willChange: 'transform, width',
              }}
            />
          </div>
        </div>
      )}

      {tracks.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] py-16 px-6 text-center">
          <p className="text-sm text-[var(--fg-muted)]">Your local library is empty.</p>
          <button
            type="button"
            onClick={onAddSong}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--invert-bg)] text-[var(--invert-fg)] text-xs font-medium transition-transform active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Your Song</span>
          </button>
        </div>
      ) : filteredTracks.length === 0 ? (
        <div
          key={`empty-${activeFilter}-${cascadeGeneration}`}
          className="vanta-cascade-row rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] py-14 px-6 text-center"
        >
          <p className="text-sm text-[var(--fg-muted)]">
            No {FILTER_TABS.find((t) => t.key === activeFilter)?.label} tracks in your library yet.
          </p>
          <button
            type="button"
            onClick={() => handleTabClick('all')}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] text-xs text-[var(--fg)] transition-all active:scale-95 cursor-pointer"
          >
            Show All Tracks
          </button>
        </div>
      ) : (
        <div
          key={`${activeFilter}-${cascadeGeneration}`}
          className="rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg-surface)] overflow-hidden"
        >
          {filteredTracks.map((track, idx) => {
            const isActive = track.id === activeTrackId;
            const isPlaying = isActive && engine.status === 'playing';
            const specBits = [
              track.bitDepth ? `${track.bitDepth}-bit` : null,
              track.sampleRate ? formatSampleRate(track.sampleRate) : null,
              track.fileSize ? formatFileSize(track.fileSize) : null,
            ]
              .filter(Boolean)
              .join(' · ');

            const delayMs = idx < MAX_STAGGER_ROWS ? idx * STAGGER_STEP_MS : MAX_STAGGER_ROWS * STAGGER_STEP_MS;

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track)}
                style={{ animationDelay: `${delayMs}ms` }}
                className={`vanta-cascade-row group px-4 sm:px-5 py-3.5 flex items-center gap-4 transition-colors cursor-pointer ${
                  isActive ? 'bg-[var(--bg-surface-hover)]' : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
              >
                <div className="relative shrink-0">
                  <ProtectedCover
                    trackId={track.id}
                    previewUrl={track.coverPreviewUrl}
                    fullSource={track.coverFullSource}
                    quality="preview"
                    alt={track.title}
                    className="w-11 h-11"
                    roundedClass="rounded-lg"
                  />
                  <div
                    className={`absolute inset-0 z-20 rounded-lg flex items-center justify-center bg-black/50 text-white transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isPlaying ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-medium text-[var(--fg)] truncate">
                      {track.title}
                    </span>
                  </div>
                  {(track.artist || specBits) && (
                    <div className="text-xs text-[var(--fg-muted)] truncate mt-0.5">
                      {track.artist}
                      {track.artist && specBits ? (
                        <span className="text-[var(--fg-subtle)]"> · {specBits}</span>
                      ) : specBits ? (
                        <span className="text-[var(--fg-subtle)]">{specBits}</span>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="hidden sm:flex items-center shrink-0">
                  <FormatBadge tier={track.tier} label={track.badge} compact />
                </div>

                <div className="text-xs tabular-nums text-[var(--fg-muted)] w-11 text-right shrink-0">
                  {track.duration > 0 ? formatDuration(track.duration) : '—'}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveTrack(track.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-full hover:bg-[var(--bg-pill)] flex items-center justify-center text-[var(--fg-subtle)] hover:text-[var(--fg)] transition-all cursor-pointer"
                  aria-label={`Remove ${track.title}`}
                  title="Remove from library"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
