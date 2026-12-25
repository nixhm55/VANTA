import { X } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import type { EngineSnapshot, ThemeMode } from '../types/music';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  ambienceEnabled: boolean;
  onToggleAmbience: (enabled: boolean) => void;
  engine: EngineSnapshot;
}

export function SettingsModal({
  open,
  onClose,
  theme,
  onChangeTheme,
  ambienceEnabled,
  onToggleAmbience,
  engine,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="px-6 h-14 border-b border-[var(--border)] flex items-center justify-between">
          <h2 className="text-sm font-medium tracking-[-0.01em] text-[var(--fg)]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Monochrome Theme Switch */}
          <section className="space-y-2.5">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)]">
              Appearance
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChangeTheme('black')}
                className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all cursor-pointer ${
                  theme === 'black'
                    ? 'border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="text-xs font-medium">Pure Black</span>
                <span className="w-3.5 h-3.5 rounded-full bg-black border border-white/40" />
              </button>
              <button
                type="button"
                onClick={() => onChangeTheme('white')}
                className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-all cursor-pointer ${
                  theme === 'white'
                    ? 'border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="text-xs font-medium">Pure White</span>
                <span className="w-3.5 h-3.5 rounded-full bg-white border border-black/30" />
              </button>
            </div>
          </section>

          {/* Player Visual Ambience */}
          <section className="flex items-center justify-between gap-4 py-3 border-y border-[var(--border)]">
            <div>
              <div className="text-xs font-medium text-[var(--fg)]">Subtle Cover Ambience</div>
              <div className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                Soft monochrome luminance behind active artwork.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ambienceEnabled}
              onClick={() => onToggleAmbience(!ambienceEnabled)}
              className={`relative shrink-0 w-10 h-6 rounded-full border transition-colors cursor-pointer ${
                ambienceEnabled
                  ? 'bg-[var(--fg)] border-[var(--fg)]'
                  : 'bg-[var(--bg-surface)] border-[var(--border-strong)]'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full transition-transform duration-200 ${
                  ambienceEnabled
                    ? 'translate-x-[18px] bg-[var(--bg)]'
                    : 'translate-x-[3px] bg-[var(--fg-muted)]'
                }`}
              />
            </button>
          </section>

          {/* Audio Engine Defaults */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)]">
                Audio Engine Defaults
              </span>
              <span className="text-[11px] text-[var(--fg-subtle)]">
                {engine.mode === 'native' ? 'VOID-ENGINE Native' : 'Browser Preview'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center justify-between py-1 cursor-pointer">
                <span className="text-[var(--fg-muted)]">Loudness Normalization (LUFS)</span>
                <input
                  type="checkbox"
                  checked={engine.dsp.loudnessNormalization}
                  onChange={(e) => void audioEngine.setLoudnessNormalization(e.target.checked)}
                  className="accent-[var(--fg)] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between py-1 cursor-pointer">
                <span className="text-[var(--fg-muted)]">True-Peak Limiter (-1.0 dBTP)</span>
                <input
                  type="checkbox"
                  checked={engine.dsp.truePeakLimiter}
                  onChange={(e) => void audioEngine.setTruePeakLimiter(e.target.checked)}
                  className="accent-[var(--fg)] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between py-1 cursor-pointer">
                <span className="text-[var(--fg-muted)]">Bit-Perfect / Native DoP</span>
                <input
                  type="checkbox"
                  checked={engine.dsp.bitPerfect}
                  onChange={(e) => void audioEngine.setBitPerfect(e.target.checked)}
                  className="accent-[var(--fg)] w-3.5 h-3.5 cursor-pointer"
                />
              </label>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
