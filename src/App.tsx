import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { queueHighResCoverLoad } from './audio/coverCache';
import { audioEngine } from './audio/engine';
import { loadPersistedLibrary, savePersistedLibrary } from './audio/libraryStorage';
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
const LEFT_DOUBLE_PRESS_WINDOW_MS = 600;
const VOLUME_HUD_DURATION_MS = 1200;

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

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  ) {
    return true;
  }
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'));
}

export function App() {
  const engine = useSyncExternalStore(
    audioEngine.subscribeEngine,
    audioEngine.getEngineSnapshot
  );

  const [theme, setTheme] = useState<ThemeMode>(readSavedTheme);
  const [ambienceEnabled, setAmbienceEnabled] = useState<boolean>(readSavedAmbience);
  const [libraryHydrated, setLibraryHydrated] = useState(false);
  const [view, setView] = useState<AppView>('home');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dspOpen, setDspOpen] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [volumeHud, setVolumeHud] = useState<{ percent: number; visible: boolean }>({
    percent: Math.round(engine.volume * 100),
    visible: false,
  });

  const tracksRef = useRef<Track[]>(tracks);
  tracksRef.current = tracks;
  const activeTrackIdRef = useRef<string | null>(activeTrackId);
  activeTrackIdRef.current = activeTrackId;
  const lastLeftPressAtRef = useRef<number>(0);
  const volumeHudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // Load persisted library & session BEFORE rendering the empty state
  useEffect(() => {
    let cancelled = false;
    void loadPersistedLibrary()
      .then((session) => {
        if (cancelled) return;
        if (session.tracks.length > 0) {
          setTracks(session.tracks);
          setActiveTrackId(session.activeTrackId);
          setView('library');
        }
      })
      .catch((err) => {
        console.error('[VANTA] Failed to load persisted library:', err);
      })
      .finally(() => {
        if (!cancelled) {
          setLibraryHydrated(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Save library immediately on every add/remove/reorder/update after hydration
  useEffect(() => {
    if (!libraryHydrated) return;
    void savePersistedLibrary(tracks, activeTrackId);
  }, [libraryHydrated, tracks, activeTrackId]);

  // Flush persisted library on beforeunload / pagehide (Cmd + Q)
  useEffect(() => {
    if (!libraryHydrated) return;
    const flushLibrary = () => {
      void savePersistedLibrary(tracksRef.current, activeTrackIdRef.current);
    };
    window.addEventListener('beforeunload', flushLibrary);
    window.addEventListener('pagehide', flushLibrary);
    return () => {
      window.removeEventListener('beforeunload', flushLibrary);
      window.removeEventListener('pagehide', flushLibrary);
    };
  }, [libraryHydrated]);

  const handleToggleAmbience = useCallback((enabled: boolean) => {
    setAmbienceEnabled(enabled);
    try {
      localStorage.setItem(AMBIENCE_STORAGE_KEY, String(enabled));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const showVolumeHud = useCallback((percent: number) => {
    setVolumeHud({ percent, visible: true });
    if (volumeHudTimerRef.current !== null) {
      clearTimeout(volumeHudTimerRef.current);
    }
    volumeHudTimerRef.current = setTimeout(() => {
      setVolumeHud((curr) => ({ ...curr, visible: false }));
      volumeHudTimerRef.current = null;
    }, VOLUME_HUD_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (volumeHudTimerRef.current !== null) {
        clearTimeout(volumeHudTimerRef.current);
      }
    };
  }, []);

  const playTrackAndOpen = useCallback(
    (track: Track) => {
      const currentActive = tracksRef.current.find((t) => t.id === activeTrackIdRef.current);
      const sameId = Boolean(activeTrackIdRef.current && track.id === activeTrackIdRef.current);
      const samePath = Boolean(
        track.source.kind === 'native-path' &&
          currentActive?.source.kind === 'native-path' &&
          track.source.path === currentActive.source.path
      );
      const engineSnap = audioEngine.getEngineSnapshot();
      const alreadyLoadedInEngine =
        (sameId || samePath) &&
        engineSnap.activeTrackId === (currentActive?.id ?? track.id) &&
        (engineSnap.status === 'playing' ||
          engineSnap.status === 'paused' ||
          engineSnap.status === 'loading');

      if (alreadyLoadedInEngine) {
        setView('player');
        return;
      }

      setActiveTrackId(track.id);
      setView('player');
      void audioEngine.playTrack(track);
    },
    []
  );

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

  // Background high-res cover pre-caching + TrueHD/native next-track prefetch hook
  useEffect(() => {
    if (tracks.length < 2 || activeIndex < 0) return;
    const nextTrack = tracks[(activeIndex + 1) % tracks.length];
    if (!nextTrack) return;

    if (nextTrack.coverFullSource) {
      void queueHighResCoverLoad(nextTrack.id, nextTrack.coverFullSource);
    }
    if (engine.status === 'playing' || engine.status === 'loading') {
      audioEngine.preloadTrack(nextTrack);
    }
  }, [tracks, activeIndex, engine.status]);

  // Global keyboard controls: Space, ArrowUp/Down volume (+/-5%), ArrowRight Next, ArrowLeft single=0:00 / double=Prev
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableEventTarget(e.target)) return;

      if (e.code === 'Space') {
        if (!activeTrack) return;
        e.preventDefault();
        if (!e.repeat) {
          void audioEngine.togglePlayPause();
        }
        return;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        const pct = audioEngine.adjustVolumeBy(0.05);
        showVolumeHud(pct);
        return;
      }

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const pct = audioEngine.adjustVolumeBy(-0.05);
        showVolumeHud(pct);
        return;
      }

      if (e.key === 'ArrowRight') {
        if (tracks.length === 0) return;
        e.preventDefault();
        if (e.repeat) return;
        lastLeftPressAtRef.current = 0;
        handleNext();
        return;
      }

      if (e.key === 'ArrowLeft') {
        if (!activeTrack && tracks.length === 0) return;
        e.preventDefault();
        if (e.repeat) return;

        const now = Date.now();
        if (now - lastLeftPressAtRef.current <= LEFT_DOUBLE_PRESS_WINDOW_MS) {
          lastLeftPressAtRef.current = 0;
          handlePrev();
        } else {
          lastLeftPressAtRef.current = now;
          void audioEngine.seek(0, activeTrack?.duration);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTrack, tracks.length, handleNext, handlePrev, showVolumeHud]);

  const handleTracksImported = useCallback(
    (imported: Track[]) => {
      if (imported.length === 0) return;
      let targetToPlay: Track = imported[0];

      setTracks((prev) => {
        const next = [...prev];
        const indexByPath = new Map<string, number>();
        for (let i = 0; i < next.length; i += 1) {
          const t = next[i];
          if (t.source.kind === 'native-path') {
            indexByPath.set(t.source.path, i);
          }
        }

        for (const item of imported) {
          if (item.source.kind === 'native-path') {
            const existingIdx = indexByPath.get(item.source.path);
            if (existingIdx !== undefined) {
              const existing = next[existingIdx];
              const updated: Track = { ...item, id: existing.id };
              next[existingIdx] = updated;
              if (item === imported[0]) targetToPlay = updated;
              continue;
            }
            indexByPath.set(item.source.path, next.length);
          }
          next.push(item);
        }
        return next;
      });

      // Immediately open & play the first newly added/updated track
      playTrackAndOpen(targetToPlay);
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
        trackCount={tracks.length}
        hasActiveTrack={Boolean(activeTrack)}
        onNavigate={setView}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {!libraryHydrated ? (
        <div className="min-h-dvh w-full" aria-busy="true" />
      ) : (
        <>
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
        </>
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

      {/* Minimal monochrome Volume HUD toast for ArrowUp / ArrowDown */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed bottom-7 left-1/2 -translate-x-1/2 z-50 transition-all duration-200 ${
          volumeHud.visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
        }`}
      >
        <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 backdrop-blur-md shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
          {volumeHud.percent === 0 ? (
            <VolumeX className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[var(--fg)]" />
          )}
          <div className="w-24 h-[2.5px] rounded-full bg-[var(--border-strong)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--fg)] transition-[width] duration-75"
              style={{ width: `${volumeHud.percent}%` }}
            />
          </div>
          <span className="text-[11px] font-medium tabular-nums text-[var(--fg)] w-8 text-right">
            {volumeHud.percent}%
          </span>
        </div>
      </div>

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
