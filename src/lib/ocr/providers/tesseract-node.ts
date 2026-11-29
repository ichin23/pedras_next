import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { createWorker, OEM, PSM } from 'tesseract.js';
import {
  preprocessRgbaForTesseract,
  type PreprocessOptions,
} from '@/lib/ocr/preprocess';
import {
  buildProviderResult,
  type OcrProvider,
  type OcrProviderInput,
  type OcrProviderResult,
} from '@/lib/ocr/types';

export interface TesseractNodeOptions {
  lang?: string;
  langPath?: string;
  preprocess?: boolean;
  preprocessOptions?: PreprocessOptions;
  createWorkerFn?: typeof createWorker;
}

function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new Error(
      'O adaptador Tesseract Node só pode ser executado no servidor/CLI (browser bloqueado por segurança).',
    );
  }
}

function resolveLocalTessdataDir(lang = 'eng'): string | undefined {
  const filename = `${lang}.traineddata.gz`;
  const publicDir = path.join(process.cwd(), 'public', 'tessdata');
  if (fs.existsSync(path.join(publicDir, filename))) {
    return publicDir;
  }

  const pkgDir = path.join(
    process.cwd(),
    'node_modules',
    '@tesseract.js-data',
    lang,
    '4.0.0',
  );
  if (fs.existsSync(path.join(pkgDir, filename))) {
    return pkgDir;
  }

  return undefined;
}

/**
 * Node benchmark Tesseract.js adapter using sharp raw RGBA pixel extraction + adaptive
 * preprocessing before recognition and guaranteeing worker.terminate() in finally.
 */
export async function recognizeWithTesseractNode(
  input: OcrProviderInput,
  options?: TesseractNodeOptions,
): Promise<OcrProviderResult> {
  assertServerRuntime();

  const startedAt = performance.now();
  const shouldPreprocess = options?.preprocess !== false;
  const lang = options?.lang ?? 'eng';
  const langPath = options?.langPath ?? resolveLocalTessdataDir(lang);
  const workerFactory = options?.createWorkerFn ?? createWorker;

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

  try {
    const inputBuffer = Buffer.isBuffer(input.buffer)
      ? input.buffer
      : Buffer.from(input.buffer);

    let ocrBuffer = inputBuffer;
    if (shouldPreprocess) {
      const { data: rawRgba, info } = await sharp(inputBuffer)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const rgbaView = new Uint8ClampedArray(
        rawRgba.buffer,
        rawRgba.byteOffset,
        rawRgba.byteLength,
      );
      const preprocessed = preprocessRgbaForTesseract(
        rgbaView,
        info.width,
        info.height,
        options?.preprocessOptions,
      );

      ocrBuffer = await sharp(Buffer.from(preprocessed.rgba), {
        raw: {
          width: info.width,
          height: info.height,
          channels: 4,
        },
      })
        .png()
        .toBuffer();
    }

    let workerCreationAborted = false;
    let rejectWorkerError!: (err: Error) => void;
    const workerErrorPromise = new Promise<never>((_resolve, reject) => {
      rejectWorkerError = reject;
    });
    // Prevent unhandled rejection when worker creation resolves before any later errorHandler call.
    workerErrorPromise.catch(() => {});

    const rawWorkerPromise = workerFactory(lang, OEM.LSTM_ONLY, {
      ...(langPath ? { langPath } : {}),
      cacheMethod: 'none',
      errorHandler: (err: unknown) => {
        rejectWorkerError(err instanceof Error ? err : new Error(String(err)));
      },
    });
    rawWorkerPromise
      .then((lateWorker) => {
        if (workerCreationAborted) {
          void lateWorker.terminate();
        }
      })
      .catch(() => {});

    try {
      worker = await Promise.race([workerErrorPromise, rawWorkerPromise]);
    } catch (raceError) {
      workerCreationAborted = true;
      throw raceError;
    }

    await worker.setParameters({
      tessedit_char_whitelist: '0123456789-',
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
    });

    const result = await worker.recognize(ocrBuffer);
    const latencyMs = performance.now() - startedAt;

    return buildProviderResult({
      providerId: 'tesseract',
      label: 'Tesseract.js (Local Pré-processado)',
      rawText: result.data.text ?? '',
      latencyMs,
      codeLength: input.codeLength,
      expectedCode: input.expectedCode,
      estimatedCostBrlPer1k: 0,
      preprocessed: shouldPreprocess,
    });
  } catch (error) {
    const latencyMs = performance.now() - startedAt;
    return buildProviderResult({
      providerId: 'tesseract',
      label: 'Tesseract.js (Local Pré-processado)',
      rawText: '',
      latencyMs,
      codeLength: input.codeLength,
      expectedCode: input.expectedCode,
      estimatedCostBrlPer1k: 0,
      error:
        error instanceof Error
          ? error.message
          : 'Falha ao executar Tesseract.js no Node.',
      preprocessed: shouldPreprocess,
    });
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}

/**
 * Creates the Node OcrProvider instance wrapping recognizeWithTesseractNode.
 */
export function createTesseractNodeProvider(options?: TesseractNodeOptions): OcrProvider {
  assertServerRuntime();

  return {
    id: 'tesseract',
    label: 'Tesseract.js (Local Pré-processado)',
    enabled: true,
    recognize(input: OcrProviderInput): Promise<OcrProviderResult> {
      return recognizeWithTesseractNode(input, options);
    },
  };
}
