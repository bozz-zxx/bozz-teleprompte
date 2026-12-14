// Generates the monochrome app / tray icons as PNG files with no dependencies.
// Run with: node scripts/gen-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(path.join(root, 'assets'), { recursive: true });
mkdirSync(path.join(root, 'build'), { recursive: true });

// ----------------------------------------------------------------------------
// Minimal PNG encoder (RGBA, 8-bit)
// ----------------------------------------------------------------------------

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    for (let x = 0; x < stride; x += 1) {
      raw[y * (stride + 1) + 1 + x] = rgba[y * stride + x];
    }
  }

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ----------------------------------------------------------------------------
// Tiny SDF rasteriser with supersampling
// ----------------------------------------------------------------------------

class Raster {
  constructor(size) {
    this.size = size;
    /** Straight RGBA in [0, 255] / alpha [0, 1]. */
    this.pixels = new Float64Array(size * size * 4);
  }

  /** @param {(x:number,y:number)=>number} sdf negative inside */
  fill(sdf, [r, g, b, alpha = 1], samples = 4) {
    const { size, pixels } = this;
    const total = samples * samples;
    for (let py = 0; py < size; py += 1) {
      for (let px = 0; px < size; px += 1) {
        let hits = 0;
        for (let sy = 0; sy < samples; sy += 1) {
          for (let sx = 0; sx < samples; sx += 1) {
            const x = (px + (sx + 0.5) / samples) / size;
            const y = (py + (sy + 0.5) / samples) / size;
            if (sdf(x, y) <= 0) hits += 1;
          }
        }
        if (hits === 0) continue;
        const srcA = (hits / total) * alpha;
        const index = (py * size + px) * 4;
        const dstA = pixels[index + 3];
        const outA = srcA + dstA * (1 - srcA);
        if (outA <= 0) continue;
        pixels[index] = (r * srcA + pixels[index] * dstA * (1 - srcA)) / outA;
        pixels[index + 1] = (g * srcA + pixels[index + 1] * dstA * (1 - srcA)) / outA;
        pixels[index + 2] = (b * srcA + pixels[index + 2] * dstA * (1 - srcA)) / outA;
        pixels[index + 3] = outA;
      }
    }
  }

  toPng() {
    const { size, pixels } = this;
    const bytes = new Uint8Array(size * size * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      bytes[i] = Math.round(Math.max(0, Math.min(255, pixels[i])));
      bytes[i + 1] = Math.round(Math.max(0, Math.min(255, pixels[i + 1])));
      bytes[i + 2] = Math.round(Math.max(0, Math.min(255, pixels[i + 2])));
      bytes[i + 3] = Math.round(Math.max(0, Math.min(1, pixels[i + 3])) * 255);
    }
    return encodePng(size, size, bytes);
  }
}

function roundedRect(cx, cy, halfWidth, halfHeight, radius) {
  return (x, y) => {
    const qx = Math.abs(x - cx) - (halfWidth - radius);
    const qy = Math.abs(y - cy) - (halfHeight - radius);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  };
}

const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

function drawGlyphT(raster, { color, pad = 0, cyOffset = 0, scale = 1 }) {
  const bar = roundedRect(0.5, 0.28 + cyOffset, 0.3 * scale + pad, 0.075 * scale + pad, 0.03 * scale + pad * 0.6);
  const stem = roundedRect(0.5, 0.52 + cyOffset, 0.085 * scale + pad, 0.25 * scale + pad, 0.03 * scale + pad * 0.6);
  raster.fill(bar, color);
  raster.fill(stem, color);
}

// 32x32 Windows/Linux tray icon: white T with a black outline so it reads on
// both light and dark taskbars.
{
  const raster = new Raster(32);
  drawGlyphT(raster, { color: [...BLACK, 1], pad: 0.045 });
  drawGlyphT(raster, { color: [...WHITE, 1] });
  writeFileSync(path.join(root, 'assets', 'tray.png'), raster.toPng());
}

// 32x32 macOS template image: pure black glyph on transparent background.
{
  const raster = new Raster(32);
  drawGlyphT(raster, { color: [...BLACK, 1] });
  writeFileSync(path.join(root, 'assets', 'trayTemplate.png'), raster.toPng());
}

// 512x512 application icon: black rounded square with a white T and three
// fading grey prompt lines.
{
  const size = 512;
  const raster = new Raster(size);
  raster.fill(roundedRect(0.5, 0.5, 0.46, 0.46, 0.2), [...BLACK, 1]);
  const bar = roundedRect(0.5, 0.29, 0.25, 0.055, 0.025);
  const stem = roundedRect(0.5, 0.48, 0.065, 0.21, 0.028);
  raster.fill(bar, [...WHITE, 1]);
  raster.fill(stem, [...WHITE, 1]);
  const lines = [
    [0.77, 0.2, WHITE],
    [0.84, 0.13, [189, 189, 189]],
    [0.91, 0.065, [138, 138, 138]],
  ];
  for (const [cy, hw, color] of lines) {
    raster.fill(roundedRect(0.5, cy, hw, 0.022, 0.022), [...color, 1]);
  }
  writeFileSync(path.join(root, 'build', 'icon.png'), raster.toPng());
}

console.log('[gen-icons] wrote assets/tray.png, assets/trayTemplate.png, build/icon.png');
