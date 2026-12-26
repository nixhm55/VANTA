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
export function DolbyDoubleDSvg({ className = 'h-8 w-auto' }: MarkProps) {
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
 * Sculpted variable-width filled Lossless acoustic coil (fill="currentColor").
 * Shared identically by both Lossless and Hi-Res Lossless: bold diagonal downward
 * sweeps tapering smoothly into razor-thin harmonic return tips with 180° symmetry.
 */
export function TwinWaveIcon({ className = 'h-8 w-auto' }: MarkProps) {
  return (
    <svg
      viewBox="2 2 67 40"
      className={className}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M4.71 22.25L5.61 19.78L6.54 17.39L7.48 15.13L8.43 13.05L9.37 11.21L10.30 9.65L11.19 8.45L12.00 7.65L12.63 7.28L12.95 7.27L13.04 7.39L13.25 7.61L13.69 8.15L14.29 9.07L14.97 10.37L15.71 12.00L16.47 13.90L17.27 16.03L18.09 18.34L18.93 20.76L19.78 23.23L20.66 25.72L21.56 28.14L22.47 30.47L23.41 32.64L24.38 34.61L25.39 36.35L26.46 37.84L27.63 39.04L28.99 39.93L30.59 40.32L32.18 40.03L33.48 39.21L34.50 38.07L35.38 36.67L33.10 35.19L32.25 36.13L31.55 36.65L31.11 36.75L30.98 36.66L30.85 36.49L30.48 36.07L29.92 35.28L29.26 34.10L28.54 32.58L27.79 30.76L27.00 28.70L26.19 26.45L25.36 24.06L24.51 21.59L23.63 19.11L22.74 16.66L21.83 14.29L20.90 12.07L19.94 10.02L18.95 8.20L17.90 6.63L16.77 5.33L15.49 4.33L13.96 3.74L12.33 3.80L10.92 4.47L9.82 5.52L8.90 6.83L8.07 8.40L7.27 10.20L6.48 12.23L5.70 14.44L4.92 16.80L4.12 19.26L3.29 21.75Z" />
      <path d="M18.96 20.19L20.02 17.45L21.09 14.87L22.18 12.54L23.25 10.54L24.30 8.95L25.27 7.85L26.05 7.31L26.45 7.27L26.56 7.40L26.84 7.72L27.42 8.47L28.15 9.74L28.97 11.46L29.84 13.57L30.75 15.98L31.69 18.62L32.65 21.40L33.64 24.24L34.65 27.06L35.69 29.76L36.76 32.29L37.86 34.56L39.02 36.54L40.25 38.18L41.66 39.45L43.34 40.22L45.21 40.19L46.78 39.37L47.98 38.10L48.98 36.49L49.91 34.55L50.81 32.32L51.70 29.83L52.60 27.14L53.52 24.33L52.04 23.81L50.98 26.55L49.91 29.13L48.82 31.46L47.75 33.46L46.70 35.05L45.73 36.15L44.95 36.69L44.55 36.73L44.44 36.60L44.16 36.28L43.58 35.53L42.85 34.26L42.03 32.54L41.16 30.43L40.25 28.02L39.31 25.38L38.35 22.60L37.36 19.76L36.35 16.94L35.31 14.24L34.24 11.71L33.14 9.44L31.98 7.46L30.75 5.82L29.34 4.55L27.66 3.78L25.79 3.81L24.22 4.63L23.02 5.90L22.02 7.51L21.09 9.45L20.19 11.68L19.30 14.17L18.40 16.86L17.48 19.67Z" />
      <path d="M37.90 8.81L38.75 7.87L39.45 7.35L39.89 7.25L40.02 7.34L40.15 7.51L40.52 7.93L41.08 8.72L41.74 9.90L42.46 11.42L43.21 13.24L44.00 15.30L44.81 17.55L45.64 19.94L46.49 22.41L47.37 24.89L48.26 27.34L49.17 29.71L50.10 31.93L51.06 33.98L52.05 35.80L53.10 37.37L54.23 38.67L55.51 39.67L57.04 40.26L58.67 40.20L60.08 39.53L61.18 38.48L62.10 37.17L62.93 35.60L63.73 33.80L64.52 31.77L65.30 29.56L66.08 27.20L66.88 24.74L67.71 22.25L66.29 21.75L65.39 24.22L64.46 26.61L63.52 28.87L62.57 30.95L61.63 32.79L60.70 34.35L59.81 35.55L59.00 36.35L58.37 36.72L58.05 36.73L57.96 36.61L57.75 36.39L57.31 35.85L56.71 34.93L56.03 33.63L55.29 32.00L54.53 30.10L53.73 27.97L52.91 25.66L52.07 23.24L51.22 20.77L50.34 18.28L49.44 15.86L48.53 13.53L47.59 11.36L46.62 9.39L45.61 7.65L44.54 6.16L43.37 4.96L42.01 4.07L40.41 3.68L38.82 3.97L37.52 4.79L36.50 5.93L35.62 7.33Z" />
    </svg>
  );
}

/**
 * Hero Marks — optically balanced flagship scale inside the 3D orbital stage.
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
    <div
      className={`inline-flex items-center gap-4 sm:gap-5 select-none text-[var(--fg)] ${className}`}
      style={{
        fontFamily: "'Avenir Next', -apple-system, 'SF Pro Display', 'Inter', sans-serif",
      }}
    >
      <DolbyDoubleDSvg className="h-8 sm:h-9 md:h-[38px] w-auto shrink-0" />
      <div className="inline-flex items-baseline gap-2.5 text-[34px] sm:text-[40px] md:text-[46px] leading-none whitespace-nowrap">
        <span className="font-semibold tracking-[-0.015em]">Dolby</span>
        <span className="font-light tracking-[0.015em]">Atmos</span>
      </div>
    </div>
  );
}

export function LosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div
      className={`inline-flex items-center gap-3.5 sm:gap-4 select-none text-[var(--fg)] ${className}`}
      style={{
        fontFamily: "-apple-system, 'SF Pro Display', 'Inter', sans-serif",
      }}
    >
      <TwinWaveIcon className="h-9 sm:h-10 md:h-[42px] w-auto shrink-0" />
      <span className="text-[34px] sm:text-[40px] md:text-[44px] font-medium tracking-[-0.028em] leading-none whitespace-nowrap">
        Lossless
      </span>
    </div>
  );
}

export function HiResLosslessHeroMark({ className = '' }: MarkProps) {
  return (
    <div
      className={`inline-flex items-center gap-3.5 sm:gap-4 select-none text-[var(--fg)] ${className}`}
      style={{
        fontFamily: "-apple-system, 'SF Pro Display', 'Inter', sans-serif",
      }}
    >
      <TwinWaveIcon className="h-9 sm:h-10 md:h-[42px] w-auto shrink-0" />
      <span className="text-[32px] sm:text-[38px] md:text-[42px] font-medium tracking-[-0.028em] leading-none whitespace-nowrap">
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
      className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] text-[var(--fg)] select-none whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } font-medium tracking-[0.04em]`}
    >
      {tier === 'dsd' && (
        <DsdLogoSvg className={compact ? 'h-2.5 w-auto shrink-0' : 'h-3 w-auto shrink-0'} />
      )}
      {tier === 'atmos' && (
        <DolbyDoubleDSvg className={compact ? 'h-2.5 w-auto shrink-0' : 'h-3 w-auto shrink-0'} />
      )}
      {(tier === 'lossless' || tier === 'hires') && (
        <TwinWaveIcon className={compact ? 'h-2.5 w-auto shrink-0' : 'h-3 w-auto shrink-0'} />
      )}
      <span>{label}</span>
    </span>
  );
}
