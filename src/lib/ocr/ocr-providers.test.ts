// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const {
  mockCreateWorker,
  mockWorkerSetParameters,
  mockWorkerRecognize,
  mockWorkerTerminate,
  mockGenAiGenerateContent,
  mockGenAiConstructor,
} = vi.hoisted(() => ({
  mockCreateWorker: vi.fn(),
  mockWorkerSetParameters: vi.fn(),
  mockWorkerRecognize: vi.fn(),
  mockWorkerTerminate: vi.fn(),
  mockGenAiGenerateContent: vi.fn(),
  mockGenAiConstructor: vi.fn(),
}));

vi.mock('tesseract.js', () => {
  const OEM = {
    TESSERACT_ONLY: 0,
    LSTM_ONLY: 1,
    TESSERACT_LSTM_COMBINED: 2,
    DEFAULT: 3,
  };
  const PSM = {
    SINGLE_LINE: '7',
  };
  return {
    createWorker: mockCreateWorker,
    OEM,
    PSM,
    default: {
      createWorker: mockCreateWorker,
      OEM,
      PSM,
    },
  };
});

vi.mock('@google/genai', () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenAiGenerateContent,
    };

    constructor(options: unknown) {
      mockGenAiConstructor(options);
    }
  },
}));

import nextConfig from '../../../next.config';
import {
  OCR_COST_BRL_PER_1K,
  buildProviderResult,
  getUsdToBrlRate,
} from './types';
import { createGoogleVisionProvider } from './providers/google-vision';
import { createGeminiProvider } from './providers/gemini';
import { recognizeWithTesseractBrowser } from './providers/tesseract-browser';
import {
  createTesseractNodeProvider,
  recognizeWithTesseractNode,
} from './providers/tesseract-node';
import {
  getEnabledOcrProviders,
  getOcrProviders,
  runOcrBenchmarkForImage,
} from './registry';

const VALID_CODE = appendDammCheckDigit('739104825'); // 10 digits
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

