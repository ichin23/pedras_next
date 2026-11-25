import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_JPEG_QUALITY,
  MAX_OCR_PAYLOAD_BYTES,
  MAX_STRIP_HEIGHT,
  MAX_STRIP_WIDTH,
  ROI_ASPECT_RATIO,
  clampCropRect,
  computeStripCropRect,
  computeTargetDimensions,
  cropStoneEdgeStrip,
  type CropCanvasLike,
  type ImageBitmapLike,
} from './crop';

function createMockBitmap(width: number, height: number): ImageBitmapLike & { close: ReturnType<typeof vi.fn<() => void>> } {
  return {
    width,
    height,
    close: vi.fn<() => void>(),
  };
}

function createMockCanvasHarness(
  sizeResolver: (args: { width: number; height: number; quality: number }) => number | Error | null,
) {
  const drawCalls: Array<{
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    dx: number;
    dy: number;
    dw: number;
    dh: number;
  }> = [];
  const encodeAttempts: Array<{ width: number; height: number; quality: number; type?: string }> = [];

  const canvas: CropCanvasLike = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({
      fillStyle: '#ffffff',
      fillRect: vi.fn(),
      drawImage: vi.fn((_img, sx, sy, sw, sh, dx, dy, dw, dh) => {
        drawCalls.push({ sx, sy, sw, sh, dx, dy, dw, dh });
      }),
    })),
    toBlob: vi.fn((callback, type, quality = DEFAULT_JPEG_QUALITY) => {
      encodeAttempts.push({
        width: canvas.width,
        height: canvas.height,
        quality,
        type,
      });

      const outcome = sizeResolver({
        width: canvas.width,
        height: canvas.height,
        quality,
      });

      if (outcome instanceof Error) {
        throw outcome;
      }

      if (outcome === null) {
        callback(null);
        return;
      }

      callback(new Blob([new Uint8Array(outcome)], { type: type ?? 'image/jpeg' }));
    }),
  };

  return { canvas, drawCalls, encodeAttempts };
}

describe('crop constants and geometry helpers', () => {
  it('exports the locked 1:6 strip dimensions and < 300 KB JPEG defaults', () => {
    expect(ROI_ASPECT_RATIO).toBe(6);
    expect(MAX_STRIP_WIDTH).toBe(1200);
    expect(MAX_STRIP_HEIGHT).toBe(200);
    expect(DEFAULT_JPEG_QUALITY).toBe(0.85);
    expect(MAX_OCR_PAYLOAD_BYTES).toBe(300 * 1024);
  });

  it('clampCropRect clamps coordinates and dimensions safely within image bounds', () => {
    expect(clampCropRect({ x: -20, y: -10, width: 300, height: 80 }, 1000, 500)).toEqual({
      x: 0,
      y: 0,
      width: 300,
      height: 80,
    });

    expect(clampCropRect({ x: 920, y: 460, width: 200, height: 100 }, 1000, 500)).toEqual({
      x: 920,
      y: 460,
      width: 80,
      height: 40,
    });

    expect(clampCropRect({ x: 1500, y: 800, width: 0, height: 0 }, 1000, 500)).toEqual({
      x: 999,
      y: 499,
      width: 1,
      height: 1,
    });

    expect(() => clampCropRect({ x: 0, y: 0, width: 10, height: 10 }, 0, 500)).toThrow();
  });

  it('computeStripCropRect defaults to a centered 6:1 horizontal strip and handles wide/short inputs', () => {
    const standard = computeStripCropRect(1920, 1080);
    expect(standard.width / standard.height).toBeCloseTo(6, 1);
    expect(standard.x).toBe(Math.floor((1920 - standard.width) / 2));
    expect(standard.y).toBe(Math.floor((1080 - standard.height) / 2));
    expect(standard.x + standard.width).toBeLessThanOrEqual(1920);
    expect(standard.y + standard.height).toBeLessThanOrEqual(1080);

    const shortWide = computeStripCropRect(1200, 80);
    expect(shortWide.height).toBeLessThanOrEqual(80);
    expect(shortWide.width).toBeLessThanOrEqual(1200);
    expect(shortWide.width / shortWide.height).toBeCloseTo(6, 1);

    const custom = computeStripCropRect(1200, 900, { x: 100, y: 200, width: 1500, height: 250 });
    expect(custom).toEqual({
      x: 100,
      y: 200,
      width: 1100,
      height: 250,
    });
  });

  it('computeTargetDimensions scales large strips inside 1200x200 without upscaling small strips', () => {
    expect(computeTargetDimensions(2400, 400)).toEqual({ width: 1200, height: 200 });
    expect(computeTargetDimensions(2400, 400, 1200, 200, 0.8)).toEqual({ width: 960, height: 160 });
    expect(computeTargetDimensions(2400, 400, 1200, 200, 0.6)).toEqual({ width: 720, height: 120 });
    expect(computeTargetDimensions(600, 100)).toEqual({ width: 600, height: 100 });
    expect(computeTargetDimensions(1800, 150)).toEqual({ width: 1200, height: 100 });
  });
});

