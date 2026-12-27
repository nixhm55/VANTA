import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import type { EngineSnapshot, ThemeMode } from '../types/music';
import type { VoidAtmosEngine, VoidAtmosProfile } from '../types/voidAudio';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  ambienceEnabled: boolean;
  onToggleAmbience: (enabled: boolean) => void;
  engine: EngineSnapshot;
}

const ATMOS_ENGINE_OPTIONS: ReadonlyArray<{ value: VoidAtmosEngine; label: string }> = [
  { value: 'vanta', label: 'VANTA Dolby Atmos' },
  { value: 'native', label: 'Native Dolby Atmos' },
];

const SPATIAL_IMMERSION_OPTIONS: ReadonlyArray<{ value: VoidAtmosProfile; label: string }> = [
  { value: 'intimate', label: 'Intimate' },
  { value: 'studio', label: 'Studio' },
  { value: 'cinema', label: 'Cinema' },
];

export function SettingsModal({
  open,
  onClose,
  theme,
  onChangeTheme,
  ambienceEnabled,
  onToggleAmbience,
  engine,
}: SettingsModalProps) {
  const [atmosMenuOpen, setAtmosMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setAtmosMenuOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!atmosMenuOpen) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setAtmosMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAtmosMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [atmosMenuOpen]);

  if (!open) return null;

  const selectedAtmosOption =
    ATMOS_ENGINE_OPTIONS.find((opt) => opt.value === engine.atmosEngine) ?? ATMOS_ENGINE_OPTIONS[0];
  const showSpatialImmersion =
    engine.nativeAtmosSupported !== true || engine.atmosEngine === 'vanta';

  const handleSelectAtmosEngine = (next: VoidAtmosEngine) => {
    setAtmosMenuOpen(false);
    void audioEngine.setAtmosEngine(next);
  };

  const handleSelectAtmosProfile = (next: VoidAtmosProfile) => {
    void audioEngine.setAtmosProfile(next);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] overflow-visible"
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

          {/* Dolby Atmos Section */}
          <section className="space-y-4 pb-4 border-b border-[var(--border)]">
            {/* Hardware-Gated Dolby Atmos Engine Selector (only rendered when nativeAtmosSupported === true) */}
            {engine.nativeAtmosSupported === true && (
              <div className="space-y-2.5">
                <div>
                  <div className="text-xs font-medium text-[var(--fg)]">Dolby Atmos Engine</div>
                  <div className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                    Applies to Dolby Atmos tracks only
                  </div>
                </div>

                <div ref={dropdownRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={atmosMenuOpen}
                    onClick={() => setAtmosMenuOpen((prev) => !prev)}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-xs font-medium text-[var(--fg)] transition-colors cursor-pointer ${
                      atmosMenuOpen
                        ? 'border-[var(--fg)] bg-[var(--bg-surface-hover)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    <span className="truncate">{selectedAtmosOption.label}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform duration-200 ${
                        atmosMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {atmosMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Dolby Atmos Engine"
                      className="absolute left-0 right-0 top-full mt-1.5 z-20 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] p-1 shadow-[0_14px_40px_rgba(0,0,0,0.55)]"
                    >
                      {ATMOS_ENGINE_OPTIONS.map((option) => {
                        const isSelected = option.value === engine.atmosEngine;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelectAtmosEngine(option.value)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--bg-surface-hover)] text-[var(--fg)] font-medium'
                                : 'text-[var(--fg-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--fg)]'
                            }`}
                          >
                            <span>{option.label}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-[var(--fg)] shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* VANTA Studio BRIR Spatial Immersion Profile (visible when VANTA Atmos is selected or native Atmos is unsupported) */}
            {showSpatialImmersion && (
              <div className="space-y-2.5">
                <div>
                  <div className="text-xs font-medium text-[var(--fg)]">Spatial Immersion</div>
                  <div className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                    VANTA 7.1.4 Studio BRIR room acoustic profile
                  </div>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Spatial Immersion"
                  className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]"
                >
                  {SPATIAL_IMMERSION_OPTIONS.map((option) => {
                    const isSelected = engine.atmosProfile === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelectAtmosProfile(option.value)}
                        className={`px-2.5 py-2 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--invert-bg)] text-[var(--invert-fg)] shadow-sm'
                            : 'text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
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
