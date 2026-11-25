import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { damm } from 'cdigit';

const WIDTH = 720;
const HEIGHT = 120;
const CODE_LENGTH = 10;
const MAX_PNG_BYTES = 300 * 1024;
const DETERMINISTIC_GENERATED_AT = '2026-11-25T00:00:00.000Z';

const SURFACES = ['rough', 'sawn'];
const CONDITIONS = ['dry', 'wet', 'dusty'];
const LIGHTINGS = ['shade', 'glare'];
const DEVICES = ['ios', 'android', 'whatsapp'];

function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(value) {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function formatCode(digits) {
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
}

// Segment distance helper in normalized glyph coordinates [0..1] x [0..1]
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - ax, py - ay);
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function distToPolyline(px, py, points) {
  let min = Infinity;
  for (let i = 0; i < points.length - 1; i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    const d = distToSegment(px, py, ax, ay, bx, by);
    if (d < min) min = d;
  }
  return min;
}

function distToRoundedRect(px, py, x0, y0, x1, y1, rx, ry) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hw = (x1 - x0) / 2 - rx;
  const hh = (y1 - y0) / 2 - ry;
  const qx = Math.abs(px - cx) - hw;
  const qy = Math.abs(py - cy) - hh;
  const outer = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inner = Math.min(Math.max(qx, qy), 0);
  const signed = outer + inner - Math.min(rx, ry);
  return Math.abs(signed);
}

// Open-aperture OCR-B-inspired SDF strokes in normalized [0..1] glyph box
function glyphStrokeDistance(ch, nx, ny) {
  switch (ch) {
    case '0':
      return distToRoundedRect(nx, ny, 0.16, 0.08, 0.84, 0.92, 0.28, 0.28);
    case '1':
      return Math.min(
        distToSegment(nx, ny, 0.56, 0.08, 0.56, 0.92),
        distToSegment(nx, ny, 0.56, 0.08, 0.24, 0.25),
        distToSegment(nx, ny, 0.22, 0.92, 0.84, 0.92),
      );
    case '2':
      return distToPolyline(nx, ny, [
        [0.18, 0.27],
        [0.26, 0.12],
        [0.52, 0.08],
        [0.78, 0.14],
        [0.84, 0.29],
        [0.74, 0.45],
        [0.18, 0.92],
        [0.86, 0.92],
      ]);
    case '3':
      return Math.min(
        distToPolyline(nx, ny, [
          [0.18, 0.16],
          [0.34, 0.08],
          [0.68, 0.08],
          [0.82, 0.20],
          [0.80, 0.37],
          [0.64, 0.47],
          [0.38, 0.47],
        ]),
        distToPolyline(nx, ny, [
          [0.64, 0.47],
          [0.82, 0.58],
          [0.85, 0.76],
          [0.72, 0.91],
          [0.34, 0.92],
          [0.16, 0.82],
        ]),
      );
    case '4':
      return Math.min(
        distToPolyline(nx, ny, [
          [0.70, 0.08],
          [0.14, 0.67],
          [0.88, 0.67],
        ]),
        distToSegment(nx, ny, 0.70, 0.08, 0.70, 0.92),
      );
    case '5':
      return distToPolyline(nx, ny, [
        [0.82, 0.08],
        [0.24, 0.08],
        [0.20, 0.44],
        [0.58, 0.42],
        [0.80, 0.52],
        [0.84, 0.72],
        [0.72, 0.89],
        [0.42, 0.92],
        [0.18, 0.83],
      ]);
    case '6':
      return Math.min(
        distToPolyline(nx, ny, [
          [0.75, 0.10],
          [0.46, 0.08],
          [0.24, 0.22],
          [0.16, 0.52],
          [0.18, 0.78],
          [0.36, 0.92],
          [0.68, 0.92],
          [0.84, 0.76],
          [0.80, 0.56],
          [0.62, 0.46],
          [0.32, 0.48],
          [0.18, 0.62],
        ]),
      );
    case '7':
      return distToPolyline(nx, ny, [
        [0.15, 0.08],
        [0.85, 0.08],
        [0.37, 0.92],
      ]);
    case '8':
      return Math.min(
        distToRoundedRect(nx, ny, 0.20, 0.08, 0.80, 0.47, 0.22, 0.18),
        distToRoundedRect(nx, ny, 0.16, 0.47, 0.84, 0.92, 0.24, 0.21),
      );
    case '9':
      return distToPolyline(nx, ny, [
        [0.25, 0.90],
        [0.56, 0.92],
        [0.78, 0.78],
        [0.84, 0.48],
        [0.82, 0.22],
        [0.64, 0.08],
        [0.32, 0.08],
        [0.16, 0.24],
        [0.20, 0.44],
        [0.38, 0.54],
        [0.68, 0.52],
        [0.82, 0.38],
      ]);
    case '-':
      return distToSegment(nx, ny, 0.20, 0.52, 0.80, 0.52);
    default:
      return 1;
  }
}