describe('cropStoneEdgeStrip', () => {
  it('outputs an RGB JPEG starting at quality 0.85 within 1200x200 and cleans up bitmap and canvas', async () => {
    const bitmap = createMockBitmap(2400, 1200);
    const { canvas, drawCalls, encodeAttempts } = createMockCanvasHarness(() => 140_000);

    const result = await cropStoneEdgeStrip(new Blob(['fake-photo'], { type: 'image/jpeg' }), {
      roi: { x: 200, y: 400, width: 1800, height: 300 },
      createBitmap: async () => bitmap,
      createCanvas: () => canvas,
    });

    expect(result.mimeType).toBe('image/jpeg');
    expect(result.width).toBe(1200);
    expect(result.height).toBe(200);
    expect(result.quality).toBe(0.85);
    expect(result.scaleFactor).toBe(1);
    expect(result.bytes).toBe(140_000);
    expect(result.bytes).toBeLessThan(MAX_OCR_PAYLOAD_BYTES);

    expect(encodeAttempts).toEqual([
      { width: 1200, height: 200, quality: 0.85, type: 'image/jpeg' },
    ]);
    expect(drawCalls).toHaveLength(1);
    expect(drawCalls[0]).toMatchObject({
      sx: 200,
      sy: 400,
      sw: 1800,
      sh: 300,
      dx: 0,
      dy: 0,
      dw: 1200,
      dh: 200,
    });

    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(1);
    expect(canvas.height).toBe(1);
  });

  it('steps through quality [0.85, 0.72, 0.58, 0.45] and scale [0.8, 0.6] until < 300 KB', async () => {
    const bitmap = createMockBitmap(2400, 1200);
    const { canvas, encodeAttempts } = createMockCanvasHarness(({ width, quality }) => {
      if (width === 1200) {
        return 340_000;
      }
      if (width === 960 && quality > 0.72) {
        return 315_000;
      }
      if (width === 960 && quality === 0.72) {
        return 220_000;
      }
      return 180_000;
    });

    const result = await cropStoneEdgeStrip(new Blob(['dense-stone'], { type: 'image/jpeg' }), {
      roi: { x: 0, y: 400, width: 2400, height: 400 },
      createBitmap: async () => bitmap,
      createCanvas: () => canvas,
    });

    expect(result.width).toBe(960);
    expect(result.height).toBe(160);
    expect(result.scaleFactor).toBe(0.8);
    expect(result.quality).toBe(0.72);
    expect(result.bytes).toBe(220_000);

    expect(encodeAttempts.map((a) => [a.width, a.quality])).toEqual([
      [1200, 0.85],
      [1200, 0.72],
      [1200, 0.58],
      [1200, 0.45],
      [960, 0.85],
      [960, 0.72],
    ]);

    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(canvas.width).toBe(1);
    expect(canvas.height).toBe(1);
  });

  it('throws a pt-BR error and still closes bitmap + resets canvas to 1x1 when compression stays >= 300 KB or toBlob throws', async () => {
    const bitmap1 = createMockBitmap(2400, 1200);
    const oversizeHarness = createMockCanvasHarness(() => MAX_OCR_PAYLOAD_BYTES + 100);

    await expect(
      cropStoneEdgeStrip(new Blob(['huge'], { type: 'image/jpeg' }), {
        roi: { x: 0, y: 400, width: 2400, height: 400 },
        createBitmap: async () => bitmap1,
        createCanvas: () => oversizeHarness.canvas,
      }),
    ).rejects.toThrow(/300\s*KB/i);

    expect(oversizeHarness.encodeAttempts.map((a) => [a.width, a.quality])).toEqual([
      [1200, 0.85],
      [1200, 0.72],
      [1200, 0.58],
      [1200, 0.45],
      [960, 0.85],
      [960, 0.72],
      [960, 0.58],
      [960, 0.45],
      [720, 0.85],
      [720, 0.72],
      [720, 0.58],
      [720, 0.45],
    ]);
    expect(bitmap1.close).toHaveBeenCalledTimes(1);
    expect(oversizeHarness.canvas.width).toBe(1);
    expect(oversizeHarness.canvas.height).toBe(1);

    const bitmap2 = createMockBitmap(1200, 600);
    const throwingHarness = createMockCanvasHarness(() => new Error('WebKit canvas memory exceeded'));

    await expect(
      cropStoneEdgeStrip(new Blob(['crash'], { type: 'image/jpeg' }), {
        createBitmap: async () => bitmap2,
        createCanvas: () => throwingHarness.canvas,
      }),
    ).rejects.toThrow('WebKit canvas memory exceeded');

    expect(bitmap2.close).toHaveBeenCalledTimes(1);
    expect(throwingHarness.canvas.width).toBe(1);
    expect(throwingHarness.canvas.height).toBe(1);
  });
});
