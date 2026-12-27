import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { queueHighResCoverLoad } from '../audio/coverCache';

interface ProtectedCoverProps {
  trackId: string;
  previewUrl?: string;
  fullSource?: string;
  quality?: 'preview' | 'high';
  alt: string;
  className?: string;
  roundedClass?: string;
}

/**
 * Two-stage progressive cover art renderer with strict anti-download protection:
 * - Renders lightweight preview immediately.
 * - When quality="high", loads & caches high-res cover one-by-one in background.
 * - Blocks right-click, double-click, drag-and-drop, text/image selection, and
 *   places a transparent pointer-shield layer over the rendered artwork.
 */
export function ProtectedCover({
  trackId,
  previewUrl,
  fullSource,
  quality = 'preview',
  alt,
  className = 'w-12 h-12',
  roundedClass = 'rounded-lg',
}: ProtectedCoverProps) {
  const [highResUrl, setHighResUrl] = useState<string | undefined>(undefined);
  const [highResReady, setHighResReady] = useState(false);

  useEffect(() => {
    setHighResUrl(undefined);
    setHighResReady(false);

    if (quality !== 'high' || !fullSource) return;

    let cancelled = false;
    void queueHighResCoverLoad(trackId, fullSource).then((url) => {
      if (!cancelled && url) {
        setHighResUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [trackId, fullSource, quality]);

  const stopInteraction = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  // If previewUrl is absent but fullSource is an inline data:/blob:/http(s): URL, render it immediately
  const immediateSrc =
    previewUrl ??
    (fullSource &&
    (fullSource.startsWith('data:') ||
      fullSource.startsWith('blob:') ||
      fullSource.startsWith('http://') ||
      fullSource.startsWith('https://'))
      ? fullSource
      : undefined);

  const hasAnyImage = Boolean(immediateSrc || highResUrl);

  return (
    <div
      className={`relative overflow-hidden border border-[var(--border)] bg-[var(--bg-surface)] select-none shrink-0 ${roundedClass} ${className}`}
      onContextMenu={stopInteraction}
      onDoubleClick={stopInteraction}
      onDragStart={stopInteraction}
    >
      {!hasAnyImage ? (
        <div
          key={`empty-${trackId}`}
          className="w-full h-full flex items-center justify-center text-[var(--fg-subtle)] vanta-cover-fade"
        >
          <Disc3 className="w-2/5 h-2/5 stroke-[1.25]" />
        </div>
      ) : (
        <div key={trackId} className="absolute inset-0 vanta-cover-fade">
          {immediateSrc && (
            <img
              src={immediateSrc}
              alt={alt}
              draggable={false}
              loading="lazy"
              decoding="async"
              className="vanta-cover-protected absolute inset-0 w-full h-full object-cover"
            />
          )}
          {quality === 'high' && highResUrl && highResUrl !== immediateSrc && (
            <img
              src={highResUrl}
              alt={alt}
              draggable={false}
              decoding="async"
              onLoad={() => setHighResReady(true)}
              className={`vanta-cover-protected absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                highResReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </div>
      )}

      {/* Transparent pointer-shield layer preventing direct save/drag/callout */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-10 bg-transparent select-none"
        onContextMenu={stopInteraction}
        onDoubleClick={stopInteraction}
        onDragStart={stopInteraction}
      />
    </div>
  );
}
