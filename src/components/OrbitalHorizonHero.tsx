import { useEffect, useState } from 'react';
import {
  DolbyAtmosHeroMark,
  DsdHeroMark,
  HiResLosslessHeroMark,
  LosslessHeroMark,
} from './FormatMarks';

const ITEMS = [
  { key: 'dsd', render: () => <DsdHeroMark /> },
  { key: 'atmos', render: () => <DolbyAtmosHeroMark /> },
  { key: 'lossless', render: () => <LosslessHeroMark /> },
  { key: 'hires', render: () => <HiResLosslessHeroMark /> },
] as const;

const COUNT = ITEMS.length;
const DWELL_MS = 2700;
const TRANSITION_MS = 1450;
const CYCLE_STEP_MS = DWELL_MS + TRANSITION_MS;

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

/**
 * Centerpiece 3D cylindrical / orbital depth rotation.
 * Cycles smoothly in exact order: DSD -> Dolby Atmos -> Lossless -> Hi-Res Lossless.
 * Mimics a celestial body rising from the lower depth horizon into sharp center focus,
 * then arcing upward and receding softly into the dark horizon behind.
 */
export function OrbitalHorizonHero() {
  // Continuous phase in [0, COUNT)
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      const interval = window.setInterval(() => {
        setPhase((prev) => (Math.floor(prev) + 1) % COUNT);
      }, CYCLE_STEP_MS);
      return () => window.clearInterval(interval);
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const totalCycleMs = CYCLE_STEP_MS * COUNT;
      const cyclePos = elapsed % totalCycleMs;
      const stepIndex = Math.floor(cyclePos / CYCLE_STEP_MS);
      const stepElapsed = cyclePos - stepIndex * CYCLE_STEP_MS;

      let frac = 0;
      if (stepElapsed > DWELL_MS) {
        const rawT = (stepElapsed - DWELL_MS) / TRANSITION_MS;
        frac = easeInOutQuart(Math.min(1, Math.max(0, rawT)));
      }

      setPhase((stepIndex + frac) % COUNT);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const activeIndex = Math.round(phase) % COUNT;

  return (
    <div
      className="relative w-full max-w-2xl h-[260px] sm:h-[290px] flex items-center justify-center overflow-hidden select-none"
      aria-live="off"
    >
      {/* Subtle monochrome backlight / rim-glow behind the active focal plane */}
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] sm:w-[440px] h-[140px] rounded-full blur-[68px]"
        style={{
          background: 'radial-gradient(ellipse at center, var(--glow-soft) 0%, transparent 72%)',
        }}
      />

      {/* Razor-thin horizon arc line beneath the focal plane */}
      <div
        className="pointer-events-none absolute bottom-[38px] left-1/2 -translate-x-1/2 w-[260px] sm:w-[360px] h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, var(--border-strong) 50%, transparent 100%)',
        }}
      />

      {/* 3D Orbital Stage */}
      <div className="orbital-stage relative w-full h-full flex items-center justify-center">
        {ITEMS.map((item, idx) => {
          // Signed shortest angular offset in [-COUNT/2, COUNT/2)
          // Positive delta = upcoming (rises from below); Negative delta = previous (arcs upward & recedes)
          let delta = idx - phase;
          if (delta > COUNT / 2) delta -= COUNT;
          if (delta < -COUNT / 2) delta += COUNT;

          const angleRad = (delta / COUNT) * Math.PI * 2;
          const radiusY = 112;
          const radiusZ = 155;

          const y = Math.sin(angleRad) * radiusY;
          const z = (Math.cos(angleRad) - 1) * radiusZ; // 0 at center front, -310 at back
          const rotateX = -Math.sin(angleRad) * 52; // tilted along the 3D X-axis curve
          const cos = Math.cos(angleRad); // 1 at front, 0 at ±90deg, -1 at back

          const proximity = Math.max(0, cos);
          const scale = 0.72 + proximity * 0.28;
          const opacity = cos <= -0.15 ? 0 : Math.pow(Math.max(0, (cos + 0.15) / 1.15), 1.65);
          const blurPx = (1 - proximity) * 7.5;
          const isFront = proximity > 0.88;

          return (
            <div
              key={item.key}
              className="orbital-item absolute inset-0 flex items-center justify-center pointer-events-none"
              style={{
                transform: `translate3d(0, ${y.toFixed(2)}px, ${z.toFixed(2)}px) rotateX(${rotateX.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
                opacity: Number(opacity.toFixed(3)),
                filter: blurPx > 0.15 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                zIndex: Math.round(proximity * 20),
              }}
            >
              <div
                style={{
                  filter: isFront ? 'drop-shadow(0 0 22px var(--glow-rim))' : 'none',
                }}
              >
                {item.render()}
              </div>
            </div>
          );
        })}
      </div>

      {/* Top and bottom horizon depth fades */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-16 z-30"
        style={{
          background: 'linear-gradient(to bottom, var(--horizon-fade) 10%, transparent 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-16 z-30"
        style={{
          background: 'linear-gradient(to top, var(--horizon-fade) 12%, transparent 100%)',
        }}
      />

      {/* Minimal 4-dot orbital cycle indicator */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2">
        {ITEMS.map((item, i) => (
          <span
            key={item.key}
            className="h-1 rounded-full transition-all duration-500"
            style={{
              width: i === activeIndex ? '18px' : '4px',
              backgroundColor: i === activeIndex ? 'var(--fg)' : 'var(--border-strong)',
            }}
          />
        ))}
      </div>
    </div>
  );
}