function buildTextMask(formatted, tiltDeg, bleedScale) {
  const mask = new Float32Array(WIDTH * HEIGHT);
  const glyphW = 35;
  const hyphenW = 20;
  const glyphH = 58;
  const gap = 10;

  const chars = [...formatted];
  const widths = chars.map((ch) => (ch === '-' ? hyphenW : glyphW));
  const totalW =
    widths.reduce((acc, w) => acc + w, 0) + Math.max(0, chars.length - 1) * gap;

  const startX = (WIDTH - totalW) / 2;
  const startY = (HEIGHT - glyphH) / 2;
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const rad = (tiltDeg * Math.PI) / 180;
  const cosA = Math.cos(-rad);
  const sinA = Math.sin(-rad);

  const charBoxes = [];
  let cursorX = startX;
  for (let i = 0; i < chars.length; i += 1) {
    const w = widths[i];
    charBoxes.push({ ch: chars[i], x0: cursorX, y0: startY, w, h: glyphH });
    cursorX += w + gap;
  }

  const strokeHalf = 0.095 * bleedScale;
  const edgeFeather = 0.042;

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const rx = dx * cosA - dy * sinA + cx;
      const ry = dx * sinA + dy * cosA + cy;

      let alpha = 0;
      for (const box of charBoxes) {
        if (
          rx >= box.x0 - 6 &&
          rx <= box.x0 + box.w + 6 &&
          ry >= box.y0 - 6 &&
          ry <= box.y0 + box.h + 6
        ) {
          const nx = (rx - box.x0) / box.w;
          const ny = (ry - box.y0) / box.h;
          const dist = glyphStrokeDistance(box.ch, nx, ny);
          if (dist < strokeHalf + edgeFeather) {
            const cov =
              dist <= strokeHalf - edgeFeather
                ? 1
                : Math.max(0, Math.min(1, (strokeHalf + edgeFeather - dist) / (2 * edgeFeather)));
            if (cov > alpha) alpha = cov;
          }
        }
      }
      mask[y * WIDTH + x] = alpha;
    }
  }

  return mask;
}

function applyMildBlur(rgb, passes) {
  if (passes <= 0) return rgb;
  let current = new Uint8Array(rgb);
  for (let p = 0; p < passes; p += 1) {
    const next = new Uint8Array(current.length);
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        const idx = (y * WIDTH + x) * 3;
        const left = (y * WIDTH + Math.max(0, x - 1)) * 3;
        const right = (y * WIDTH + Math.min(WIDTH - 1, x + 1)) * 3;
        const up = (Math.max(0, y - 1) * WIDTH + x) * 3;
        const down = (Math.min(HEIGHT - 1, y + 1) * WIDTH + x) * 3;

        for (let c = 0; c < 3; c += 1) {
          next[idx + c] = clampByte(
            (current[idx + c] * 4 +
              current[left + c] +
              current[right + c] +
              current[up + c] +
              current[down + c]) /
              8,
          );
        }
      }
    }
    current = next;
  }
  return current;
}

