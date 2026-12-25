import { Plus } from 'lucide-react';
import { OrbitalHorizonHero } from '../components/OrbitalHorizonHero';

interface HomePageProps {
  onAddSong: () => void;
}

/**
 * Ultra-minimal emblem-free Home Hero:
 * - Centerpiece 3D Orbital Horizon Cycle (DSD -> Dolby Atmos -> Lossless -> Hi-Res Lossless)
 * - Single refined centered "Add Your Song" CTA directly below the stage
 */
export function HomePage({ onAddSong }: HomePageProps) {
  return (
    <main className="min-h-dvh w-full flex flex-col items-center justify-center px-6 pt-16 pb-12">
      <div className="w-full max-w-2xl flex flex-col items-center">
        <OrbitalHorizonHero />

        <div className="mt-10 flex flex-col items-center">
          <button
            type="button"
            onClick={onAddSong}
            className="group relative inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] backdrop-blur-md text-sm font-normal tracking-[0.01em] text-[var(--fg)] transition-all duration-300 cursor-pointer hover:bg-[var(--bg-surface-hover)] hover:border-[var(--fg)] hover:shadow-[0_0_28px_var(--glow-soft)] active:scale-[0.98]"
          >
            <Plus className="w-4 h-4 text-[var(--fg-muted)] group-hover:text-[var(--fg)] transition-colors" />
            <span>Add Your Song</span>
          </button>
        </div>
      </div>
    </main>
  );
}
