import type { FormatBadgeLabel, FormatTier } from '../types/music';

interface MarkProps {
  className?: string;
}

/**
 * Exact interlocking geometric ribbon DSD wordmark (fill="currentColor").
 * Traced with sub-pixel precision: forward-slanted top-left D, continuous woven S
 * with crisp negative-space cuts, swept bottom-left D base, and slanted right D loop.
 */
export function DsdLogoSvg({ className = 'h-11 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="0 0 189 65"
      className={className}
      fill="currentColor"
      aria-label="DSD"
      role="img"
    >
      {/* Top-left D upper ribbon */}
      <path d="M31.5 0H59.8C74.5 0 85.4 9.5 88.6 22.3H66.8C62.5 18.6 58.2 17 53.5 17H16.6L31.5 0Z" />
      {/* Center-top S upper cap with parallel diagonal cut */}
      <path d="M75 0H123.5L108.4 17H90.8C87.4 9.8 82 4 75 0Z" />
      {/* Right D loop with clean diagonal top-left cut */}
      <path d="M129 0H154.5C175.8 0 188.2 12.2 188.2 27.6C188.2 47.4 172 64.2 148.5 64.2H107.5C114.6 59.8 119.4 54 121.6 47.4H148.2C161.2 47.4 167.6 39.2 167.6 29.6C167.6 21.6 161.4 17 151 17H113.7L129 0Z" />
      {/* Continuous woven center S ribbon */}
      <path d="M37.4 20H56.2C56.6 23.6 58.5 25.4 61.5 25.4H100C113 25.4 119 32 119 41.4C119 54.8 108 64.2 92 64.2H64.8C73.4 60.4 81.2 54.4 86 47.4H94.2C97.8 47.4 99.4 45.2 99.4 42.4C99.4 39.8 97.6 38.5 94.5 38.5H55.5C43.2 38.5 37.4 31.8 37.4 22V20Z" />
      {/* Bottom-left swept D lower ribbon */}
      <path d="M64.4 41.5H85.2C78.8 55.6 64.4 64.2 47 64.2H0L10.4 47.4H51.4C56.8 47.4 61.4 45.2 64.4 41.5Z" />
    </svg>
  );
}

/**
 * Exact solid opposing Double-D Dolby spatial emblem (fill="currentColor").
 */
export function DolbyDoubleDSvg({ className = 'h-8 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="0 0 34 24"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      {/* Left solid D: flat left edge, rounded right semicircle */}
      <path d="M1 1H8.4C13.9 1 16.1 5.7 16.1 12C16.1 18.3 13.9 23 8.4 23H1V1Z" />
      {/* Right solid mirrored D: rounded left semicircle, flat right edge */}
      <path d="M33 1H25.6C20.1 1 17.9 5.7 17.9 12C17.9 18.3 20.1 23 25.6 23H33V1Z" />
    </svg>
  );
}

/**
 * Exact intertwined sinusoidal twin-wave acoustic mark (stroke="currentColor").
 * 3-crest / 3-trough phase-shifted sinusoidal ribbon with zero leading separator dot.
 */
export function TwinWaveIcon({ className = 'h-7 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="0 0 36 26"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.35"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.2 13.4C3.8 5.4 6.6 3 8.7 3C11.4 3 13.1 9.6 15.1 16.2C16.8 21.6 18.6 23 20.3 23C22.2 23 24.1 20.2 25.6 13.4" />
      <path d="M7.6 13.4C9.2 5.4 12 3 14.1 3C16.8 3 18.5 9.6 20.5 16.2C22.2 21.6 24 23 25.7 23C27.6 23 29.5 20.2 31 13.4" />
      <path d="M13 13.4C14.6 5.4 17.4 3 19.5 3C22.2 3 23.9 9.6 25.9 16.2C27.6 21.6 29.4 23 31.1 23C32.4 23 33.4 21.4 34.2 17.8" />
    </svg>
  );
}

/**
 * Hero Marks — optically balanced height and visual weight inside the 3D orbital stage.
 */
export function DsdHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center justify-center select-none text-[var(--fg)] ${className}`}>
      <DsdLogoSvg className="h-12 sm:h-14 md:h-[58px] w-auto" />
    </div>
  );
}

export function DolbyAtmosHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center gap-3.5 sm:gap-4 select-none text-[var(--fg)] ${className}`}>
      <DolbyDoubleDSvg className="h-8 sm:h-9 md:h-[38px] w-auto shrink-0" />
      <span className="text-[32px] sm:text-[38px] md:text-[42px] font-normal tracking-[-0.025em] leading-none whitespace-nowrap">
        Dolby Atmos
      </span>
    </div>
  );
}

export function LosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 select-none text-[var(--fg)] ${className}`}>
      <TwinWaveIcon className="h-8 sm:h-9 md:h-[38px] w-auto shrink-0" />
      <span className="text-[32px] sm:text-[38px] md:text-[42px] font-semibold tracking-[-0.025em] leading-none whitespace-nowrap">
        Lossless
      </span>
    </div>
  );
}

export function HiResLosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 select-none text-[var(--fg)] ${className}`}>
      <TwinWaveIcon className="h-8 sm:h-9 md:h-[38px] w-auto shrink-0" />
      <span className="text-[30px] sm:text-[36px] md:text-[40px] font-semibold tracking-[-0.025em] leading-none whitespace-nowrap">
        Hi-Res Lossless
      </span>
    </div>
  );
}

interface FormatBadgeProps {
  tier: FormatTier;
  label: FormatBadgeLabel;
  compact?: boolean;
}

export function FormatBadge({ tier, label, compact = false }: FormatBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] text-[var(--fg)] select-none ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } font-medium tracking-[0.04em]`}
    >
      {tier === 'dsd' && (
        <DsdLogoSvg className={compact ? 'h-2.5 w-auto' : 'h-3 w-auto'} />
      )}
      {tier === 'atmos' && (
        <DolbyDoubleDSvg className={compact ? 'h-2.5 w-auto' : 'h-3 w-auto'} />
      )}
      {(tier === 'lossless' || tier === 'hires') && (
        <TwinWaveIcon className={compact ? 'h-2.5 w-auto' : 'h-3 w-auto'} />
      )}
      <span>{label}</span>
    </span>
  );
}
