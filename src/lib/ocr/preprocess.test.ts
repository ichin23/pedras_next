import { describe, expect, it, vi } from 'vitest';
import {
  adaptiveThreshold,
  preprocessBlobForTesseract,
  preprocessRgbaForTesseract,
  stretchContrast,
  toGrayscale,
  type PreprocessCanvasLike,
} from './preprocess';
import type { ImageBitmapLike } from './crop';

describe('toGrayscale', () => {
  it('computes Rec.601 luminance across RGB channels while preserving dimensions', () => {
    // 4 pixels: pure red, pure green, pure blue, neutral white
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 255,
      0, 0, 255, 255,
      255, 255, 255, 128,
    ]);

    const gray = toGrayscale(rgba, 2, 2);
    expect(gray).toBeInstanceOf(Uint8Array);
    expect(gray).toHaveLength(4);
    expect(gray[0]).toBe(Math.round(0.299 * 255));
    expect(gray[1]).toBe(Math.round(0.587 * 255));
    expect(gray[2]).toBe(Math.round(0.114 * 255));
    expect(gray[3]).toBe(255);
  });

  it('rejects mismatched RGBA buffer lengths and invalid dimensions', () => {
    expect(() => toGrayscale(new Uint8ClampedArray(12), 2, 2)).toThrow();
    expect(() => toGrayscale(new Uint8ClampedArray(4), 0, 1)).toThrow();
  });
});

describe('stretchContrast', () => {
  it('stretches compressed midrange intensities across 0..255 and clips outliers', () => {
    const values = new Uint8Array(100);
    values.fill(100);
    for (let i = 0; i < 40; i += 1) {
      values[i] = 80;
    }
    for (let i = 60; i < 100; i += 1) {
      values[i] = 160;
    }
    values[0] = 10; // extreme low outlier within 2%
    values[99] = 250; // extreme high outlier within 98%

    const stretched = stretchContrast(values, { lowPercentile: 0.02, highPercentile: 0.98 });
    expect(stretched[0]).toBe(0);
    expect(stretched[10]).toBe(0);
    expect(stretched[50]).toBeGreaterThan(50);
    expect(stretched[50]).toBeLessThan(80);
    expect(stretched[80]).toBe(255);
    expect(stretched[99]).toBe(255);
  });

  it('handles flat uniform buffers safely without NaN', () => {
    const flatMid = new Uint8Array(32).fill(128);
    const outMid = stretchContrast(flatMid);
    expect(Array.from(outMid)).toEqual(Array.from(flatMid));
    expect(outMid.every((v) => Number.isFinite(v))).toBe(true);

    const flatZero = new Uint8Array(16).fill(0);
    const outZero = stretchContrast(flatZero);
    expect(Array.from(outZero)).toEqual(Array.from(flatZero));
  });
});

describe('adaptiveThreshold and preprocessRgbaForTesseract', () => {
  it('separates dark ink digits on both shaded and sunlit glare halves where global thresholding fails', () => {
    const width = 160;
    const height = 48;
    const rgba = new Uint8ClampedArray(width * height * 4);

    // Two dark ink bars on the shaded left half, two washed-out ink bars on the glare right half
    const isInkPixel = (x: number, y: number): boolean => {
      if (y < 10 || y > 37) return false;
      return (
        (x >= 24 && x <= 27) ||
        (x >= 50 && x <= 53) ||
        (x >= 104 && x <= 107) ||
        (x >= 130 && x <= 133)
      );
    };

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        const isGlareHalf = x >= width / 2;
        const ink = isInkPixel(x, y);

        // Shaded background=78, shaded ink=20; Sunlit glare background=242, glare ink=158
        const v = isGlareHalf ? (ink ? 158 : 242) : ink ? 20 : 78;
        rgba[idx] = v;
        rgba[idx + 1] = v;
        rgba[idx + 2] = v;
        rgba[idx + 3] = 255;
      }
    }

    // Confirm naive global 128 threshold fails on this lighting gradient
    const rawGray = toGrayscale(rgba, width, height);
    const globalLeftBg = rawGray[5 * width + 10]; // 78 -> < 128 (false ink)
    const globalRightInk = rawGray[20 * width + 105]; // 158 -> >= 128 (lost ink)
    expect(globalLeftBg).toBeLessThan(128);
    expect(globalRightInk).toBeGreaterThan(128);

    const processed = preprocessRgbaForTesseract(rgba, width, height, {
      windowRadius: 12,
      bias: 0.15,
    });

    expect(processed.width).toBe(width);
    expect(processed.height).toBe(height);
    expect(processed.rgba).toBeInstanceOf(Uint8ClampedArray);
    expect(processed.rgba).toHaveLength(width * height * 4);

    // Every pixel must be monochrome (0 or 255) with opaque alpha 255
    for (let i = 0; i < width * height; i += 1) {
      const r = processed.rgba[i * 4];
      const g = processed.rgba[i * 4 + 1];
      const b = processed.rgba[i * 4 + 2];
      const a = processed.rgba[i * 4 + 3];
      expect(r === 0 || r === 255).toBe(true);
      expect(g).toBe(r);
      expect(b).toBe(r);
      expect(a).toBe(255);
    }

    // Both shaded ink bars and sunlit glare ink bars must be black (0)
    expect(processed.binary[20 * width + 25]).toBe(0);
    expect(processed.binary[20 * width + 51]).toBe(0);
    expect(processed.binary[20 * width + 105]).toBe(0);
    expect(processed.binary[20 * width + 131]).toBe(0);

    // Background stone on both shaded and sunlit halves must be white (255)
    expect(processed.binary[5 * width + 10]).toBe(255);
    expect(processed.binary[20 * width + 40]).toBe(255);
    expect(processed.binary[5 * width + 120]).toBe(255);
    expect(processed.binary[20 * width + 145]).toBe(255);
  });

  it('adaptiveThreshold supports configurable windowRadius and bias directly', () => {
    const width = 20;
    const height = 10;
    const gray = new Uint8Array(width * height).fill(200);
    for (let y = 3; y <= 6; y += 1) {
      for (let x = 8; x <= 10; x += 1) {
        gray[y * width + x] = 90;
      }
    }

    const binary = adaptiveThreshold(gray, width, height, { windowRadius: 4, bias: 0.2 });
    expect(binary[4 * width + 9]).toBe(0);
    expect(binary[0]).toBe(255);
  });
});

