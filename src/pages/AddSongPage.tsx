import { useRef, useState } from 'react';
import { AlertCircle, FolderOpen, FolderPlus, HardDrive, Loader2, Upload } from 'lucide-react';
import {
  FILE_INPUT_ACCEPT,
  SUPPORTED_FORMAT_DIRECTORY,
} from '../audio/formatClassifier';
import {
  hasNativeFilePicker,
  hasNativeFolderPicker,
  localTrackSource,
  type TrackImportSummary,
} from '../audio/sources';
import { DolbyDoubleDSvg, DsdLogoSvg, TwinWaveIcon } from '../components/FormatMarks';
import type { Track } from '../types/music';

interface AddSongPageProps {
  engineMode: 'native' | 'browser';
  onTracksImported: (tracks: Track[]) => void;
}

export function AddSongPage({ engineMode, onTracksImported }: AddSongPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [pathInput, setPathInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);

  const isNative = engineMode === 'native';
  const nativePickerAvailable = isNative && hasNativeFilePicker();
  const nativeFolderPickerAvailable = isNative && hasNativeFolderPicker();

  const finishImport = (result: TrackImportSummary) => {
    const { tracks, skippedCount, errors } = result;
    setErrorMessages(errors);

    if (tracks.length === 0) {
      if (errors.length === 0) {
        setStatusMessage(
          skippedCount > 0
            ? `Filtered out ${skippedCount} unsupported or OS junk file${skippedCount > 1 ? 's' : ''}.`
            : 'No supported audio files selected.'
        );
      } else {
        setStatusMessage(null);
      }
      return;
    }

    if (skippedCount > 0) {
      setStatusMessage(
        `Added ${tracks.length} track${tracks.length > 1 ? 's' : ''} (${skippedCount} junk/unsupported skipped).`
      );
    } else {
      setStatusMessage(null);
    }
    onTracksImported(tracks);
  };

  const handleSelectFiles = async () => {
    if (isImporting) return;
    setStatusMessage(null);
    setErrorMessages([]);

    if (nativePickerAvailable && localTrackSource.pickNativeTracks) {
      setIsImporting(true);
      try {
        const result = await localTrackSource.pickNativeTracks({ multiple: true });
        finishImport(result);
      } catch (err) {
        console.error('[VANTA] Failed to select native audio files:', err);
        setErrorMessages([
          err instanceof Error ? err.message : 'Failed to open native audio file picker.',
        ]);
      } finally {
        setIsImporting(false);
      }
      return;
    }

    fileInputRef.current?.click();
  };

  const handleSelectFolder = async () => {
    if (isImporting) return;
    setStatusMessage(null);
    setErrorMessages([]);

    if (nativeFolderPickerAvailable && localTrackSource.pickNativeFolders) {
      setIsImporting(true);
      try {
        const result = await localTrackSource.pickNativeFolders({
          multiple: true,
          directories: true,
          mode: 'folders',
        });
        finishImport(result);
      } catch (err) {
        console.error('[VANTA] Failed to add native audio folder:', err);
        setErrorMessages([
          err instanceof Error ? err.message : 'Failed to scan selected folder.',
        ]);
      } finally {
        setIsImporting(false);
      }
      return;
    }

    // Browser-only fallback using webkitdirectory
    folderInputRef.current?.click();
  };

  const handleBrowserFiles = async (files: FileList | File[]) => {
    if (isImporting || files.length === 0) return;
    setIsImporting(true);
    setStatusMessage(null);
    setErrorMessages([]);
    try {
      const result = await localTrackSource.importFromBrowserFiles(files);
      finishImport(result);
    } catch (err) {
      console.error('[VANTA] Failed to import browser files:', err);
      setErrorMessages([
        err instanceof Error ? err.message : 'Failed to read selected audio files.',
      ]);
    } finally {
      setIsImporting(false);
    }
  };

  const handlePathSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isImporting || !pathInput.trim()) return;
    setIsImporting(true);
    setStatusMessage(null);
    setErrorMessages([]);
    try {
      const paths = pathInput
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      const result = await localTrackSource.importFromPaths(paths);
      if (result.tracks.length > 0) {
        setPathInput('');
      }
      finishImport(result);
    } catch (err) {
      console.error('[VANTA] Failed to load pasted local path:', err);
      setErrorMessages([
        err instanceof Error ? err.message : 'Failed to load the specified local path.',
      ]);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <main className="min-h-dvh w-full max-w-3xl mx-auto px-6 pt-24 pb-20">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-light tracking-[-0.03em] text-[var(--fg)]">
          Add Song
        </h1>
        <p className="text-sm text-[var(--fg-muted)] mt-2 leading-relaxed">
          {isNative
            ? 'Direct zero-copy OS path playback via native audio engine.'
            : 'Select local audio files to play in browser. DSD and Dolby Atmos require the VANTA desktop app.'}
        </p>
      </div>

      {/* Top Upload / Select Zone */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          // Inside VOID-ENGINE, native 'void:file-drop' delivers real absolute OS paths.
          // Only fall back to browser DataTransfer files when running outside VOID-ENGINE.
          if (!isNative && e.dataTransfer.files?.length) {
            void handleBrowserFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-2xl border transition-all duration-200 px-6 py-11 sm:py-14 flex flex-col items-center text-center ${
          isDragging
            ? 'border-[var(--fg)] bg-[var(--bg-surface-hover)] shadow-[0_0_32px_var(--glow-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
        }`}
      >
        <div className="w-12 h-12 rounded-full border border-[var(--border-strong)] bg-[var(--bg)] flex items-center justify-center mb-5 text-[var(--fg)]">
          {isImporting ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : nativePickerAvailable ? (
            <FolderOpen className="w-5 h-5 stroke-[1.5]" />
          ) : (
            <Upload className="w-5 h-5 stroke-[1.5]" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={isImporting}
            onClick={() => void handleSelectFiles()}
            className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-[var(--invert-bg)] text-[var(--invert-fg)] text-sm font-medium tracking-[-0.01em] transition-opacity hover:opacity-90 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <span>{isImporting ? 'Probing Audio Metadata...' : 'Upload / Select Audio Files'}</span>
          </button>

          <button
            type="button"
            disabled={isImporting}
            onClick={() => void handleSelectFolder()}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-full border border-[var(--border-strong)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] text-sm font-normal text-[var(--fg)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 text-[var(--fg-muted)]" />
            <span>Add Folder</span>
          </button>
        </div>

        <p className="text-xs text-[var(--fg-muted)] mt-4 max-w-md leading-relaxed">
          {nativePickerAvailable
            ? 'Uses native OS file picker or Finder drag-and-drop — passes real disk paths directly to the audio engine with zero RAM copying.'
            : 'Drop audio files anywhere in this zone or browse from disk. OS junk (.DS_Store, .m3u, 0-byte files) is filtered automatically.'}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={FILE_INPUT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void handleBrowserFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />

        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void handleBrowserFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
      </section>

      {/* Direct Local OS Path Input */}
      <form onSubmit={(e) => void handlePathSubmit(e)} className="mt-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <HardDrive className="w-4 h-4 text-[var(--fg-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="Or paste a local file path (e.g. /Users/you/Music/Master.mka)"
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] focus:border-[var(--border-strong)] focus:outline-none text-xs text-[var(--fg)] placeholder:text-[var(--fg-subtle)]"
            />
          </div>
          <button
            type="submit"
            disabled={isImporting || !pathInput.trim()}
            className="px-4 py-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-pill)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-35 disabled:cursor-not-allowed text-xs font-medium text-[var(--fg)] transition-colors cursor-pointer shrink-0"
          >
            Load Path
          </button>
        </div>
      </form>

      {errorMessages.length > 0 && (
        <div
          role="alert"
          className="mt-4 px-4 py-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-start gap-2.5 text-xs text-[var(--fg)]"
        >
          <AlertCircle className="w-4 h-4 text-[var(--fg-muted)] shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed">
            {errorMessages.slice(0, 5).map((msg, idx) => (
              <p key={idx}>{msg}</p>
            ))}
            {errorMessages.length > 5 && (
              <p className="text-[var(--fg-muted)]">
                +{errorMessages.length - 5} more error{errorMessages.length - 5 > 1 ? 's' : ''} (see
                console)
              </p>
            )}
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="mt-4 px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] text-xs text-[var(--fg-muted)]">
          {statusMessage}
        </div>
      )}

      {/* Supported Formats Reference Directory */}
      <section className="mt-12">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[11px] uppercase tracking-[0.2em] text-[var(--fg-muted)]">
            Supported Formats
          </h2>
          <span className="text-[11px] text-[var(--fg-subtle)]">
            Audiophile Masters &amp; Everyday Audio
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden bg-[var(--bg-surface)]">
          {SUPPORTED_FORMAT_DIRECTORY.map((entry) => (
            <div
              key={entry.tier}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-6"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--fg)] tracking-[-0.01em] shrink-0">
                  {entry.tier === 'dsd' && <DsdLogoSvg className="h-3 w-auto" />}
                  {entry.tier === 'atmos' && <DolbyDoubleDSvg className="h-3 w-auto" />}
                  {(entry.tier === 'hires' || entry.tier === 'lossless') && (
                    <TwinWaveIcon className="h-3 w-auto" />
                  )}
                  <span>{entry.name}</span>
                </span>
                <span className="text-xs font-mono text-[var(--fg-muted)]">
                  {entry.extensions}
                </span>
              </div>
              <p className="text-xs text-[var(--fg-subtle)] sm:text-right leading-relaxed">
                {entry.spec}
              </p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
