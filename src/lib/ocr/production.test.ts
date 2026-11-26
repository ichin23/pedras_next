// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import type { OcrProvider, OcrProviderResult } from '@/lib/ocr/types';

const { mockGetOcrProviders } = vi.hoisted(() => ({
  mockGetOcrProviders: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/ocr/registry', () => ({
  getOcrProviders: mockGetOcrProviders,
}));

import { getProductionOcrProviderOrder, runProductionOcr } from './production';

const VALID_CODE = appendDammCheckDigit('739104825');
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

function makeResult(overrides: Partial<OcrProviderResult>): OcrProviderResult {
  return {
    providerId: 'google-vision',
    label: 'Google Cloud Vision',
    enabled: true,
    rawText: VALID_CODE,
    normalizedDigits: VALID_CODE,
    formattedCode: `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`,
    validDamm: true,
    candidates: [
      {
        digits: VALID_CODE,
        formatted: `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`,
        validDamm: true,
        source: 'exact-token',
        editDistance: 0,
      },
    ],
    latencyMs: 120,
    estimatedCostBrlPer1k: 8.7,
    editDistance: 0,
    exactMatch: true,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getProductionOcrProviderOrder', () => {
  it('defaults to google-vision -> gemini -> tesseract and promotes valid OCR_PRIMARY_PROVIDER', () => {
    expect(getProductionOcrProviderOrder({})).toEqual(['google-vision', 'gemini', 'tesseract']);
    expect(getProductionOcrProviderOrder({ OCR_PRIMARY_PROVIDER: 'gemini' })).toEqual([
      'gemini',
      'google-vision',
      'tesseract',
    ]);
    expect(getProductionOcrProviderOrder({ OCR_PRIMARY_PROVIDER: 'tesseract' })).toEqual([
      'tesseract',
      'google-vision',
      'gemini',
    ]);
    expect(getProductionOcrProviderOrder({ OCR_PRIMARY_PROVIDER: 'unknown-engine' })).toEqual([
      'google-vision',
      'gemini',
      'tesseract',
    ]);
  });
});

