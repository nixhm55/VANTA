import { useEffect } from 'react';
import { RefreshCw, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { audioEngine } from '../audio/engine';
import type { EngineSnapshot } from '../types/music';
import type { VoidAtmosMode } from '../types/voidAudio';

interface AudioEngineDrawerProps {
  open: boolean;
  onClose: () => void;
  engine: EngineSnapshot;
}

const ATMOS_OPTIONS: ReadonlyArray<{ id: VoidAtmosMode; label: string; sub: string }> = [
  { id: 'binaural', label: 'Binaural', sub: 'Headphones' },
  { id: 'speaker', label: 'Speaker', sub: 'Virtualizer' },
  { id: 'stereo', label: 'Stereo', sub: 'Downmix' },
];

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, disabled, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-b border-[var(--border)] last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[var(--fg)]">{label}</div>
        <div className="text-xs text-[var(--fg-muted)] mt-0.5 leading-relaxed">{description}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative shrink-0 w-10 h-6 rounded-full border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          checked
            ? 'bg-[var(--fg)] border-[var(--fg)]'
            : 'bg-[var(--bg-surface)] border-[var(--border-strong)]'
        }`}
      >
        <span
          className={`block w-4 h-4 rounded-full transition-transform duration-200 ${
            checked
              ? 'translate-x-[18px] bg-[var(--bg)]'
              : 'translate-x-[3px] bg-[var(--fg-muted)]'
          }`}
        />
      </button>
    </div>
  );
}

export function AudioEngineDrawer({ open, onClose, engine }: AudioEngineDrawerProps) {
  useEffect(() => {
    if (open && engine.mode === 'native') {
      void audioEngine.refreshOutputDevices();
    }
  }, [open, engine.mode]);

  if (!open) return null;

  const isNative = engine.mode === 'native';
  const atmosDisabled = !isNative || !engine.atmosSupported;
  const eqModified = engine.dsp.eqBands.some((b) => b.gainDb !== 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[var(--scrim)] backdrop-blur-sm"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-md h-full bg-[var(--bg)] border-l border-[var(--border)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        aria-label="Audio Engine and DSP Controls"
      >
        {/* Header */}
        <div className="px-6 h-16 border-b border-[var(--border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 text-[var(--fg)]" />
            <h2 className="text-sm font-medium tracking-[-0.01em] text-[var(--fg)]">
              Audio Engine / DSP
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
            aria-label="Close DSP drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto vanta-scroll px-6 py-5 space-y-7">
          {!isNative && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--fg-muted)] leading-relaxed">
              Running in <span className="text-[var(--fg)] font-medium">Browser Preview Mode</span>.
              Settings are saved locally and apply immediately when opened inside{' '}
              <span className="text-[var(--fg)]">VOID-ENGINE</span> with{' '}
              <code className="text-[11px] text-[var(--fg)]">window.voidAudio</code>.
            </div>
          )}

          {/* Dolby Atmos Render Mode */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)]">
                Dolby Atmos Mode
              </h3>
              <span className="text-[11px] text-[var(--fg-subtle)]">
                {engine.atmosSupported ? 'Cavern Active' : 'Unavailable'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {ATMOS_OPTIONS.map((opt) => {
                const active = engine.dsp.atmosMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={atmosDisabled}
                    onClick={() => void audioEngine.setAtmosMode(opt.id)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'border-[var(--fg)] bg-[var(--invert-bg)] text-[var(--invert-fg)]'
                        : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-xs font-medium">{opt.label}</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        active ? 'opacity-70' : 'text-[var(--fg-muted)]'
                      }`}
                    >
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            {atmosDisabled && (
              <p className="text-[11px] text-[var(--fg-subtle)] leading-relaxed">
                {!isNative
                  ? 'Dolby Atmos spatial rendering (Cavern 16-object decoder) requires VOID-ENGINE max profile.'
                  : 'This VOID-ENGINE build reports atmosSupported: false. Rebuild with dolby_atmos: true to unlock spatial modes.'}
              </p>
            )}
          </section>

          {/* Parametric EQ */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)]">
                Parametric EQ
              </h3>
              <button
                type="button"
                disabled={!eqModified}
                onClick={() => void audioEngine.resetEq()}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-3 py-4">
              <div className="grid grid-cols-10 gap-1 items-end">
                {engine.dsp.eqBands.map((band, idx) => (
                  <div key={band.frequency} className="flex flex-col items-center gap-2">
                    <span className="text-[9px] tabular-nums text-[var(--fg-subtle)]">
                      {band.gainDb > 0 ? `+${band.gainDb}` : band.gainDb}
                    </span>
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={band.gainDb}
                      disabled={engine.dsp.bitPerfect}
                      onChange={(e) =>
                        void audioEngine.setEqBand(idx, Number.parseFloat(e.target.value))
                      }
                      aria-label={`${formatFreq(band.frequency)} Hz band`}
                      className="vanta-eq-range disabled:opacity-35"
                    />
                    <span className="text-[10px] tabular-nums text-[var(--fg-muted)]">
                      {formatFreq(band.frequency)}
                    </span>
                  </div>
                ))}
              </div>
              {engine.dsp.bitPerfect && (
                <p className="mt-3 pt-3 border-t border-[var(--border)] text-[11px] text-[var(--fg-subtle)]">
                  EQ is bypassed while Bit-Perfect / DoP mode is active.
                </p>
              )}
            </div>
          </section>

          {/* Loudness, Limiter & Bit-Perfect */}
          <section className="space-y-1">
            <h3 className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)] mb-2">
              Loudness &amp; Signal Path
            </h3>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] px-4">
              <ToggleRow
                label="Loudness Normalization (LUFS)"
                description="Balances -25 dB Dolby Atmos masters with louder 24-bit ALAC and FLAC tracks."
                checked={engine.dsp.loudnessNormalization}
                disabled={engine.dsp.bitPerfect}
                onChange={(v) => void audioEngine.setLoudnessNormalization(v)}
              />
              <ToggleRow
                label="True-Peak Limiter"
                description="Prevents inter-sample clipping at -1.0 dBTP during EQ boost or loudness gain."
                checked={engine.dsp.truePeakLimiter}
                disabled={engine.dsp.bitPerfect}
                onChange={(v) => void audioEngine.setTruePeakLimiter(v)}
              />
              <ToggleRow
                label="Bit-Perfect / DoP"
                description="Sends untouched PCM or DSD-over-PCM directly to your DAC, bypassing software DSP."
                checked={engine.dsp.bitPerfect}
                onChange={(v) => void audioEngine.setBitPerfect(v)}
              />
            </div>
          </section>

          {/* Output Device Selector */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] uppercase tracking-[0.16em] text-[var(--fg-muted)]">
                Output Device
              </h3>
              {isNative && (
                <button
                  type="button"
                  onClick={() => void audioEngine.refreshOutputDevices()}
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--fg-muted)] hover:text-[var(--fg)] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh</span>
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {engine.outputDevices.map((dev) => {
                const selected = engine.dsp.selectedDeviceId === dev.id;
                return (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => void audioEngine.selectOutputDevice(dev.id)}
                    className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[var(--border-strong)] bg-[var(--bg-surface-hover)] text-[var(--fg)]'
                        : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="text-xs font-medium truncate">{dev.name}</div>
                      {dev.supportsDop && (
                        <div className="text-[10px] text-[var(--fg-subtle)] mt-0.5">
                          DoP Hardware Capable
                        </div>
                      )}
                    </div>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        selected ? 'bg-[var(--fg)]' : 'border border-[var(--border-strong)]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
