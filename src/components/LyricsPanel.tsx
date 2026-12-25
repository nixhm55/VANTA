import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { FileText } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import { findActiveLyricIndex, parseLyrics } from '../audio/lyricsParser';

interface LyricsPanelProps {
  lyricsRaw?: string;
  onAttachLyrics: (rawText: string) => void;
}

/**
 * Supports all 3 lyric formats:
 * 1. Time-Synced LRC (auto-scroll, subtle blur/dim on inactive lines, click-to-seek)
 * 2. Plain Unsynced Text (clean scrollable typography)
 * 3. RTL Unicode / Arabic Synced & Unsynced (automatic dir="rtl" & right-alignment)
 */
export function LyricsPanel({ lyricsRaw, onAttachLyrics }: LyricsPanelProps) {
  const progress = useSyncExternalStore(
    audioEngine.subscribeProgress,
    audioEngine.getProgressSnapshot
  );

  const parsed = useMemo(() => parseLyrics(lyricsRaw), [lyricsRaw]);
  const activeIndex = useMemo(() => {
    if (!parsed || parsed.mode !== 'synced') return -1;
    return findActiveLyricIndex(parsed.lines, progress.currentTime);
  }, [parsed, progress.currentTime]);

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onAttachLyrics(text);
    e.target.value = '';
  };

  return (
    <div className="flex flex-col h-full min-h-[320px]">
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-[0.18em] text-[var(--fg-muted)]">
            Lyrics
          </span>
          {parsed && (
            <span className="text-[10px] px-2 py-0.5 rounded-full border border-[var(--border)] text-[var(--fg-subtle)] uppercase tracking-[0.08em]">
              {parsed.mode === 'synced' ? 'Synced LRC' : 'Plain'}
              {parsed.isRtl ? ' · RTL' : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
        >
          <FileText className="w-3.5 h-3.5" />
          <span>{parsed ? 'Replace .lrc / .txt' : 'Load .lrc / .txt'}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".lrc,.txt"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
      </div>

      {!parsed ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
          <p className="text-sm text-[var(--fg-muted)]">No embedded lyrics found for this track.</p>
          <p className="text-xs text-[var(--fg-subtle)] mt-1.5 max-w-xs leading-relaxed">
            Load a Time-Synced <code className="text-[var(--fg-muted)]">.lrc</code>, plain text{' '}
            <code className="text-[var(--fg-muted)]">.txt</code>, or RTL Arabic lyric file.
          </p>
        </div>
      ) : parsed.mode === 'synced' ? (
        <div
          dir={parsed.isRtl ? 'rtl' : 'ltr'}
          className="flex-1 overflow-y-auto vanta-scroll py-8 space-y-5 pr-2"
        >
          {parsed.lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            const distance = activeIndex >= 0 ? Math.abs(idx - activeIndex) : 1;
            const blurClass = isActive
              ? 'blur-0 opacity-100 scale-100'
              : distance === 1
                ? 'opacity-45 blur-[0.4px]'
                : 'opacity-28 blur-[1.1px]';

            return (
              <button
                key={`${line.time}-${idx}`}
                ref={isActive ? activeLineRef : null}
                type="button"
                dir={line.isRtl ? 'rtl' : 'ltr'}
                onClick={() => {
                  if (line.time !== null) {
                    void audioEngine.seek(line.time);
                  }
                }}
                className={`block w-full transition-all duration-300 cursor-pointer hover:opacity-85 hover:blur-0 ${
                  line.isRtl ? 'text-right' : 'text-left'
                } ${blurClass}`}
              >
                <span
                  className={`block leading-snug tracking-[-0.015em] ${
                    isActive
                      ? 'text-xl sm:text-2xl font-medium text-[var(--fg)]'
                      : 'text-base sm:text-lg font-normal text-[var(--fg)]'
                  }`}
                >
                  {line.text}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div
          dir={parsed.isRtl ? 'rtl' : 'ltr'}
          className={`flex-1 overflow-y-auto vanta-scroll py-4 space-y-3.5 pr-2 ${
            parsed.isRtl ? 'text-right' : 'text-left'
          }`}
        >
          {parsed.lines.map((line, idx) => (
            <p
              key={idx}
              dir={line.isRtl ? 'rtl' : 'ltr'}
              className="text-base leading-relaxed text-[var(--fg)] opacity-85"
            >
              {line.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