describe('runProductionOcr', () => {
  it('stops immediately when primary returns validDamm: true without invoking secondary providers', async () => {
    const visionRecognize = vi.fn().mockResolvedValue(makeResult({ providerId: 'google-vision' }));
    const geminiRecognize = vi.fn();
    const tesseractRecognize = vi.fn();

    mockGetOcrProviders.mockReturnValue([
      { id: 'google-vision', label: 'Vision', enabled: true, recognize: visionRecognize },
      { id: 'gemini', label: 'Gemini', enabled: true, recognize: geminiRecognize },
      { id: 'tesseract', label: 'Tesseract', enabled: true, recognize: tesseractRecognize },
    ] satisfies OcrProvider[]);

    const out = await runProductionOcr(
      { buffer: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg' },
      { env: {} },
    );

    expect(out.ok).toBe(true);
    expect(out.requiresUserConfirmation).toBe(true);
    expect(out.providerUsed).toBe('google-vision');
    expect(out.attemptedProviders).toEqual(['google-vision']);
    expect(visionRecognize).toHaveBeenCalledTimes(1);
    expect(geminiRecognize).not.toHaveBeenCalled();
    expect(tesseractRecognize).not.toHaveBeenCalled();
  });

  it('skips disabled cloud adapters and succeeds with local tesseract', async () => {
    const tesseractRecognize = vi
      .fn()
      .mockResolvedValue(makeResult({ providerId: 'tesseract', label: 'Tesseract' }));

    mockGetOcrProviders.mockReturnValue([
      {
        id: 'google-vision',
        label: 'Vision',
        enabled: false,
        disabledReason: 'No key',
        recognize: vi.fn(),
      },
      {
        id: 'gemini',
        label: 'Gemini',
        enabled: false,
        disabledReason: 'No key',
        recognize: vi.fn(),
      },
      { id: 'tesseract', label: 'Tesseract', enabled: true, recognize: tesseractRecognize },
    ] satisfies OcrProvider[]);

    const out = await runProductionOcr(
      { buffer: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg' },
      { env: {} },
    );

    expect(out.ok).toBe(true);
    expect(out.providerUsed).toBe('tesseract');
    expect(out.attemptedProviders).toEqual(['tesseract']);
    expect(out.requiresUserConfirmation).toBe(true);
  });

  it('falls back from primary error or invalidDamm to secondary provider achieving validDamm: true', async () => {
    const visionRecognize = vi.fn().mockResolvedValue(
      makeResult({
        providerId: 'google-vision',
        validDamm: false,
        normalizedDigits: INVALID_CODE,
        candidates: [],
      }),
    );
    const geminiRecognize = vi.fn().mockResolvedValue(
      makeResult({
        providerId: 'gemini',
        validDamm: true,
        normalizedDigits: VALID_CODE,
      }),
    );

    mockGetOcrProviders.mockReturnValue([
      { id: 'google-vision', label: 'Vision', enabled: true, recognize: visionRecognize },
      { id: 'gemini', label: 'Gemini', enabled: true, recognize: geminiRecognize },
      { id: 'tesseract', label: 'Tesseract', enabled: true, recognize: vi.fn() },
    ] satisfies OcrProvider[]);

    const out = await runProductionOcr(
      { buffer: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg' },
      { env: {} },
    );

    expect(out.ok).toBe(true);
    expect(out.providerUsed).toBe('gemini');
    expect(out.attemptedProviders).toEqual(['google-vision', 'gemini']);
    expect(out.result?.normalizedDigits).toBe(VALID_CODE);
    expect(out.requiresUserConfirmation).toBe(true);
  });

  it('returns invalid-Damm result without auto-mutating digits when no engine achieves validDamm: true', async () => {
    const visionRecognize = vi.fn().mockResolvedValue(
      makeResult({
        providerId: 'google-vision',
        rawText: INVALID_CODE,
        normalizedDigits: INVALID_CODE,
        validDamm: false,
        candidates: [
          {
            digits: INVALID_CODE,
            formatted: `${INVALID_CODE.slice(0, 3)}-${INVALID_CODE.slice(3, 6)}-${INVALID_CODE.slice(6)}`,
            validDamm: false,
            source: 'exact-token',
            editDistance: 1,
          },
        ],
      }),
    );
    const geminiRecognize = vi.fn().mockResolvedValue(
      makeResult({
        providerId: 'gemini',
        error: 'Timeout',
        rawText: '',
        normalizedDigits: '',
        validDamm: false,
        candidates: [],
      }),
    );
    const tesseractRecognize = vi.fn().mockResolvedValue(
      makeResult({
        providerId: 'tesseract',
        rawText: '',
        normalizedDigits: '',
        validDamm: false,
        candidates: [],
      }),
    );

    mockGetOcrProviders.mockReturnValue([
      { id: 'google-vision', label: 'Vision', enabled: true, recognize: visionRecognize },
      { id: 'gemini', label: 'Gemini', enabled: true, recognize: geminiRecognize },
      { id: 'tesseract', label: 'Tesseract', enabled: true, recognize: tesseractRecognize },
    ] satisfies OcrProvider[]);

    const out = await runProductionOcr(
      { buffer: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg' },
      { env: {} },
    );

    expect(out.ok).toBe(true);
    expect(out.providerUsed).toBe('google-vision');
    expect(out.result?.normalizedDigits).toBe(INVALID_CODE);
    expect(out.result?.validDamm).toBe(false);
    expect(out.requiresUserConfirmation).toBe(true);
  });

  it('returns ok: false when all providers fail or none is enabled', async () => {
    mockGetOcrProviders.mockReturnValue([
      {
        id: 'google-vision',
        label: 'Vision',
        enabled: true,
        recognize: vi.fn().mockRejectedValue(new Error('Network down')),
      },
      {
        id: 'gemini',
        label: 'Gemini',
        enabled: false,
        recognize: vi.fn(),
      },
      {
        id: 'tesseract',
        label: 'Tesseract',
        enabled: true,
        recognize: vi.fn().mockResolvedValue(
          makeResult({
            providerId: 'tesseract',
            error: 'WASM crash',
            validDamm: false,
            normalizedDigits: '',
            candidates: [],
          }),
        ),
      },
    ] satisfies OcrProvider[]);

    const out = await runProductionOcr(
      { buffer: Uint8Array.from([1, 2, 3]), mimeType: 'image/jpeg' },
      { env: {} },
    );

    expect(out.ok).toBe(false);
    expect(out.providerUsed).toBeNull();
    expect(out.result).toBeNull();
    expect(out.requiresUserConfirmation).toBe(true);
    expect(out.error).toBeTruthy();
  });
});