describe('preprocessBlobForTesseract', () => {
  it('decodes Blob, runs adaptive preprocessing, emits PNG Blob, and tears down bitmap + canvas in finally', async () => {
    const width = 24;
    const height = 8;
    const sourceData = new Uint8ClampedArray(width * height * 4).fill(230);
    for (let i = 0; i < sourceData.length; i += 4) {
      sourceData[i + 3] = 255;
    }
    // Dark ink pixel block
    for (let y = 2; y <= 5; y += 1) {
      for (let x = 10; x <= 12; x += 1) {
        const idx = (y * width + x) * 4;
        sourceData[idx] = 20;
        sourceData[idx + 1] = 20;
        sourceData[idx + 2] = 20;
      }
    }

    const bitmap: ImageBitmapLike & { close: ReturnType<typeof vi.fn<() => void>> } = {
      width,
      height,
      close: vi.fn<() => void>(),
    };
    let writtenRgba: Uint8ClampedArray | null = null;

    const canvas: PreprocessCanvasLike = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({
          data: sourceData,
          width,
          height,
        })),
        createImageData: vi.fn((w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        })),
        putImageData: vi.fn((imageData) => {
          writtenRgba = new Uint8ClampedArray(imageData.data);
        }),
      })),
      toBlob: vi.fn((callback, type) => {
        callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: type ?? 'image/png' }));
      }),
    };

    const result = await preprocessBlobForTesseract(new Blob(['crop-jpeg'], { type: 'image/jpeg' }), {
      createBitmap: async () => bitmap,
      createCanvas: () => canvas,
    });

    expect(result.mimeType).toBe('image/png');
    expect(result.width).toBe(width);
    expect(result.height).toBe(height);
    expect(result.bytes).toBe(4);
    expect(writtenRgba).not.toBeNull();
    expect(writtenRgba![(3 * width + 11) * 4]).toBe(0);
    expect(writtenRgba![0]).toBe(255);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(1);
    expect(canvas.height).toBe(1);
  });

  it('closes bitmap and resets canvas to 1x1 even if encoding fails', async () => {
    const bitmap: ImageBitmapLike & { close: ReturnType<typeof vi.fn<() => void>> } = {
      width: 16,
      height: 8,
      close: vi.fn<() => void>(),
    };

    const canvas: PreprocessCanvasLike = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({
        drawImage: vi.fn(),
        getImageData: vi.fn(() => ({
          data: new Uint8ClampedArray(16 * 8 * 4).fill(200),
          width: 16,
          height: 8,
        })),
        createImageData: vi.fn((w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4),
          width: w,
          height: h,
        })),
        putImageData: vi.fn(),
      })),
      toBlob: vi.fn((callback) => callback(null)),
    };

    await expect(
      preprocessBlobForTesseract(new Blob(['bad'], { type: 'image/jpeg' }), {
        createBitmap: async () => bitmap,
        createCanvas: () => canvas,
      }),
    ).rejects.toThrow();

    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(1);
    expect(canvas.height).toBe(1);
  });
});