function renderSyntheticStoneRgb(item, rand) {
  const { formattedCode, surface, condition, lighting, device } = item;

  const tiltDeg =
    device === 'ios' ? -0.6 : device === 'android' ? 0.8 : -1.1;
  const bleedScale = surface === 'rough' ? 1.06 : 0.96;
  const mask = buildTextMask(formattedCode, tiltDeg, bleedScale);

  // São Thomé quartzite palette (warm beige/sandstone-white base)
  const baseR = condition === 'wet' ? 168 : condition === 'dusty' ? 214 : 204;
  const baseG = condition === 'wet' ? 160 : condition === 'dusty' ? 206 : 196;
  const baseB = condition === 'wet' ? 142 : condition === 'dusty' ? 186 : 176;

  const rgb = new Uint8Array(WIDTH * HEIGHT * 3);

  // Precompute horizontal mineral strata for rough/sawn texture
  const rowBias = new Float32Array(HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    rowBias[y] =
      surface === 'sawn'
        ? Math.sin(y * 0.65 + rand() * 0.4) * 7
        : Math.sin(y * 0.25) * 10 + (rand() - 0.5) * 14;
  }

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const i = y * WIDTH + x;
      const idx = i * 3;

      const grain =
        surface === 'rough'
          ? (rand() - 0.5) * 26 + Math.sin(x * 0.14 + y * 0.31) * 9
          : (rand() - 0.5) * 10 + Math.sin(x * 0.05) * 4;

      // Specular quartz sparkle dots on rough stone
      const sparkle = surface === 'rough' && rand() < 0.014 ? 32 : 0;

      // Diagonal lighting gradient (glare wash vs softer shade)
      const diag = (x / WIDTH) * 0.65 + (y / HEIGHT) * 0.35;
      const lightShift =
        lighting === 'glare'
          ? Math.max(0, Math.sin(diag * Math.PI)) * 36 - 8
          : -16 + diag * 12;

      let r = baseR + rowBias[y] + grain + sparkle + lightShift;
      let g = baseG + rowBias[y] + grain + sparkle + lightShift;
      let b = baseB + rowBias[y] + grain + sparkle + lightShift;

      // Dust specks across stone & light attenuation over stamp
      const dustySpeck = condition === 'dusty' && rand() < 0.06 ? 26 : 0;
      const wetGloss =
        condition === 'wet' && Math.abs((x / WIDTH) - 0.52) < 0.14 ? 16 : 0;

      r += dustySpeck + wetGloss;
      g += dustySpeck + wetGloss;
      b += dustySpeck + wetGloss;

      const inkAlpha = mask[i];
      if (inkAlpha > 0) {
        const inkBreakup =
          surface === 'rough' ? (rand() - 0.5) * 18 : (rand() - 0.5) * 8;
        const inkBase = condition === 'dusty' ? 44 : condition === 'wet' ? 22 : 26;
        const inkLevel = Math.max(10, inkBase + inkBreakup + (lighting === 'glare' ? 12 : 0));
        // Blend dark solvent pigment ink into stone pixels
        const effectiveAlpha =
          condition === 'dusty' && rand() < 0.04 ? inkAlpha * 0.65 : inkAlpha * 0.94;
        r = r * (1 - effectiveAlpha) + inkLevel * effectiveAlpha;
        g = g * (1 - effectiveAlpha) + (inkLevel + 2) * effectiveAlpha;
        b = b * (1 - effectiveAlpha) + (inkLevel + 6) * effectiveAlpha;
      }

      rgb[idx] = clampByte(r);
      rgb[idx + 1] = clampByte(g);
      rgb[idx + 2] = clampByte(b);
    }
  }

  return device === 'whatsapp' ? applyMildBlur(rgb, 1) : rgb;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}

function encodeRgbPng(rgb, width, height) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOut = y * (stride + 1);
    scanlines[rowOut] = 0; // filter: None
    const rowIn = y * stride;
    Buffer.from(rgb.buffer, rgb.byteOffset + rowIn, stride).copy(scanlines, rowOut + 1);
  }

  const compressed = zlib.deflateSync(scanlines, { level: 6 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function generateDeterministicDammCode(rand, seenCodes) {
  const payloadLength = CODE_LENGTH - 1;
  while (true) {
    let payload = '';
    for (let i = 0; i < payloadLength; i += 1) {
      payload += String(Math.floor(rand() * 10));
    }
    const full = damm.generate(payload);
    if (full.length === CODE_LENGTH && damm.validate(full) && !seenCodes.has(full)) {
      seenCodes.add(full);
      return full;
    }
  }
}

function main() {
  const rand = mulberry32(0x53414f54);
  const seenCodes = new Set();

  const datasetDir = path.join(process.cwd(), 'spikes', 'ocr', 'dataset');
  const imagesDir = path.join(datasetDir, 'images');
  fs.mkdirSync(imagesDir, { recursive: true });

  const items = [];
  let index = 1;

  for (const surface of SURFACES) {
    for (const condition of CONDITIONS) {
      for (const lighting of LIGHTINGS) {
        for (const device of DEVICES) {
          const groundTruthCode = generateDeterministicDammCode(rand, seenCodes);
          const formattedCode = formatCode(groundTruthCode);
          const id = `stone-${String(index).padStart(2, '0')}`;
          const filename = `${id}.png`;
          const relativeImagePath = path.posix.join(
            'spikes',
            'ocr',
            'dataset',
            'images',
            filename,
          );

          const item = {
            id,
            filename,
            imagePath: relativeImagePath,
            groundTruthCode,
            formattedCode,
            surface,
            condition,
            lighting,
            device,
          };

          const rgb = renderSyntheticStoneRgb(item, rand);
          const pngBuffer = encodeRgbPng(rgb, WIDTH, HEIGHT);
          if (pngBuffer.byteLength >= MAX_PNG_BYTES) {
            throw new Error(
              `Imagem sintética ${filename} excedeu 300 KB (${pngBuffer.byteLength} bytes).`,
            );
          }

          fs.writeFileSync(path.join(process.cwd(), relativeImagePath), pngBuffer);
          items.push(item);
          index += 1;
        }
      }
    }
  }

  const manifest = {
    generatedAt: DETERMINISTIC_GENERATED_AT,
    codeLength: CODE_LENGTH,
    syntheticDisclaimer: true,
    items,
  };

  const manifestPath = path.join(datasetDir, 'manifest.json');
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  console.log(
    `Geradas ${items.length} imagens sintéticas (720x120 px, < 300 KB) e manifesto em ${path.relative(process.cwd(), manifestPath)}.`,
  );
}

main();
