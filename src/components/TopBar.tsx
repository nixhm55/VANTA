import { ArrowLeft, Disc3, Library, Settings } from 'lucide-react';
import type { AppView } from '../types/music';

interface TopBarProps {
  view: AppView;
  engineMode: 'native' | 'browser';
  trackCount: number;
  hasActiveTrack: boolean;
  onNavigate: (view: AppView) => void;
  onOpenSettings: () => void;
}

export function TopBar({
  view,
  engineMode,
  trackCount,
  hasActiveTrack,
  onNavigate,
  onOpenSettings,
}: TopBarProps) {
  const showBack = view !== 'home';

  return (
    <header className="fixed top-0 inset-x-0 z-40 px-5 sm:px-8 h-16 flex items-center justify-between pointer-events-none">
      {/* Left slot: completely empty on Home (zero brand emblem/logo on Hero) */}
      <div className="flex items-center gap-2 pointer-events-auto">
        {showBack && (
          <button
            type="button"
            onClick={() => onNavigate(view === 'player' && trackCount > 0 ? 'library' : 'home')}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer backdrop-blur-md"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{view === 'player' && trackCount > 0 ? 'Library' : 'Home'}</span>
          </button>
        )}
      </div>

      {/* Minimal top-right bar: Engine Status Pill, Now Playing (when active), Library (when tracks exist), Settings */}
      <div className="flex items-center gap-2 pointer-events-auto">
        <div
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] backdrop-blur-md text-[11px] tracking-[0.02em] text-[var(--fg-muted)] select-none"
          title={
            engineMode === 'native'
              ? 'window.voidAudio native Rust + Cavern engine detected'
              : 'Running outside VOID-ENGINE with HTML5 audio preview fallback'
          }
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              engineMode === 'native'
                ? 'bg-[var(--fg)] shadow-[0_0_8px_var(--glow-rim)]'
                : 'bg-[var(--fg-subtle)]'
            }`}
          />
          <span className="hidden sm:inline">
            {engineMode === 'native' ? 'Native Engine Active' : 'Browser Preview Mode'}
          </span>
          <span className="sm:hidden">
            {engineMode === 'native' ? 'Native' : 'Preview'}
          </span>
        </div>

        {hasActiveTrack && view !== 'player' && (
          <button
            type="button"
            onClick={() => onNavigate('player')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-xs text-[var(--fg)] transition-colors cursor-pointer backdrop-blur-md"
            aria-label="Open Now Playing"
          >
            <Disc3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Now Playing</span>
          </button>
        )}

        {trackCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate('library')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border transition-colors cursor-pointer backdrop-blur-md text-xs ${
              view === 'library'
                ? 'border-[var(--border-strong)] bg-[var(--bg-surface-hover)] text-[var(--fg)]'
                : 'border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
            }`}
            aria-label="Open Library"
          >
            <Library className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Library</span>
            <span className="text-[10px] opacity-65 tabular-nums">{trackCount}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] hover:border-[var(--border-strong)] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer backdrop-blur-md"
          aria-label="Settings"
          title="Settings"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