async function createSamplePngBuffer(withDarkStripe = true): Promise<Buffer> {
  const width = 96;
  const height = 24;
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const isInk = withDarkStripe && y >= 6 && y <= 17 && x >= 24 && x <= 32;
      const val = isInk ? 18 : 230;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
      raw[idx + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockWorkerSetParameters.mockResolvedValue({ jobId: 'p1', data: null });
  mockWorkerRecognize.mockResolvedValue({
    jobId: 'r1',
    data: { text: `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}\n` },
  });
  mockWorkerTerminate.mockResolvedValue({ jobId: 't1', data: null });
  mockCreateWorker.mockResolvedValue({
    setParameters: mockWorkerSetParameters,
    recognize: mockWorkerRecognize,
    terminate: mockWorkerTerminate,
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('OCR types and buildProviderResult', () => {
  it('exposes BRL/1k constants, USD->BRL rate fallback, and Damm-prioritized candidate ranking without mutating invalid digits', () => {
    expect(OCR_COST_BRL_PER_1K['google-vision']).toBeGreaterThan(0);
    expect(OCR_COST_BRL_PER_1K.gemini).toBeGreaterThan(0);
    expect(OCR_COST_BRL_PER_1K.tesseract).toBe(0);
    expect(getUsdToBrlRate({})).toBe(5.8);
    expect(getUsdToBrlRate({ OCR_USD_TO_BRL: '6.15' })).toBe(6.15);
    expect(getUsdToBrlRate({ OCR_USD_TO_BRL: 'invalid' })).toBe(5.8);

    const ranked = buildProviderResult({
      providerId: 'gemini',
      label: 'Gemini 3.5 Flash-Lite',
      rawText: `ruido ${INVALID_CODE} e ${VALID_CODE}`,
      structuredCandidates: [INVALID_CODE, VALID_CODE],
      latencyMs: 185,
      expectedCode: VALID_CODE,
      estimatedCostBrlPer1k: OCR_COST_BRL_PER_1K.gemini,
    });

    expect(ranked.validDamm).toBe(true);
    expect(ranked.normalizedDigits).toBe(VALID_CODE);
    expect(ranked.exactMatch).toBe(true);
    expect(ranked.editDistance).toBe(0);
    expect(ranked.candidates[0]?.digits).toBe(VALID_CODE);

    const invalidEntry = ranked.candidates.find((c) => c.digits === INVALID_CODE);
    expect(invalidEntry).toBeDefined();
    expect(invalidEntry?.validDamm).toBe(false);

    const firstInvalidIndex = ranked.candidates.findIndex((c) => !c.validDamm);
    expect(firstInvalidIndex).toBeGreaterThan(0);
    expect(ranked.candidates.slice(0, firstInvalidIndex).every((c) => c.validDamm)).toBe(true);

    const invalidOnly = buildProviderResult({
      providerId: 'tesseract',
      label: 'Tesseract.js',
      rawText: INVALID_CODE,
      latencyMs: 90,
      expectedCode: VALID_CODE,
      estimatedCostBrlPer1k: 0,
    });

    expect(invalidOnly.validDamm).toBe(false);
    expect(invalidOnly.normalizedDigits).toBe(INVALID_CODE);
    expect(invalidOnly.exactMatch).toBe(false);
    expect(invalidOnly.editDistance).toBe(1);
  });
});

describe('OCR registry env gating', () => {
  it('enables only tesseract when cloud keys are absent and unlocks cloud providers per env key', () => {
    const noKeys = getEnabledOcrProviders({});
    expect(noKeys.map((p) => p.id)).toEqual(['tesseract']);

    const visionOnly = getEnabledOcrProviders({ GOOGLE_CLOUD_VISION_API_KEY: 'vision-key' });
    expect(visionOnly.map((p) => p.id)).toEqual(['google-vision', 'tesseract']);

    const geminiOnly = getEnabledOcrProviders({ GEMINI_API_KEY: 'gemini-key' });
    expect(geminiOnly.map((p) => p.id)).toEqual(['gemini', 'tesseract']);

    const allKeys = getEnabledOcrProviders({
      GOOGLE_CLOUD_VISION_API_KEY: 'vision-key',
      GEMINI_API_KEY: 'gemini-key',
    });
    expect(allKeys.map((p) => p.id)).toEqual(['google-vision', 'gemini', 'tesseract']);
  });

  it('returns structured skipped results for unconfigured providers when includeDisabled is true', async () => {
    const samplePng = await createSamplePngBuffer();
    const results = await runOcrBenchmarkForImage(
      {
        buffer: samplePng,
        mimeType: 'image/png',
        expectedCode: VALID_CODE,
      },
      {
        includeDisabled: true,
        env: {},
      },
    );

    expect(results).toHaveLength(3);
    const vision = results.find((r) => r.providerId === 'google-vision');
    const gemini = results.find((r) => r.providerId === 'gemini');
    const tesseract = results.find((r) => r.providerId === 'tesseract');

    expect(vision?.enabled).toBe(false);
    expect(vision?.skippedReason).toMatch(/GOOGLE_CLOUD_VISION_API_KEY/);
    expect(gemini?.enabled).toBe(false);
    expect(gemini?.skippedReason).toMatch(/GEMINI_API_KEY/);
    expect(tesseract?.enabled).toBe(true);
    expect(tesseract?.exactMatch).toBe(true);

    const cloudOnly = await runOcrBenchmarkForImage(
      {
        buffer: samplePng,
        mimeType: 'image/png',
        expectedCode: VALID_CODE,
      },
      {
        includeDisabled: true,
        providerIds: ['google-vision', 'gemini'],
        env: {},
      },
    );
    expect(cloudOnly.map((r) => r.providerId)).toEqual(['google-vision', 'gemini']);
  });
});

describe('Google Cloud Vision TEXT_DETECTION adapter', () => {
  it('posts base64 image with TEXT_DETECTION and parses fullTextAnnotation / textAnnotations', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        responses: [
          {
            fullTextAnnotation: {
              text: `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`,
            },
          },
        ],
      }),
    });

    const provider = createGoogleVisionProvider({
      apiKey: 'test-vision-key',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const result = await provider.recognize({
      buffer: Uint8Array.from([1, 2, 3, 4]),
      mimeType: 'image/jpeg',
      expectedCode: VALID_CODE,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('vision.googleapis.com/v1/images:annotate?key=test-vision-key');
    const parsedBody = JSON.parse(String(init.body));
    expect(parsedBody.requests[0].features[0].type).toBe('TEXT_DETECTION');
    expect(parsedBody.requests[0].image.content).toBe(Buffer.from([1, 2, 3, 4]).toString('base64'));
    expect(init.signal).toBeDefined();

    expect(result.enabled).toBe(true);
    expect(result.validDamm).toBe(true);
    expect(result.normalizedDigits).toBe(VALID_CODE);
    expect(result.exactMatch).toBe(true);

    const mockFallbackFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        responses: [
          {
            textAnnotations: [{ description: VALID_CODE }],
          },
        ],
      }),
    });
    const fallbackProvider = createGoogleVisionProvider({
      apiKey: 'test-vision-key',
      fetchFn: mockFallbackFetch as unknown as typeof fetch,
    });
    const fallbackResult = await fallbackProvider.recognize({
      buffer: Uint8Array.from([1, 2, 3, 4]),
      mimeType: 'image/jpeg',
      expectedCode: VALID_CODE,
    });
    expect(fallbackResult.normalizedDigits).toBe(VALID_CODE);
  });

  it('handles non-200 Vision API responses gracefully without throwing', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => 'Quota exceeded',
    });

    const provider = createGoogleVisionProvider({
      apiKey: 'test-vision-key',
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    const result = await provider.recognize({
      buffer: Uint8Array.from([1, 2, 3]),
      mimeType: 'image/jpeg',
      expectedCode: VALID_CODE,
    });

    expect(result.enabled).toBe(true);
    expect(result.error).toContain('403');
    expect(result.validDamm).toBe(false);
  });
});

