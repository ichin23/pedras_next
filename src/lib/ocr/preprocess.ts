import type { ImageBitmapLike } from './crop';

const DEFAULT_LOW_PERCENTILE = 0.02;
const DEFAULT_HIGH_PERCENTILE = 0.98;
const DEFAULT_ADAPTIVE_BIAS = 0.15;

export interface PreprocessOptions {
  lowPercentile?: number;
  highPercentile?: number;
  windowRadius?: number;
  bias?: number;
  skipThreshold?: boolean;
}

export interface PreprocessedGrayscaleResult {
  width: number;
  height: number;
  grayscale: Uint8Array;
  stretched: Uint8Array;
  binary: Uint8Array;
  rgba: Uint8ClampedArray;
}

export interface PreprocessImageDataLike {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

export interface PreprocessCanvasContextLike {
  drawImage(
    image: CanvasImageSource | ImageBitmapLike,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): PreprocessImageDataLike;
  createImageData?(sw: number, sh: number): PreprocessImageDataLike;
  putImageData(imagedata: PreprocessImageDataLike, dx: number, dy: number): void;
}

export interface PreprocessCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): PreprocessCanvasContextLike | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export interface BrowserPreprocessOptions extends PreprocessOptions {
  createBitmap?: (blob: Blob) => Promise<ImageBitmapLike>;
  createCanvas?: () => PreprocessCanvasLike;
}

export interface PreprocessedBlobResult {
  blob: Blob;
  mimeType: 'image/png';
  bytes: number;
  width: number;
  height: number;
}

function assertDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    throw new RangeError(
      `Dimensões de imagem inválidas para pré-processamento: ${String(width)}x${String(height)}.`,
    );
  }
}

/**
 * Converts an RGBA pixel buffer into 8-bit Rec.601 luminance grayscale (0..255).
 */
export function toGrayscale(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  assertDimensions(width, height);
  const pixelCount = width * height;
  if (rgba.length < pixelCount * 4) {
    throw new RangeError(
      `Buffer RGBA insuficiente: esperado ${pixelCount * 4} bytes, recebido ${rgba.length}.`,
    );
  }

  const gray = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * 4;
    const luminance = Math.round(
      0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2],
    );
    gray[i] = luminance < 0 ? 0 : luminance > 255 ? 255 : luminance;
  }

  return gray;
}

/**
 * Stretches grayscale contrast using percentile clipping while guarding flat uniform buffers.
 */
export function stretchContrast(
  gray: Uint8Array,
  options?: Pick<PreprocessOptions, 'lowPercentile' | 'highPercentile'>,
): Uint8Array {
  const length = gray.length;
  if (length === 0) {
    return new Uint8Array(0);
  }

  const rawLow = options?.lowPercentile ?? DEFAULT_LOW_PERCENTILE;
  const rawHigh = options?.highPercentile ?? DEFAULT_HIGH_PERCENTILE;
  const lowPercentile = Number.isFinite(rawLow) ? Math.min(Math.max(rawLow, 0), 0.49) : 0.02;
  const highPercentile = Number.isFinite(rawHigh) ? Math.min(Math.max(rawHigh, 0.51), 1) : 0.98;

  const histogram = new Int32Array(256);
  for (let i = 0; i < length; i += 1) {
    histogram[gray[i]] += 1;
  }

  const lowRank = Math.floor((length - 1) * lowPercentile);
  const highRank = Math.ceil((length - 1) * highPercentile);

  let cumulative = 0;
  let lowValue = 0;
  let foundLow = false;
  let highValue = 255;

  for (let value = 0; value < 256; value += 1) {
    cumulative += histogram[value];
    if (!foundLow && cumulative > lowRank) {
      lowValue = value;
      foundLow = true;
    }
    if (cumulative > highRank) {
      highValue = value;
      break;
    }
  }

  if (highValue <= lowValue) {
    return new Uint8Array(gray);
  }

  const span = highValue - lowValue;
  const stretched = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    const value = gray[i];
    if (value <= lowValue) {
      stretched[i] = 0;
    } else if (value >= highValue) {
      stretched[i] = 255;
    } else {
      stretched[i] = Math.round(((value - lowValue) * 255) / span);
    }
  }

  return stretched;
}

/**
 * Runs Bradley integral-image local adaptive thresholding to preserve ink digits across
 * shadowed and sunlit glare stone gradients.
 */
