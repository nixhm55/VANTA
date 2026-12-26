import { Play, Plus, Trash2, Volume2 } from 'lucide-react';
import { FormatBadge } from '../components/FormatMarks';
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

export function LibraryPage({
  tracks,
  activeTrackId,
  engine,
  onSelectTrack,
  onRemoveTrack,
  onAddSong,
}: LibraryPageProps) {
  return (
    <main className="min-h-dvh w-full max-w-4xl mx-auto px-6 pt-24 pb-20">
      <div className="flex items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light tracking-[-0.03em] text-[var(--fg)]">
            Library
          </h1>
          <p className="text-xs text-[var(--fg-muted)] mt-1.5">
            {tracks.length} local track{tracks.length === 1 ? '' : 's'} ready for playback
          </p>
        </div>

        <button
          type="button"
          onClick={onAddSong}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] text-xs text-[var(--fg)] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Your Song</span>
        </button>
      </div>

      {tracks.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] py-16 px-6 text-center">
          <p className="text-sm text-[var(--fg-muted)]">Your local library is empty.</p>
          <button
            type="button"
            onClick={onAddSong}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[var(--invert-bg)] text-[var(--invert-fg)] text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Your Song</span>
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
          {tracks.map((track) => {
            const isActive = track.id === activeTrackId;
            const isPlaying = isActive && engine.status === 'playing';
            const specBits = [
              track.bitDepth ? `${track.bitDepth}-bit` : null,
              track.sampleRate ? formatSampleRate(track.sampleRate) : null,
              track.fileSize ? formatFileSize(track.fileSize) : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <div
                key={track.id}
                onClick={() => onSelectTrack(track)}
                className={`group px-4 sm:px-5 py-3.5 flex items-center gap-4 transition-colors cursor-pointer ${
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
