import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { queueHighResCoverLoad } from './audio/coverCache';
import { audioEngine } from './audio/engine';
import { localTrackSource } from './audio/sources';
import { AudioEngineDrawer } from './components/AudioEngineDrawer';
import { SettingsModal } from './components/SettingsModal';
import { TopBar } from './components/TopBar';
import { AddSongPage } from './pages/AddSongPage';
import { HomePage } from './pages/HomePage';
import { LibraryPage } from './pages/LibraryPage';
import { PlayerPage } from './pages/PlayerPage';
import type { AppView, ThemeMode, Track } from './types/music';

const THEME_STORAGE_KEY = 'vanta.theme';
const AMBIENCE_STORAGE_KEY = 'vanta.ambience';

function readSavedTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'white' ? 'white' : 'black';
  } catch {
    return 'black';
  }
}

function readSavedAmbience(): boolean {
  try {
    const saved = localStorage.getItem(AMBIENCE_STORAGE_KEY);
    return saved !== 'false';
  } catch {
    return true;
  }
}

export function App() {
  const engine = useSyncExternalStore(
    audioEngine.subscribeEngine,
    audioEngine.getEngineSnapshot
  );

  const [theme, setTheme] = useState<ThemeMode>(readSavedTheme);
  const [ambienceEnabled, setAmbienceEnabled] = useState<boolean>(readSavedAmbience);
  const [view, setView] = useState<AppView>('home');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dspOpen, setDspOpen] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  const activeIndex = useMemo(
    () => tracks.findIndex((t) => t.id === activeTrackId),
    [tracks, activeTrackId]
  );
  const activeTrack = activeIndex >= 0 ? tracks[activeIndex] : null;

  // Apply & persist Black / White monochrome theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleAmbience = useCallback((enabled: boolean) => {
    setAmbienceEnabled(enabled);
    try {
      localStorage.setItem(AMBIENCE_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const playTrackAndOpen = useCallback((track: Track) => {
    setActiveTrackId(track.id);
    setView('player');
    void audioEngine.playTrack(track);
  }, []);

  const handleNext = useCallback(() => {
    if (tracks.length === 0) return;
    const nextIdx = activeIndex >= 0 ? (activeIndex + 1) % tracks.length : 0;
    const nextTrack = tracks[nextIdx];
    if (nextTrack) {
      setActiveTrackId(nextTrack.id);
      void audioEngine.playTrack(nextTrack);
    }
  }, [tracks, activeIndex]);

  const handlePrev = useCallback(() => {
    if (tracks.length === 0) return;
    const prevIdx =
      activeIndex >= 0 ? (activeIndex - 1 + tracks.length) % tracks.length : 0;
    const prevTrack = tracks[prevIdx];
    if (prevTrack) {
      setActiveTrackId(prevTrack.id);
      void audioEngine.playTrack(prevTrack);
    }
  }, [tracks, activeIndex]);

  // Auto-advance queue when track ends
  useEffect(() => {
    return audioEngine.onTrackEnd(() => {
      if (tracks.length > 1) {
        handleNext();
      }
    });
  }, [tracks.length, handleNext]);

  // Background high-res cover pre-caching for the next queued track (one-by-one)
  useEffect(() => {
    if (tracks.length < 2 || activeIndex < 0) return;
    const nextTrack = tracks[(activeIndex + 1) % tracks.length];
    if (nextTrack?.coverFullSource) {
      void queueHighResCoverLoad(nextTrack.id, nextTrack.coverFullSource);
    }
  }, [tracks, activeIndex]);

  // Spacebar play/pause shortcut when focused outside inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !activeTrack) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      void audioEngine.togglePlayPause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTrack]);

  const handleTracksImported = useCallback(
    (imported: Track[]) => {
      setTracks((prev) => [...prev, ...imported]);
      if (imported.length > 0) {
        // Immediately open & play the first newly added track
        playTrackAndOpen(imported[0]);
      }
    },
    [playTrackAndOpen]
  );

  // Listen for native OS Finder/Explorer drag-and-drop paths dispatched by VOID-ENGINE
  useEffect(() => {
    const onVoidFileDrop = (event: Event) => {
      const custom = event as CustomEvent<{ paths?: string[] }>;
      const paths = custom.detail?.paths;
      if (!Array.isArray(paths) || paths.length === 0) return;
      setDropError(null);
      void localTrackSource
        .importFromPaths(paths)
        .then((result) => {
          if (result.errors.length > 0) {
            setDropError(result.errors[0]);
          }
          if (result.tracks.length > 0) {
            handleTracksImported(result.tracks);
          } else if (result.errors.length === 0) {
            setDropError('No supported audio files found in dropped items.');
          }
        })
        .catch((err) => {
          console.error('[VANTA] Native file drop import failed:', err);
          setDropError(err instanceof Error ? err.message : 'Failed to import dropped files.');
        });
    };

    window.addEventListener('void:file-drop', onVoidFileDrop);
    return () => window.removeEventListener('void:file-drop', onVoidFileDrop);
  }, [handleTracksImported]);

  const handleRemoveTrack = useCallback(
    (trackId: string) => {
      setTracks((prev) => {
        const target = prev.find((t) => t.id === trackId);
        if (target?.source.kind === 'browser-file') {
          URL.revokeObjectURL(target.source.objectUrl);
        }
        return prev.filter((t) => t.id !== trackId);
      });

      if (activeTrackId === trackId) {
        void audioEngine.stop();
        setActiveTrackId(null);
        setView((curr) => (curr === 'player' ? 'library' : curr));
      }
    },
    [activeTrackId]
  );

  const handleAttachLyrics = useCallback((trackId: string, rawText: string) => {
    setTracks((prev) =>
      prev.map((t) => (t.id === trackId ? { ...t, lyricsRaw: rawText } : t))
    );
  }, []);

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--fg)] selection:bg-[var(--invert-bg)] selection:text-[var(--invert-fg)]">
      <TopBar
        view={view}
        engineMode={engine.mode}
        trackCount={tracks.length}
        hasActiveTrack={Boolean(activeTrack)}
        onNavigate={setView}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {view === 'home' && <HomePage onAddSong={() => setView('add')} />}

      {view === 'add' && (
        <AddSongPage
          engineMode={engine.mode}
          onTracksImported={handleTracksImported}
        />
      )}

      {view === 'library' && (
        <LibraryPage
          tracks={tracks}
          activeTrackId={activeTrackId}
          engine={engine}
          onSelectTrack={playTrackAndOpen}
          onRemoveTrack={handleRemoveTrack}
          onAddSong={() => setView('add')}
        />
      )}

      {view === 'player' && activeTrack && (
        <PlayerPage
          track={activeTrack}
          queue={tracks}
          engine={engine}
          ambienceEnabled={ambienceEnabled}
          onSelectTrack={playTrackAndOpen}
          onPrev={handlePrev}
          onNext={handleNext}
          onOpenDsp={() => setDspOpen(true)}
          onAttachLyrics={handleAttachLyrics}
        />
      )}

      {view === 'player' && !activeTrack && (
        <HomePage onAddSong={() => setView('add')} />
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onChangeTheme={setTheme}
        ambienceEnabled={ambienceEnabled}
        onToggleAmbience={handleToggleAmbience}
        engine={engine}
      />

      <AudioEngineDrawer
        open={dspOpen}
        onClose={() => setDspOpen(false)}
        engine={engine}
      />

      {dropError && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--fg)] shadow-lg flex items-start gap-3"
        >
          <span className="leading-relaxed">{dropError}</span>
          <button
            type="button"
            onClick={() => setDropError(null)}
            className="text-[var(--fg-muted)] hover:text-[var(--fg)] shrink-0 cursor-pointer"
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
