export const ROI_ASPECT_RATIO = 6;
export const MAX_STRIP_WIDTH = 1200;
export const MAX_STRIP_HEIGHT = 200;
export const DEFAULT_JPEG_QUALITY = 0.85;
export const MAX_OCR_PAYLOAD_BYTES = 300 * 1024;

const DEFAULT_QUALITY_STEPS = [0.85, 0.72, 0.58, 0.45] as const;
const DEFAULT_SCALE_STEPS = [1, 0.8, 0.6] as const;

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageBitmapLike {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface CropCanvasContextLike {
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
  drawImage(
    image: CanvasImageSource | ImageBitmapLike,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface CropCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): CropCanvasContextLike | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export interface CropStripOptions {
  roi?: Partial<CropRect>;
  maxWidth?: number;
  maxHeight?: number;
  maxBytes?: number;
  qualitySteps?: number[];
  scaleSteps?: number[];
  createBitmap?: (blob: Blob) => Promise<ImageBitmapLike>;
  createCanvas?: () => CropCanvasLike;
}

export interface CroppedStripResult {
  blob: Blob;
  mimeType: 'image/jpeg';
  bytes: number;
  width: number;
  height: number;
  quality: number;
  scaleFactor: number;
  cropRect: CropRect;
  sourceWidth: number;
  sourceHeight: number;
}

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} deve ser maior que zero (recebido: ${String(value)}).`);
  }
}

/**
 * Clamps a crop rectangle strictly inside the source image boundaries.
 */
export function clampCropRect(rect: CropRect, imageWidth: number, imageHeight: number): CropRect {
  assertPositiveInteger(imageWidth, 'imageWidth');
  assertPositiveInteger(imageHeight, 'imageHeight');

  const safeImageWidth = Math.floor(imageWidth);
  const safeImageHeight = Math.floor(imageHeight);

  const rawX = Number.isFinite(rect.x) ? Math.round(rect.x) : 0;
  const rawY = Number.isFinite(rect.y) ? Math.round(rect.y) : 0;
  const x = Math.min(Math.max(0, rawX), safeImageWidth - 1);
  const y = Math.min(Math.max(0, rawY), safeImageHeight - 1);

  const rawW = Number.isFinite(rect.width) ? Math.round(rect.width) : 1;
  const rawH = Number.isFinite(rect.height) ? Math.round(rect.height) : 1;
  const width = Math.min(Math.max(1, rawW), safeImageWidth - x);
  const height = Math.min(Math.max(1, rawH), safeImageHeight - y);

  return { x, y, width, height };
}

/**
 * Computes a clamped 1:6 horizontal ROI strip crop rectangle, defaulting to a centered band.
 */
export function computeStripCropRect(
  imageWidth: number,
  imageHeight: number,
  roi?: Partial<CropRect>,
): CropRect {
  assertPositiveInteger(imageWidth, 'imageWidth');
  assertPositiveInteger(imageHeight, 'imageHeight');

  const safeImageWidth = Math.floor(imageWidth);
  const safeImageHeight = Math.floor(imageHeight);

  let width: number;
  let height: number;

  if (roi?.width !== undefined && roi?.height !== undefined) {
    width = roi.width;
    height = roi.height;
  } else if (roi?.width !== undefined) {
    width = roi.width;
    height = Math.max(1, Math.round(width / ROI_ASPECT_RATIO));
  } else if (roi?.height !== undefined) {
    height = roi.height;
    width = Math.max(1, Math.round(height * ROI_ASPECT_RATIO));
  } else {
    width = Math.max(1, Math.round(safeImageWidth * 0.8));
    height = Math.max(1, Math.round(width / ROI_ASPECT_RATIO));
    if (height > safeImageHeight) {
      height = safeImageHeight;
      width = Math.min(safeImageWidth, Math.max(1, Math.round(height * ROI_ASPECT_RATIO)));
    }
  }

  const boundedWidth = Math.min(Math.max(1, Math.round(width)), safeImageWidth);
  const boundedHeight = Math.min(Math.max(1, Math.round(height)), safeImageHeight);

  const x = roi?.x ?? Math.floor((safeImageWidth - boundedWidth) / 2);
  const y = roi?.y ?? Math.floor((safeImageHeight - boundedHeight) / 2);

  return clampCropRect(
    { x, y, width: boundedWidth, height: boundedHeight },
    safeImageWidth,
    safeImageHeight,
  );
}

/**
 * Scales a cropped strip cleanly inside maxWidth x maxHeight without upscaling small strips.
 */
export function computeTargetDimensions(
  cropWidth: number,
  cropHeight: number,
  maxWidth = MAX_STRIP_WIDTH,
  maxHeight = MAX_STRIP_HEIGHT,
  scaleFactor = 1,
): { width: number; height: number } {
  assertPositiveInteger(cropWidth, 'cropWidth');
  assertPositiveInteger(cropHeight, 'cropHeight');
  assertPositiveInteger(maxWidth, 'maxWidth');
  assertPositiveInteger(maxHeight, 'maxHeight');
  assertPositiveInteger(scaleFactor, 'scaleFactor');

  const baseScale = Math.min(1, maxWidth / cropWidth, maxHeight / cropHeight);
  const scale = baseScale * scaleFactor;

  return {
    width: Math.min(maxWidth, Math.max(1, Math.round(cropWidth * scale))),
    height: Math.min(maxHeight, Math.max(1, Math.round(cropHeight * scale))),
  };
}

async function defaultCreateBitmap(blob: Blob): Promise<ImageBitmapLike> {
  if (typeof globalThis.createImageBitmap !== 'function') {
    throw new Error('createImageBitmap indisponível neste navegador.');
  }
  return globalThis.createImageBitmap(blob, { imageOrientation: 'from-image' });
}

function defaultCreateCanvas(): CropCanvasLike {
  if (typeof document === 'undefined') {
    throw new Error('Elemento <canvas> indisponível fora do navegador.');
  }
  return document.createElement('canvas') as unknown as CropCanvasLike;
}

function encodeCanvasJpeg(canvas: CropCanvasLike, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Falha ao codificar o recorte da borda da pedra em JPEG.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Crops a stone-edge photo to an RGB 1:6 JPEG strip under 300 KB and always tears down
 * the ImageBitmap and <canvas> memory buffers inside finally.
 */
export async function cropStoneEdgeStrip(
  source: Blob,
  options?: CropStripOptions,
): Promise<CroppedStripResult> {
  if (!source || source.size === 0) {
    throw new Error('Nenhuma imagem válida foi fornecida para recorte.');
  }

  const maxWidth = options?.maxWidth ?? MAX_STRIP_WIDTH;
  const maxHeight = options?.maxHeight ?? MAX_STRIP_HEIGHT;
  const maxBytes = options?.maxBytes ?? MAX_OCR_PAYLOAD_BYTES;
  const qualitySteps =
    options?.qualitySteps && options.qualitySteps.length > 0
      ? options.qualitySteps
      : [...DEFAULT_QUALITY_STEPS];
  const scaleSteps =
    options?.scaleSteps && options.scaleSteps.length > 0
      ? options.scaleSteps
      : [...DEFAULT_SCALE_STEPS];

  const createBitmap = options?.createBitmap ?? defaultCreateBitmap;
  const createCanvas = options?.createCanvas ?? defaultCreateCanvas;

  let bitmap: ImageBitmapLike | null = null;
  let canvas: CropCanvasLike | null = null;

  try {
    bitmap = await createBitmap(source);
    assertPositiveInteger(bitmap.width, 'bitmap.width');
    assertPositiveInteger(bitmap.height, 'bitmap.height');

    const cropRect = computeStripCropRect(bitmap.width, bitmap.height, options?.roi);
    canvas = createCanvas();
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D de canvas indisponível para recorte.');
    }

    for (const scaleFactor of scaleSteps) {
      const target = computeTargetDimensions(
        cropRect.width,
        cropRect.height,
        maxWidth,
        maxHeight,
        scaleFactor,
      );

      canvas.width = target.width;
      canvas.height = target.height;
      // Preserve clean RGB pixels without alpha black-out when input is PNG/WebP.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, target.width, target.height);
      ctx.drawImage(
        bitmap,
        cropRect.x,
        cropRect.y,
        cropRect.width,
        cropRect.height,
        0,
        0,
        target.width,
        target.height,
      );

      for (const quality of qualitySteps) {
        const encoded = await encodeCanvasJpeg(canvas, quality);
        if (encoded.size < maxBytes) {
          return {
            blob: encoded,
            mimeType: 'image/jpeg',
            bytes: encoded.size,
            width: target.width,
            height: target.height,
            quality,
            scaleFactor,
            cropRect,
            sourceWidth: bitmap.width,
            sourceHeight: bitmap.height,
          };
        }
      }
    }

    const maxKb = Math.round(maxBytes / 1024);
    throw new Error(
      `Não foi possível comprimir o recorte da borda abaixo de ${maxKb} KB. Aproxime ou enquadre apenas a faixa do carimbo.`,
    );
  } finally {
    if (bitmap) {
      try {
        bitmap.close();
      } catch {
        // Ignore teardown close errors so canvas purge still executes.
      }
    }
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
  }
}
