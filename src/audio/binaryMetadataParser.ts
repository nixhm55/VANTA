import type { VoidAudioMetadata } from '../types/voidAudio';
import { getExtension } from './formatClassifier';

function readUint24BE(view: DataView, offset: number): number {
  return (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
}

function readUint64LE(view: DataView, offset: number): number {
  const lo = view.getUint32(offset, true);
  const hi = view.getUint32(offset + 4, true);
  return hi * 0x100000000 + lo;
}

function readUint64BE(view: DataView, offset: number): number {
  const hi = view.getUint32(offset, false);
  const lo = view.getUint32(offset + 4, false);
  return hi * 0x100000000 + lo;
}

function readSyncsafe32(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  const end = Math.min(bytes.length, offset + length);
  for (let i = offset; i < end; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function decodeId3Text(bytes: Uint8Array, encoding: number): string {
  if (bytes.length === 0) return '';
  let end = bytes.length;
  // Strip trailing NULs
  if (encoding === 1 || encoding === 2) {
    while (end >= 2 && bytes[end - 1] === 0 && bytes[end - 2] === 0) end -= 2;
  } else {
    while (end >= 1 && bytes[end - 1] === 0) end -= 1;
  }
  const slice = bytes.subarray(0, end);
  if (slice.length === 0) return '';

  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(slice).trim();
    }
    if (encoding === 1) {
      if (slice.length >= 2 && slice[0] === 0xfe && slice[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(slice.subarray(2)).trim();
      }
      if (slice.length >= 2 && slice[0] === 0xff && slice[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(slice.subarray(2)).trim();
      }
      return new TextDecoder('utf-16le').decode(slice).trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(slice).trim();
    }
    return new TextDecoder('utf-8').decode(slice).trim();
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(slice).replace(/\0/g, '').trim();
  }
}

function findNullTerminator(bytes: Uint8Array, start: number, doubleByte: boolean): number {
  if (!doubleByte) {
    for (let i = start; i < bytes.length; i += 1) {
      if (bytes[i] === 0) return i;
    }
    return bytes.length;
  }
  for (let i = start; i + 1 < bytes.length; i += 2) {
    if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
  }
  return bytes.length;
}

function bytesToImageBlobUrl(imgBytes: Uint8Array, mimeHint?: string): string | undefined {
  if (imgBytes.length < 16) return undefined;
  let mime = mimeHint && mimeHint.includes('/') ? mimeHint : '';
  if (!mime) {
    if (imgBytes[0] === 0xff && imgBytes[1] === 0xd8) mime = 'image/jpeg';
    else if (imgBytes[0] === 0x89 && imgBytes[1] === 0x50) mime = 'image/png';
    else if (readAscii(imgBytes, 0, 4) === 'RIFF' && readAscii(imgBytes, 8, 4) === 'WEBP') {
      mime = 'image/webp';
    } else {
      mime = 'image/jpeg';
    }
  }
  const copy = new Uint8Array(imgBytes.byteLength);
  copy.set(imgBytes);
  return URL.createObjectURL(new Blob([copy], { type: mime }));
}

/**
 * Parses ID3v2.2 / ID3v2.3 / ID3v2.4 tag blocks (used by MP3, DSF, DFF, WAV, AIFF).
 */
function parseId3v2(buffer: ArrayBuffer): Partial<VoidAudioMetadata> {
  const result: Partial<VoidAudioMetadata> = {};
  if (buffer.byteLength < 10) return result;
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (readAscii(bytes, 0, 3) !== 'ID3') return result;

  const majorVersion = view.getUint8(3);
  const flags = view.getUint8(5);
  const tagSize = readSyncsafe32(view, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);

  let offset = 10;
  // Skip extended header if present (bit 6)
  if ((flags & 0x40) !== 0 && offset + 4 <= tagEnd) {
    const extSize =
      majorVersion === 4 ? readSyncsafe32(view, offset) : view.getUint32(offset, false);
    offset += majorVersion === 4 ? extSize : extSize + 4;
  }

  let albumArtist = '';

  while (offset < tagEnd) {
    if (bytes[offset] === 0) break;

    let frameId = '';
    let frameSize = 0;
    let headerSize = 0;

    if (majorVersion === 2) {
      if (offset + 6 > tagEnd) break;
      frameId = readAscii(bytes, offset, 3);
      frameSize = readUint24BE(view, offset + 3);
      headerSize = 6;
    } else {
      if (offset + 10 > tagEnd) break;
      frameId = readAscii(bytes, offset, 4);
      frameSize =
        majorVersion === 4 ? readSyncsafe32(view, offset + 4) : view.getUint32(offset + 4, false);
      headerSize = 10;
    }

    if (frameSize <= 0 || offset + headerSize + frameSize > tagEnd) break;
    const payload = bytes.subarray(offset + headerSize, offset + headerSize + frameSize);
    offset += headerSize + frameSize;

    if (frameId === 'TIT2' || frameId === 'TT2') {
      const text = decodeId3Text(payload.subarray(1), payload[0]);
      if (text) result.title = text;
    } else if (frameId === 'TPE1' || frameId === 'TP1') {
      const text = decodeId3Text(payload.subarray(1), payload[0]);
      if (text) result.artist = text;
    } else if (frameId === 'TPE2' || frameId === 'TP2') {
      const text = decodeId3Text(payload.subarray(1), payload[0]);
      if (text) albumArtist = text;
    } else if (frameId === 'TALB' || frameId === 'TAL') {
      const text = decodeId3Text(payload.subarray(1), payload[0]);
      if (text) result.album = text;
    } else if (frameId === 'USLT' && payload.length > 4) {
      const encoding = payload[0];
      const doubleByte = encoding === 1 || encoding === 2;
      const descEnd = findNullTerminator(payload, 4, doubleByte);
      const lyricsStart = descEnd + (doubleByte ? 2 : 1);
      if (lyricsStart < payload.length) {
        const text = decodeId3Text(payload.subarray(lyricsStart), encoding);
        if (text) result.lyrics = text;
      }
    } else if (frameId === 'APIC' && !result.coverDataUrl && payload.length > 8) {
      const encoding = payload[0];
      const mimeEnd = findNullTerminator(payload, 1, false);
      const mime = readAscii(payload, 1, mimeEnd - 1);
      const picTypeIdx = mimeEnd + 1;
      const doubleByte = encoding === 1 || encoding === 2;
      const descEnd = findNullTerminator(payload, picTypeIdx + 1, doubleByte);
      const imgStart = descEnd + (doubleByte ? 2 : 1);
      if (imgStart < payload.length) {
        result.coverDataUrl = bytesToImageBlobUrl(payload.subarray(imgStart), mime);
      }
    } else if (frameId === 'PIC' && !result.coverDataUrl && payload.length > 8) {
      const encoding = payload[0];
      const fmt = readAscii(payload, 1, 3).toUpperCase();
      const mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
      const doubleByte = encoding === 1 || encoding === 2;
      const descEnd = findNullTerminator(payload, 5, doubleByte);
      const imgStart = descEnd + (doubleByte ? 2 : 1);
      if (imgStart < payload.length) {
        result.coverDataUrl = bytesToImageBlobUrl(payload.subarray(imgStart), mime);
      }
    }
  }

  if (!result.artist && albumArtist) {
    result.artist = albumArtist;
  }

  return result;
}

function dsdRateFromSampleRate(sr: number): number | undefined {
  if (sr >= 20_000_000) return 512;
  if (sr >= 10_000_000) return 256;
  if (sr >= 5_000_000) return 128;
  if (sr >= 2_000_000) return 64;
  return undefined;
}

/**
 * DSF (Sony DSD Stream File): reads only 92-byte header + ID3v2 footer at metadataOffset.
 * Zero RAM overhead even on 850+ MB DSD256 files.
 */
async function parseDsf(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { isDsd: true, bitDepth: 1, fileSize: file.size };
  const headBuf = await file.slice(0, 92).arrayBuffer();
  if (headBuf.byteLength < 80) return meta;

  const bytes = new Uint8Array(headBuf);
  const view = new DataView(headBuf);

  if (readAscii(bytes, 0, 4) !== 'DSD ') return meta;

  const metadataOffset = readUint64LE(view, 20);

  if (readAscii(bytes, 28, 4) === 'fmt ') {
    const channels = view.getUint32(52, true);
    const sampleRate = view.getUint32(56, true);
    const bitsPerSample = view.getUint32(60, true);
    const sampleCount = readUint64LE(view, 64);

    meta.channels = channels;
    meta.sampleRate = sampleRate;
    meta.bitDepth = bitsPerSample || 1;
    meta.dsdRate = dsdRateFromSampleRate(sampleRate);
    meta.codec = meta.dsdRate ? `DSD${meta.dsdRate}` : 'DSD';
    if (sampleRate > 0 && sampleCount > 0) {
      meta.duration = sampleCount / sampleRate;
    }
  }

  if (metadataOffset > 0 && metadataOffset < file.size) {
    // Cap ID3 read at 16 MB for safety (embedded cover + tags are typically <2 MB)
    const id3End = Math.min(file.size, metadataOffset + 16 * 1024 * 1024);
    const id3Buf = await file.slice(metadataOffset, id3End).arrayBuffer();
    Object.assign(meta, parseId3v2(id3Buf));
  }

  return meta;
}

/**
 * DFF / DSDIFF: reads FRM8 chunks (FS, CHNL, ID3) without loading audio data.
 */
async function parseDff(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { isDsd: true, bitDepth: 1, fileSize: file.size };
  const headBuf = await file.slice(0, 256).arrayBuffer();
  if (headBuf.byteLength < 16) return meta;

  const bytes = new Uint8Array(headBuf);
  if (readAscii(bytes, 0, 4) !== 'FRM8' || readAscii(bytes, 12, 4) !== 'DSD ') {
    return meta;
  }

  let offset = 16;
  const maxWalk = Math.min(file.size, 64 * 1024 * 1024);

  while (offset + 12 <= file.size && offset < maxWalk) {
    const chunkHeadBuf = await file.slice(offset, offset + 12).arrayBuffer();
    const cBytes = new Uint8Array(chunkHeadBuf);
    const cView = new DataView(chunkHeadBuf);
    const id = readAscii(cBytes, 0, 4);
    const size = readUint64BE(cView, 4);
    const dataStart = offset + 12;

    if (id === 'PROP' && size < 65536) {
      const propBuf = await file.slice(dataStart, dataStart + size).arrayBuffer();
      const pBytes = new Uint8Array(propBuf);
      const pView = new DataView(propBuf);
      let pOff = 4; // skip 'SND '
      while (pOff + 12 <= propBuf.byteLength) {
        const subId = readAscii(pBytes, pOff, 4);
        const subSize = readUint64BE(pView, pOff + 4);
        const subData = pOff + 12;
        if (subId === 'FS  ' && subData + 4 <= propBuf.byteLength) {
          const sr = pView.getUint32(subData, false);
          meta.sampleRate = sr;
          meta.dsdRate = dsdRateFromSampleRate(sr);
          meta.codec = meta.dsdRate ? `DSD${meta.dsdRate}` : 'DSD';
        } else if (subId === 'CHNL' && subData + 2 <= propBuf.byteLength) {
          meta.channels = pView.getUint16(subData, false);
        }
        pOff = subData + subSize + (subSize % 2);
      }
    } else if (id === 'ID3 ' && size > 10 && size < 16 * 1024 * 1024) {
      const id3Buf = await file.slice(dataStart, dataStart + size).arrayBuffer();
      Object.assign(meta, parseId3v2(id3Buf));
    }

    if (size === 0) break;
    offset = dataStart + size + (size % 2);
  }

  return meta;
}

/**
 * ISO BMFF / MP4 / M4A parser: locates moov atom (skipping mdat completely) and parses:
 * - mvhd (duration)
 * - stsd (ec-3 / dec3 -> Dolby Atmos E-AC-3 JOC, alac -> bitDepth + sampleRate, fLaC, mp4a)
 * - ilst (©nam, ©ART, aART, ©alb, ©lyr, covr cover art)
 */
async function parseMp4(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { fileSize: file.size };

  // Walk top-level boxes to find 'moov' without reading 'mdat'
  let offset = 0;
  let moovStart = -1;
  let moovSize = 0;

  while (offset + 8 <= file.size) {
    const hdrBuf = await file.slice(offset, offset + 16).arrayBuffer();
    if (hdrBuf.byteLength < 8) break;
    const hdrBytes = new Uint8Array(hdrBuf);
    const hdrView = new DataView(hdrBuf);

    let boxSize = hdrView.getUint32(0, false);
    const boxType = readAscii(hdrBytes, 4, 4);
    let headerLen = 8;

    if (boxSize === 1 && hdrBuf.byteLength >= 16) {
      boxSize = readUint64BE(hdrView, 8);
      headerLen = 16;
    } else if (boxSize === 0) {
      boxSize = file.size - offset;
    }

    if (boxSize < headerLen) break;

    if (boxType === 'moov') {
      moovStart = offset + headerLen;
      moovSize = boxSize - headerLen;
      break;
    }

    offset += boxSize;
  }

  if (moovStart < 0 || moovSize <= 0 || moovSize > 32 * 1024 * 1024) {
    return meta;
  }

  const moovBuf = await file.slice(moovStart, moovStart + moovSize).arrayBuffer();
  const bytes = new Uint8Array(moovBuf);
  const view = new DataView(moovBuf);
  const utf8 = new TextDecoder('utf-8');
  let albumArtist = '';

  const walkBoxes = (start: number, end: number) => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = view.getUint32(pos, false);
      const type = readAscii(bytes, pos + 4, 4);
      let hdr = 8;

      if (size === 1 && pos + 16 <= end) {
        size = readUint64BE(view, pos + 8);
        hdr = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < hdr || pos + size > end) break;

      const bodyStart = pos + hdr;
      const bodyEnd = pos + size;

      if (type === 'mvhd' && bodyStart + 20 <= bodyEnd) {
        const version = view.getUint8(bodyStart);
        if (version === 1 && bodyStart + 32 <= bodyEnd) {
          const timescale = view.getUint32(bodyStart + 20, false);
          const duration = readUint64BE(view, bodyStart + 24);
          if (timescale > 0 && duration > 0) meta.duration = duration / timescale;
        } else if (version === 0 && bodyStart + 20 <= bodyEnd) {
          const timescale = view.getUint32(bodyStart + 12, false);
          const duration = view.getUint32(bodyStart + 16, false);
          if (timescale > 0 && duration > 0) meta.duration = duration / timescale;
        }
      } else if (type === 'stsd' && bodyStart + 16 <= bodyEnd) {
        parseStsd(bodyStart + 8, bodyEnd);
      } else if (type === 'meta' && bodyStart + 4 <= bodyEnd) {
        // 'meta' is a FullBox (4-byte version+flags) before children
        walkBoxes(bodyStart + 4, bodyEnd);
      } else if (type === 'ilst') {
        parseIlst(bodyStart, bodyEnd);
      } else if (
        type === 'trak' ||
        type === 'mdia' ||
        type === 'minf' ||
        type === 'stbl' ||
        type === 'udta'
      ) {
        walkBoxes(bodyStart, bodyEnd);
      }

      pos = bodyEnd;
    }
  };

  const parseStsd = (start: number, end: number) => {
    let pos = start;
    while (pos + 8 <= end) {
      const size = view.getUint32(pos, false);
      const fourcc = readAscii(bytes, pos + 4, 4);
      if (size < 8 || pos + size > end) break;

      const entryEnd = pos + size;
      // AudioSampleEntry standard fields: channels at +24, sampleSize at +26, sampleRate (16.16 fixed) at +32
      if (pos + 36 <= entryEnd) {
        const channels = view.getUint16(pos + 24, false);
        const sampleSize = view.getUint16(pos + 26, false);
        const srFixed = view.getUint32(pos + 32, false) >>> 16;

        if (fourcc === 'ec-3' || fourcc === 'ac-3' || fourcc === 'mlpa') {
          meta.isAtmos = true;
          meta.codec = fourcc === 'mlpa' ? 'TrueHD Atmos' : 'E-AC-3 JOC';
          meta.sampleRate = srFixed || 48000;
          meta.channels = channels || 6;

          // Inspect child 'dec3' box for exact JOC complexity / Atmos object count
          let sub = pos + 36;
          while (sub + 8 <= entryEnd) {
            const subSize = view.getUint32(sub, false);
            const subType = readAscii(bytes, sub + 4, 4);
            if (subSize < 8 || sub + subSize > entryEnd) break;
            if (subType === 'dec3' && subSize >= 15) {
              // ETSI TS 102 366 Annex F: last 2 bytes of dec3 carry flag_ec3_extension_type_a + complexity_index_type_a
              const lastFlagByte = view.getUint8(sub + subSize - 2);
              const complexityIndex = view.getUint8(sub + subSize - 1);
              if ((lastFlagByte & 0x01) !== 0 && complexityIndex > 0 && complexityIndex <= 16) {
                meta.atmosObjects = complexityIndex;
              }
            }
            sub += subSize;
          }
        } else if (fourcc === 'alac') {
          meta.codec = 'ALAC';
          meta.channels = channels || 2;
          meta.bitDepth = sampleSize || 16;
          meta.sampleRate = srFixed || 44100;

          // Inspect nested 'alac' magic cookie box for exact 16/24-bit and >48kHz sample rate
          let sub = pos + 36;
          while (sub + 8 <= entryEnd) {
            const subSize = view.getUint32(sub, false);
            const subType = readAscii(bytes, sub + 4, 4);
            if (subSize < 8 || sub + subSize > entryEnd) break;
            if (subType === 'alac' && subSize >= 36) {
              // 8 box header + 4 version/flags + 24 ALACSpecificConfig
              const cfg = sub + 12;
              const bitDepth = view.getUint8(cfg + 5);
              const numChannels = view.getUint8(cfg + 9);
              const sr = view.getUint32(cfg + 20, false);
              if (bitDepth === 16 || bitDepth === 24 || bitDepth === 32) {
                meta.bitDepth = bitDepth;
              }
              if (numChannels > 0) meta.channels = numChannels;
              if (sr >= 8000 && sr <= 384000) meta.sampleRate = sr;
            }
            sub += subSize;
          }
        } else if (fourcc === 'fLaC') {
          meta.codec = 'FLAC';
          meta.channels = channels || 2;
          meta.bitDepth = sampleSize || 16;
          meta.sampleRate = srFixed || 44100;
        } else if (fourcc === 'mp4a') {
          if (!meta.codec) {
            meta.codec = 'AAC';
            meta.channels = channels || 2;
            meta.sampleRate = srFixed || 44100;
          }
        }
      }

      pos = entryEnd;
    }
  };

  const parseIlst = (start: number, end: number) => {
    let pos = start;
    while (pos + 8 <= end) {
      const size = view.getUint32(pos, false);
      const atomType = readAscii(bytes, pos + 4, 4);
      if (size < 8 || pos + size > end) break;

      // Locate nested 'data' atom inside ilst item
      let sub = pos + 8;
      const itemEnd = pos + size;
      while (sub + 16 <= itemEnd) {
        const subSize = view.getUint32(sub, false);
        const subType = readAscii(bytes, sub + 4, 4);
        if (subSize < 16 || sub + subSize > itemEnd) break;

        if (subType === 'data') {
          const dataType = view.getUint32(sub + 8, false);
          const payload = bytes.subarray(sub + 16, sub + subSize);

          if (atomType === '\xA9nam') {
            const val = utf8.decode(payload).trim();
            if (val) meta.title = val;
          } else if (atomType === '\xA9ART') {
            const val = utf8.decode(payload).trim();
            if (val) meta.artist = val;
          } else if (atomType === 'aART') {
            const val = utf8.decode(payload).trim();
            if (val) albumArtist = val;
          } else if (atomType === '\xA9alb') {
            const val = utf8.decode(payload).trim();
            if (val) meta.album = val;
          } else if (atomType === '\xA9lyr') {
            const val = utf8.decode(payload).trim();
            if (val) meta.lyrics = val;
          } else if (atomType === 'covr' && !meta.coverDataUrl) {
            const mime = dataType === 14 ? 'image/png' : 'image/jpeg';
            meta.coverDataUrl = bytesToImageBlobUrl(payload, mime);
          }
        }
        sub += subSize;
      }

      pos = itemEnd;
    }
  };

  walkBoxes(0, moovBuf.byteLength);

  if (!meta.artist && albumArtist) {
    meta.artist = albumArtist;
  }

  return meta;
}

/**
 * FLAC parser: reads STREAMINFO, VORBIS_COMMENT, and PICTURE metadata blocks
 * directly from the beginning of the file without touching audio frames.
 */
async function parseFlac(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { codec: 'FLAC', fileSize: file.size };
  const headBuf = await file.slice(0, 4).arrayBuffer();
  if (readAscii(new Uint8Array(headBuf), 0, 4) !== 'fLaC') return meta;

  let offset = 4;
  const utf8 = new TextDecoder('utf-8');
  let albumArtist = '';

  while (offset + 4 <= file.size) {
    const hdrBuf = await file.slice(offset, offset + 4).arrayBuffer();
    const hdr = new Uint8Array(hdrBuf);
    const isLast = (hdr[0] & 0x80) !== 0;
    const blockType = hdr[0] & 0x7f;
    const blockLen = (hdr[1] << 16) | (hdr[2] << 8) | hdr[3];
    const dataStart = offset + 4;

    if (dataStart + blockLen > file.size) break;

    if (blockType === 0 && blockLen >= 34) {
      // STREAMINFO
      const b = new Uint8Array(await file.slice(dataStart, dataStart + 34).arrayBuffer());
      const sampleRate = (b[10] << 12) | (b[11] << 4) | (b[12] >>> 4);
      const channels = ((b[12] >>> 1) & 0x07) + 1;
      const bitDepth = (((b[12] & 0x01) << 4) | (b[13] >>> 4)) + 1;
      const totalSamples =
        ((b[13] & 0x0f) * 0x100000000) +
        ((b[14] << 24) >>> 0) +
        (b[15] << 16) +
        (b[16] << 8) +
        b[17];

      meta.sampleRate = sampleRate;
      meta.channels = channels;
      meta.bitDepth = bitDepth;
      if (sampleRate > 0 && totalSamples > 0) {
        meta.duration = totalSamples / sampleRate;
      }
    } else if (blockType === 4 && blockLen < 2 * 1024 * 1024) {
      // VORBIS_COMMENT
      const buf = await file.slice(dataStart, dataStart + blockLen).arrayBuffer();
      const v = new DataView(buf);
      const b = new Uint8Array(buf);
      let pos = 0;
      if (pos + 4 <= buf.byteLength) {
        const vendorLen = v.getUint32(pos, true);
        pos += 4 + vendorLen;
        if (pos + 4 <= buf.byteLength) {
          const commentCount = v.getUint32(pos, true);
          pos += 4;
          for (let i = 0; i < commentCount && pos + 4 <= buf.byteLength; i += 1) {
            const len = v.getUint32(pos, true);
            pos += 4;
            if (pos + len > buf.byteLength) break;
            const entry = utf8.decode(b.subarray(pos, pos + len));
            pos += len;
            const eq = entry.indexOf('=');
            if (eq <= 0) continue;
            const key = entry.slice(0, eq).toUpperCase();
            const val = entry.slice(eq + 1).trim();
            if (!val) continue;
            if (key === 'TITLE') meta.title = val;
            else if (key === 'ARTIST') meta.artist = val;
            else if (key === 'ALBUMARTIST' || key === 'ALBUM ARTIST') albumArtist = val;
            else if (key === 'ALBUM') meta.album = val;
            else if (key === 'LYRICS' || key === 'UNSYNCEDLYRICS') meta.lyrics = val;
          }
        }
      }
    } else if (blockType === 6 && !meta.coverDataUrl && blockLen < 16 * 1024 * 1024) {
      // PICTURE
      const buf = await file.slice(dataStart, dataStart + blockLen).arrayBuffer();
      const v = new DataView(buf);
      const b = new Uint8Array(buf);
      if (buf.byteLength > 32) {
        let pos = 4; // skip picture type
        const mimeLen = v.getUint32(pos, false);
        pos += 4;
        const mime = readAscii(b, pos, mimeLen);
        pos += mimeLen;
        const descLen = v.getUint32(pos, false);
        pos += 4 + descLen + 16; // skip width, height, depth, indexed colors
        if (pos + 4 <= buf.byteLength) {
          const imgLen = v.getUint32(pos, false);
          pos += 4;
          if (pos + imgLen <= buf.byteLength) {
            meta.coverDataUrl = bytesToImageBlobUrl(b.subarray(pos, pos + imgLen), mime);
          }
        }
      }
    }

    offset = dataStart + blockLen;
    if (isLast) break;
  }

  if (!meta.artist && albumArtist) meta.artist = albumArtist;
  return meta;
}

/**
 * WAV parser: reads fmt chunk for exact bitDepth, sampleRate, channels.
 */
async function parseWav(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { codec: 'WAV', fileSize: file.size };
  const buf = await file.slice(0, Math.min(file.size, 65536)).arrayBuffer();
  if (buf.byteLength < 44) return meta;
  const b = new Uint8Array(buf);
  const v = new DataView(buf);
  if (readAscii(b, 0, 4) !== 'RIFF' || readAscii(b, 8, 4) !== 'WAVE') return meta;

  let pos = 12;
  let byteRate = 0;
  while (pos + 8 <= buf.byteLength) {
    const id = readAscii(b, pos, 4);
    const size = v.getUint32(pos + 4, true);
    if (id === 'fmt ' && pos + 24 <= buf.byteLength) {
      meta.channels = v.getUint16(pos + 10, true);
      meta.sampleRate = v.getUint32(pos + 12, true);
      byteRate = v.getUint32(pos + 16, true);
      meta.bitDepth = v.getUint16(pos + 22, true);
    } else if (id === 'data' && byteRate > 0 && size > 0) {
      meta.duration = size / byteRate;
    } else if ((id === 'id3 ' || id === 'ID3 ') && pos + 8 + size <= buf.byteLength) {
      Object.assign(meta, parseId3v2(buf.slice(pos + 8, pos + 8 + size)));
    }
    pos += 8 + size + (size % 2);
  }

  return meta;
}

/**
 * MP3 ID3v2 header parser: reads only the ID3v2 header at the start of the file.
 */
async function parseMp3(file: File): Promise<VoidAudioMetadata> {
  const meta: VoidAudioMetadata = { codec: 'MP3', fileSize: file.size };
  const head = await file.slice(0, 10).arrayBuffer();
  if (head.byteLength < 10) return meta;
  if (readAscii(new Uint8Array(head), 0, 3) !== 'ID3') return meta;

  const tagSize = readSyncsafe32(new DataView(head), 6);
  const readLen = Math.min(file.size, 10 + tagSize, 16 * 1024 * 1024);
  const tagBuf = await file.slice(0, readLen).arrayBuffer();
  Object.assign(meta, parseId3v2(tagBuf));
  return meta;
}

/**
 * Inspects real binary container headers & embedded tags from a browser File
 * using minimal File.slice() reads (never loads full audio data into RAM).
 */
export async function probeBrowserFileMetadata(file: File): Promise<VoidAudioMetadata> {
  const ext = getExtension(file.name);
  try {
    if (ext === 'dsf') return await parseDsf(file);
    if (ext === 'dff') return await parseDff(file);
    if (ext === 'm4a' || ext === 'mp4') return await parseMp4(file);
    if (ext === 'flac') return await parseFlac(file);
    if (ext === 'wav') return await parseWav(file);
    if (ext === 'mp3') return await parseMp3(file);
    if (ext === 'ec3' || ext === 'eac3') {
      return {
        isAtmos: true,
        codec: 'E-AC-3 JOC',
        sampleRate: 48000,
        fileSize: file.size,
      };
    }
    if (ext === 'thd' || ext === 'mlp') {
      return {
        isAtmos: true,
        codec: 'TrueHD Atmos',
        sampleRate: 48000,
        bitDepth: 24,
        fileSize: file.size,
      };
    }
  } catch {
    // Fall back safely to minimal container info
  }
  return { fileSize: file.size };
}
