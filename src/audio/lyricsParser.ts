import type { LyricLine, ParsedLyrics } from '../types/music';

// Arabic, Hebrew, Syriac, Thaana, N'Ko, and RTL Presentation Forms
const RTL_CHAR_REGEX = /[\u0591-\u07FF\u200F\u202B\u202E\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const LRC_TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_META_TAG_REGEX = /^\[(ar|ti|al|au|by|length|offset|re|ve):.*\]$/i;

export function containsRtlText(text: string): boolean {
  return RTL_CHAR_REGEX.test(text);
}

/**
 * Parses Time-Synced LRC, Plain Unsynced Text, and RTL Unicode / Arabic
 * (both synced and unsynced) lyrics into a unified render structure.
 */
export function parseLyrics(raw?: string | null): ParsedLyrics | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const rawLines = trimmed.split(/\r?\n/);
  const syncedLines: LyricLine[] = [];
  const plainLines: LyricLine[] = [];
  let offsetMs = 0;

  for (const line of rawLines) {
    const clean = line.trim();
    if (!clean) continue;

    // Parse optional LRC [offset:+/-ms] tag
    const offsetMatch = clean.match(/^\[offset:([+-]?\d+)\]$/i);
    if (offsetMatch) {
      offsetMs = Number.parseInt(offsetMatch[1], 10) || 0;
      continue;
    }

    if (LRC_META_TAG_REGEX.test(clean)) {
      continue;
    }

    const matches = Array.from(clean.matchAll(LRC_TIMESTAMP_REGEX));
    if (matches.length > 0) {
      const text = clean.replace(LRC_TIMESTAMP_REGEX, '').trim();
      const lineRtl = containsRtlText(text);
      for (const m of matches) {
        const mins = Number.parseInt(m[1], 10);
        const secs = Number.parseInt(m[2], 10);
        const fracRaw = m[3] ?? '0';
        const fracSeconds =
          fracRaw.length === 1
            ? Number.parseInt(fracRaw, 10) / 10
            : fracRaw.length === 2
              ? Number.parseInt(fracRaw, 10) / 100
              : Number.parseInt(fracRaw, 10) / 1000;
        const time = Math.max(0, mins * 60 + secs + fracSeconds + offsetMs / 1000);
        if (text) {
          syncedLines.push({ time, text, isRtl: lineRtl });
        }
      }
    } else {
      plainLines.push({
        time: null,
        text: clean,
        isRtl: containsRtlText(clean),
      });
    }
  }

  if (syncedLines.length > 0) {
    syncedLines.sort((a, b) => (a.time ?? 0) - (b.time ?? 0));
    const rtlCount = syncedLines.filter((l) => l.isRtl).length;
    return {
      mode: 'synced',
      isRtl: rtlCount >= Math.ceil(syncedLines.length / 2),
      lines: syncedLines,
    };
  }

  if (plainLines.length > 0) {
    const rtlCount = plainLines.filter((l) => l.isRtl).length;
    return {
      mode: 'unsynced',
      isRtl: rtlCount >= Math.ceil(plainLines.length / 2),
      lines: plainLines,
    };
  }

  return null;
}

export function findActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].time;
    if (t !== null && t <= currentTime + 0.08) {
      active = i;
    } else if (t !== null && t > currentTime + 0.08) {
      break;
    }
  }
  return active;
}