describe('Gemini Flash-Lite @google/genai adapter', () => {
  it('calls GoogleGenAI with gemini-3.5-flash-lite, temperature 0, and Zod responseJsonSchema', async () => {
    mockGenAiGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        rawText: VALID_CODE,
        candidates: [INVALID_CODE, VALID_CODE],
        confidence: 'high',
      }),
    });

    const provider = createGeminiProvider({
      apiKey: 'test-gemini-key',
    });

    const result = await provider.recognize({
      buffer: Uint8Array.from([10, 20, 30]),
      mimeType: 'image/jpeg',
      expectedCode: VALID_CODE,
    });

    expect(mockGenAiConstructor).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: 'test-gemini-key' }),
    );
    expect(mockGenAiGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        config: expect.objectContaining({
          temperature: 0,
          responseMimeType: 'application/json',
          responseJsonSchema: expect.objectContaining({
            type: 'object',
          }),
        }),
      }),
    );
    expect(result.validDamm).toBe(true);
    expect(result.normalizedDigits).toBe(VALID_CODE);
    expect(result.exactMatch).toBe(true);
  });
});

describe('Tesseract browser & Node separation and preprocessing', () => {
  it('tesseract-browser.ts preprocesses Blob input, configures single-line digits, uses /tessdata, and terminates worker in finally', async () => {
    const preprocessHook = vi.fn().mockResolvedValue({
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }),
      mimeType: 'image/png',
      bytes: 3,
      width: 120,
      height: 20,
    });

    const result = await recognizeWithTesseractBrowser(
      new Blob(['stone-strip'], { type: 'image/jpeg' }),
      {
        expectedCode: VALID_CODE,
        preprocessBlobFn: preprocessHook,
      },
    );

    expect(preprocessHook).toHaveBeenCalledTimes(1);
    expect(mockCreateWorker).toHaveBeenCalledWith(
      'eng',
      1,
      expect.objectContaining({ langPath: '/tessdata' }),
    );
    expect(mockWorkerSetParameters).toHaveBeenCalledWith({
      tessedit_char_whitelist: '0123456789-',
      tessedit_pageseg_mode: '7',
    });
    expect(mockWorkerRecognize).toHaveBeenCalledWith(expect.any(Blob));
    expect(mockWorkerTerminate).toHaveBeenCalledTimes(1);
    expect(result.validDamm).toBe(true);
    expect(result.normalizedDigits).toBe(VALID_CODE);

    // Worker must still terminate even when recognize rejects
    mockWorkerRecognize.mockRejectedValueOnce(new Error('WASM abort'));
    const failed = await recognizeWithTesseractBrowser(
      new Blob(['stone-strip'], { type: 'image/jpeg' }),
      { preprocessBlobFn: preprocessHook },
    );
    expect(failed.error).toContain('WASM abort');
    expect(mockWorkerTerminate).toHaveBeenCalledTimes(2);
  });

  it('tesseract-browser.ts contains zero Node built-in or sharp imports', () => {
    const browserSource = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/ocr/providers/tesseract-browser.ts'),
      'utf8',
    );
    expect(browserSource).not.toMatch(/from\s+['"]node:/);
    expect(browserSource).not.toMatch(/from\s+['"](?:fs|path|crypto|sharp)['"]/);
    expect(browserSource).not.toMatch(/require\(\s*['"](?:node:|fs|path|sharp)/);
    expect(browserSource).toContain('preprocessBlobForTesseract');
    expect(browserSource).toContain('worker.terminate()');
  });

  it('tesseract-node.ts extracts raw RGBA via sharp, runs adaptive preprocessing, detects local tessdata, and terminates worker in finally', async () => {
    const samplePng = await createSamplePngBuffer(true);
    const result = await recognizeWithTesseractNode({
      buffer: samplePng,
      mimeType: 'image/png',
      expectedCode: VALID_CODE,
    });

    expect(result.enabled).toBe(true);
    expect(result.preprocessed).toBe(true);
    expect(result.normalizedDigits).toBe(VALID_CODE);

    // Verify preprocessed buffer passed to tesseract.js is monochrome PNG (0 or 255)
    const recognizedArg = mockWorkerRecognize.mock.calls[0]?.[0];
    expect(Buffer.isBuffer(recognizedArg)).toBe(true);
    const decoded = await sharp(recognizedArg as Buffer).raw().toBuffer({ resolveWithObject: true });
    expect(decoded.info.width).toBe(96);
    expect(decoded.info.height).toBe(24);
    expect(decoded.data[0] === 0 || decoded.data[0] === 255).toBe(true);

    expect(mockWorkerSetParameters).toHaveBeenCalledWith({
      tessedit_char_whitelist: '0123456789-',
      tessedit_pageseg_mode: '7',
    });
    expect(mockWorkerTerminate).toHaveBeenCalledTimes(1);

    const createArgs = mockCreateWorker.mock.calls[0];
    expect(String(createArgs?.[2]?.langPath ?? '')).toMatch(/tessdata/);
    expect(typeof createArgs?.[2]?.errorHandler).toBe('function');
  });

  it('next.config.ts includes explicit tesseract Node worker and core files without browser wasm.js', () => {
    const includes = nextConfig.outputFileTracingIncludes?.['/api/ocr'] ?? [];

    expect(includes.some((entry) => entry.includes('tesseract.js/src'))).toBe(true);
    expect(
      includes.some((entry) => entry.includes('tesseract.js-core/tesseract-core-relaxedsimd.js')),
    ).toBe(true);
    expect(includes.some((entry) => entry.includes('tesseract.js-core/*.wasm'))).toBe(true);
    expect(includes.some((entry) => entry.includes('wasm-feature-detect'))).toBe(true);
    expect(includes.some((entry) => entry.includes('bmp-js'))).toBe(true);
    expect(includes.some((entry) => entry.includes('tesseract.js-core/**/*'))).toBe(false);
    expect(includes.some((entry) => entry.includes('.wasm.js'))).toBe(false);
  });

  it('tesseract-node.ts passes errorHandler and returns structured error when errorHandler fires while createWorker is pending', async () => {
    const samplePng = await createSamplePngBuffer(true);
    mockCreateWorker.mockImplementationOnce(
      (
        _lang: string,
        _oem: number,
        workerOptions?: { errorHandler?: (err: unknown) => void },
      ) =>
        new Promise(() => {
          queueMicrotask(() => {
            workerOptions?.errorHandler?.('worker initialization failed');
          });
        }),
    );

    const result = await recognizeWithTesseractNode({
      buffer: samplePng,
      mimeType: 'image/png',
      expectedCode: VALID_CODE,
    });

    expect(result.providerId).toBe('tesseract');
    expect(result.enabled).toBe(true);
    expect(result.validDamm).toBe(false);
    expect(result.error).toContain('worker initialization failed');
    expect(mockWorkerTerminate).not.toHaveBeenCalled();
  });

  it('rejects cloud and Node adapters when globalThis.window is defined (T-01-03)', async () => {
    vi.stubGlobal('window', {});

    expect(() => createGoogleVisionProvider({ apiKey: 'k' })).toThrow(/servidor|browser/i);
    expect(() => createGeminiProvider({ apiKey: 'k' })).toThrow(/servidor|browser/i);
    expect(() => createTesseractNodeProvider()).toThrow(/servidor|browser/i);
    expect(() => getOcrProviders({})).toThrow(/servidor|browser/i);
    expect(() => getEnabledOcrProviders({})).toThrow(/servidor|browser/i);

    await expect(
      recognizeWithTesseractNode({
        buffer: Uint8Array.from([1, 2, 3]),
        mimeType: 'image/png',
      }),
    ).rejects.toThrow(/servidor|browser/i);

    await expect(
      runOcrBenchmarkForImage({
        buffer: Uint8Array.from([1, 2, 3]),
        mimeType: 'image/png',
      }),
    ).rejects.toThrow(/servidor|browser/i);
  });
});
