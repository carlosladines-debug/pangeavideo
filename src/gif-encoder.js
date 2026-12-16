/**
 * Pure-JS animated GIF89a encoder (LZW + 256-color web+gray palette + Netscape 2.0 loop).
 * Allows browser-side .gif export without needing a server or FFmpeg.
 */

function buildDefaultPalette() {
  // 216-color 6x6x6 RGB cube + 40 grayscale shades = 256 colors
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = r * 51;
        palette[idx++] = g * 51;
        palette[idx++] = b * 51;
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i / 39) * 255);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
}

const DEFAULT_PALETTE = buildDefaultPalette();

function quantizeRgbaToIndices(rgba, width, height) {
  const len = width * height;
  const indices = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const ri = Math.round((r * 5) / 255);
    const gi = Math.round((g * 5) / 255);
    const bi = Math.round((b * 5) / 255);
    indices[i] = ri * 36 + gi * 6 + bi;
  }
  return indices;
}

function lzwEncode(indices, minCodeSize = 8) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const out = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (code, size) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      out.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map();

  const resetDict = () => {
    dict = new Map();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  let prefix = indices[0];

  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 12) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        if (nextCode === 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
        nextCode++;
      } else {
        writeBits(clearCode, codeSize);
        resetDict();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) {
    out.push(bitBuf & 0xff);
  }
  return out;
}

/**
 * Encodes an array of RGBA Uint8ClampedArray frames into an animated GIF89a Uint8Array.
 */
export function encodeAnimatedGif({ width, height, frames, delayCs = 8 }) {
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  const bytes = [];
  const pushStr = (s) => {
    for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
  };
  const pushU16 = (v) => {
    bytes.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header + Logical Screen Descriptor (with Global Color Table of 256 colors)
  pushStr('GIF89a');
  pushU16(w);
  pushU16(h);
  bytes.push(0xf7, 0x00, 0x00); // GCT flag=1, color res=7, sort=0, size=7 (256 colors)

  // Global Color Table
  for (let i = 0; i < DEFAULT_PALETTE.length; i++) {
    bytes.push(DEFAULT_PALETTE[i]);
  }

  // Netscape 2.0 Application Extension (infinite loop)
  bytes.push(0x21, 0xff, 0x0b);
  pushStr('NETSCAPE2.0');
  bytes.push(0x03, 0x01);
  pushU16(0);
  bytes.push(0x00);

  const safeDelay = Math.max(2, Math.round(delayCs));

  for (const rgba of frames) {
    // Graphic Control Extension
    bytes.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(safeDelay);
    bytes.push(0x00, 0x00);

    // Image Descriptor
    bytes.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(w);
    pushU16(h);
    bytes.push(0x00);

    // Image Data (LZW sub-blocks)
    bytes.push(0x08); // LZW minimum code size = 8
    const indices = quantizeRgbaToIndices(rgba, w, h);
    const lzw = lzwEncode(indices, 8);
    for (let offset = 0; offset < lzw.length; offset += 255) {
      const chunkLen = Math.min(255, lzw.length - offset);
      bytes.push(chunkLen);
      for (let j = 0; j < chunkLen; j++) {
        bytes.push(lzw[offset + j]);
      }
    }
    bytes.push(0x00);
  }

  bytes.push(0x3b); // GIF Trailer
  return new Uint8Array(bytes);
}
