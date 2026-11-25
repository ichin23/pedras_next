import { createWorker, OEM, PSM, type LoggerMessage } from 'tesseract.js';
import {
  preprocessBlobForTesseract,
  type BrowserPreprocessOptions,
} from '@/lib/ocr/preprocess';
import {
  buildProviderResult,
  type OcrProviderResult,
} from '@/lib/ocr/types';

export interface TesseractBrowserOptions {
  codeLength?: number;
  expectedCode?: string;
  lang?: string;
  langPath?: string;
  preprocess?: boolean;
  preprocessOptions?: BrowserPreprocessOptions;
  preprocessBlobFn?: typeof preprocessBlobForTesseract;
  createWorkerFn?: typeof createWorker;
  logger?: (message: LoggerMessage) => void;
}

/**
 * Browser-only Tesseract.js Web Worker OCR adapter.
 * Preprocesses Blob/File inputs with grayscale + contrast stretch + adaptive thresholding
 * and guarantees worker.terminate() inside finally.
 */
export async function recognizeWithTesseractBrowser(
  image: Blob | File | string,
  options?: TesseractBrowserOptions,
): Promise<OcrProviderResult> {
  const startedAt = performance.now();
  const shouldPreprocess =
    options?.preprocess !== false && typeof Blob !== 'undefined' && image instanceof Blob;
  const preprocessFn = options?.preprocessBlobFn ?? preprocessBlobForTesseract;
  const workerFactory = options?.createWorkerFn ?? createWorker;
  const lang = options?.lang ?? 'eng';
  const langPath = options?.langPath ?? '/tessdata';

  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

  try {
    const recognitionInput = shouldPreprocess
      ? (await preprocessFn(image, options?.preprocessOptions)).blob
      : image;

    worker = await workerFactory(lang, OEM.LSTM_ONLY, {
      langPath,
      ...(options?.logger ? { logger: options.logger } : {}),
    });

    await worker.setParameters({
      tessedit_char_whitelist: '0123456789-',
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
    });

    const result = await worker.recognize(recognitionInput);
    const latencyMs = performance.now() - startedAt;

    return buildProviderResult({
      providerId: 'tesseract',
      label: 'Tesseract.js (Navegador)',
      rawText: result.data.text ?? '',
      latencyMs,
      codeLength: options?.codeLength,
      expectedCode: options?.expectedCode,
      estimatedCostBrlPer1k: 0,
      preprocessed: shouldPreprocess,
    });
  } catch (error) {
    const latencyMs = performance.now() - startedAt;
    return buildProviderResult({
      providerId: 'tesseract',
      label: 'Tesseract.js (Navegador)',
      rawText: '',
      latencyMs,
      codeLength: options?.codeLength,
      expectedCode: options?.expectedCode,
      estimatedCostBrlPer1k: 0,
      error:
        error instanceof Error
          ? error.message
          : 'Falha ao executar Tesseract.js no navegador.',
      preprocessed: shouldPreprocess,
    });
  } finally {
    if (worker) {
      await worker.terminate();
    }
  }
}
