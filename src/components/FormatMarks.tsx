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
 * Official-proportion solid opposing Double-D Dolby emblem (28x20 = 1.4:1).
 * Flat outer vertical edges, true semicircular inner arcs, crisp center vertical gap.
 */
export function DolbyDoubleDSvg({ className = 'h-7 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="0 0 28 20"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M0 0H3A10 10 0 0 1 3 20H0V0Z" />
      <path d="M28 0H25A10 10 0 0 0 25 20H28V0Z" />
    </svg>
  );
}

/**
 * Official-proportion intertwined sinusoidal Lossless wave emblem (32x20 = 1.6:1).
 * Point-symmetric 3-crest / 3-trough acoustic ribbon with clean airy spacing and zero leading dot.
 */
export function TwinWaveIcon({ className = 'h-7 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="0 0 32 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1.2 10.8C2.4 4.6 4.1 2.2 5.7 2.2C7.8 2.2 9.2 6.8 10.6 10.6C12 14.4 13.3 17.8 14.9 17.8C16 17.8 16.9 16.6 17.7 14.4" />
      <path d="M7.1 10.8C8.3 4.6 10 2.2 11.6 2.2C13.7 2.2 15.1 6.8 16.5 10.6C17.9 14.4 19.2 17.8 20.8 17.8C22.4 17.8 23.9 15.2 25.1 9.2" />
      <path d="M14.3 5.6C15.1 3.4 16 2.2 17.1 2.2C18.7 2.2 20 5.6 21.4 9.4C22.8 13.2 24.2 17.8 26.3 17.8C27.9 17.8 29.6 15.4 30.8 9.2" />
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
      <DolbyDoubleDSvg className="h-7 sm:h-8 md:h-[34px] w-auto shrink-0" />
      <div className="inline-flex items-baseline gap-2.5 text-[32px] sm:text-[38px] md:text-[42px] leading-none whitespace-nowrap">
        <span className="font-semibold tracking-[-0.03em]">Dolby</span>
        <span className="font-light tracking-[-0.015em] opacity-90">Atmos</span>
      </div>
    </div>
  );
}

export function LosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center gap-3 sm:gap-3.5 select-none text-[var(--fg)] ${className}`}>
      <TwinWaveIcon className="h-7 sm:h-8 md:h-[34px] w-auto shrink-0" />
      <span className="text-[32px] sm:text-[38px] md:text-[42px] font-medium tracking-[-0.025em] leading-none whitespace-nowrap">
        Lossless
      </span>
    </div>
  );
}

export function HiResLosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div className={`inline-flex items-center gap-3 sm:gap-3.5 select-none text-[var(--fg)] ${className}`}>
      <TwinWaveIcon className="h-7 sm:h-8 md:h-[34px] w-auto shrink-0" />
      <span className="text-[30px] sm:text-[36px] md:text-[40px] font-medium tracking-[-0.025em] leading-none whitespace-nowrap">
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