export function adaptiveThreshold(
  gray: Uint8Array,
  width: number,
  height: number,
  options?: Pick<PreprocessOptions, 'windowRadius' | 'bias'>,
): Uint8Array {
  assertDimensions(width, height);
  const pixelCount = width * height;
  if (gray.length < pixelCount) {
    throw new RangeError(
      `Buffer em tons de cinza insuficiente: esperado ${pixelCount} bytes, recebido ${gray.length}.`,
    );
  }

  const defaultRadius = Math.max(4, Math.min(20, Math.round(Math.min(width, height) * 0.15)));
  const radius =
    options?.windowRadius !== undefined && Number.isFinite(options.windowRadius)
      ? Math.max(1, Math.floor(options.windowRadius))
      : defaultRadius;

  const rawBias = options?.bias ?? DEFAULT_ADAPTIVE_BIAS;
  const bias = Number.isFinite(rawBias) ? Math.max(0, rawBias) : DEFAULT_ADAPTIVE_BIAS;

  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));

  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    const rowOffset = y * width;
    const currentIntRow = (y + 1) * stride;
    const prevIntRow = y * stride;
    for (let x = 0; x < width; x += 1) {
      rowSum += gray[rowOffset + x];
      integral[currentIntRow + x + 1] = integral[prevIntRow + x + 1] + rowSum;
    }
  }

  const binary = new Uint8Array(pixelCount);
  const useAdditiveBias = bias >= 1;

  for (let y = 0; y < height; y += 1) {
    const y1 = Math.max(0, y - radius);
    const y2 = Math.min(height - 1, y + radius);
    const y1Stride = y1 * stride;
    const y2Stride = (y2 + 1) * stride;
    const rowOffset = y * width;

    for (let x = 0; x < width; x += 1) {
      const x1 = Math.max(0, x - radius);
      const x2 = Math.min(width - 1, x + radius);
      const count = (x2 - x1 + 1) * (y2 - y1 + 1);

      const sum =
        integral[y2Stride + x2 + 1] -
        integral[y1Stride + x2 + 1] -
        integral[y2Stride + x1] +
        integral[y1Stride + x1];

      const localMean = sum / count;
      const threshold = useAdditiveBias ? localMean - bias : localMean * (1 - bias);

      binary[rowOffset + x] = gray[rowOffset + x] < threshold ? 0 : 255;
    }
  }

  return binary;
}

/**
 * Deterministic Tesseract-only preprocessing pipeline:
 * RGBA -> Rec.601 grayscale -> percentile contrast stretch -> Bradley adaptive threshold.
 */
export function preprocessRgbaForTesseract(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: PreprocessOptions,
): PreprocessedGrayscaleResult {
  const grayscale = toGrayscale(rgba, width, height);
  const stretched = stretchContrast(grayscale, options);
  const binary = options?.skipThreshold
    ? new Uint8Array(stretched)
    : adaptiveThreshold(stretched, width, height, options);

  const pixelCount = width * height;
  const outRgba = new Uint8ClampedArray(pixelCount * 4);
  for (let i = 0; i < pixelCount; i += 1) {
    const value = binary[i];
    const offset = i * 4;
    outRgba[offset] = value;
    outRgba[offset + 1] = value;
    outRgba[offset + 2] = value;
    outRgba[offset + 3] = 255;
  }

  return {
    width,
    height,
    grayscale,
    stretched,
    binary,
    rgba: outRgba,
  };
}

async function defaultCreateBitmap(blob: Blob): Promise<ImageBitmapLike> {
  if (typeof globalThis.createImageBitmap !== 'function') {
    throw new Error('createImageBitmap indisponível neste navegador.');
  }
  return globalThis.createImageBitmap(blob, { imageOrientation: 'from-image' });
}

function defaultCreateCanvas(): PreprocessCanvasLike {
  if (typeof document === 'undefined') {
    throw new Error('Elemento <canvas> indisponível fora do navegador.');
  }
  return document.createElement('canvas') as unknown as PreprocessCanvasLike;
}

function encodeCanvasPng(canvas: PreprocessCanvasLike): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Falha ao gerar PNG pré-processado para o Tesseract.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

/**
 * Browser helper that decodes a cropped stone-edge Blob, applies adaptive preprocessing for
 * Tesseract, emits a PNG Blob, and purges ImageBitmap + <canvas> buffers inside finally.
 */
export async function preprocessBlobForTesseract(
  source: Blob,
  options?: BrowserPreprocessOptions,
): Promise<PreprocessedBlobResult> {
  if (!source || source.size === 0) {
    throw new Error('Imagem inválida para pré-processamento.');
  }

  const createBitmap = options?.createBitmap ?? defaultCreateBitmap;
  const createCanvas = options?.createCanvas ?? defaultCreateCanvas;

  let bitmap: ImageBitmapLike | null = null;
  let canvas: PreprocessCanvasLike | null = null;

  try {
    bitmap = await createBitmap(source);
    assertDimensions(bitmap.width, bitmap.height);

    canvas = createCanvas();
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D de canvas indisponível para pré-processamento.');
    }

    ctx.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height);
    const inputData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const processed = preprocessRgbaForTesseract(
      inputData.data,
      bitmap.width,
      bitmap.height,
      options,
    );

    const outImageData = ctx.createImageData
      ? ctx.createImageData(bitmap.width, bitmap.height)
      : (new ImageData(bitmap.width, bitmap.height) as unknown as PreprocessImageDataLike);
    outImageData.data.set(processed.rgba);
    ctx.putImageData(outImageData, 0, 0);

    const blob = await encodeCanvasPng(canvas);
    return {
      blob,
      mimeType: 'image/png',
      bytes: blob.size,
      width: bitmap.width,
      height: bitmap.height,
    };
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore close errors so canvas teardown always runs.
      }
    }
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
  }
}
