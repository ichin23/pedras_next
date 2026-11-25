// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import { MAX_OCR_PAYLOAD_BYTES } from '@/lib/ocr/crop';
import type { OcrProviderResult } from '@/lib/ocr/types';

const { mockRunOcrBenchmarkForImage } = vi.hoisted(() => ({
  mockRunOcrBenchmarkForImage: vi.fn(),
}));

vi.mock('@/lib/ocr/registry', () => ({
  runOcrBenchmarkForImage: mockRunOcrBenchmarkForImage,
}));

import { POST, dynamic } from './route';

const VALID_CODE = appendDammCheckDigit('739104825');

function createMockProviders(): OcrProviderResult[] {
  return [
    {
      providerId: 'google-vision',
      label: 'Google Cloud Vision (TEXT_DETECTION)',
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
      latencyMs: 142,
      estimatedCostBrlPer1k: 8.7,
      editDistance: 0,
      exactMatch: true,
      preprocessed: false,
    },
    {
      providerId: 'gemini',
      label: 'Gemini (gemini-3.5-flash-lite)',
      enabled: false,
      skippedReason: 'GEMINI_API_KEY não configurada.',
      rawText: '',
      normalizedDigits: '',
      formattedCode: '',
      validDamm: false,
      candidates: [],
      latencyMs: 0,
      estimatedCostBrlPer1k: 1.16,
      editDistance: null,
      exactMatch: false,
    },
  ];
}

function createMultipartRequest(formData: FormData): Request {
  return new Request('http://localhost:3000/api/spike/ocr', {
    method: 'POST',
    body: formData,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRunOcrBenchmarkForImage.mockResolvedValue(createMockProviders());
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/spike/ocr', () => {
  it('exports force-dynamic and blocks production requests when ENABLE_OCR_SPIKE is not true', async () => {
    expect(dynamic).toBe('force-dynamic');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ENABLE_OCR_SPIKE', 'false');

    const formData = new FormData();
    formData.append('image', new File([new Uint8Array([1, 2, 3])], 'strip.jpg', { type: 'image/jpeg' }));

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/desabilitado/i);
    expect(mockRunOcrBenchmarkForImage).not.toHaveBeenCalled();
  });

  it('rejects missing or empty image uploads with 400', async () => {
    vi.stubEnv('NODE_ENV', 'test');

    const missingForm = new FormData();
    const missingRes = await POST(createMultipartRequest(missingForm));
    expect(missingRes.status).toBe(400);

    const emptyForm = new FormData();
    emptyForm.append('image', new File([], 'empty.jpg', { type: 'image/jpeg' }));
    const emptyRes = await POST(createMultipartRequest(emptyForm));
    expect(emptyRes.status).toBe(400);
  });

  it('rejects unsupported MIME types with 415', async () => {
    vi.stubEnv('NODE_ENV', 'test');

    const formData = new FormData();
    formData.append(
      'image',
      new File([new Uint8Array([10, 20, 30])], 'strip.gif', { type: 'image/gif' }),
    );

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(415);
    expect(mockRunOcrBenchmarkForImage).not.toHaveBeenCalled();
  });

  it('rejects payloads exceeding 300 KB (307,200 bytes) with 413', async () => {
    vi.stubEnv('NODE_ENV', 'test');

    const oversized = new Uint8Array(MAX_OCR_PAYLOAD_BYTES + 1);
    const formData = new FormData();
    formData.append('image', new File([oversized], 'big.jpg', { type: 'image/jpeg' }));

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(413);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/300 KB/);
    expect(mockRunOcrBenchmarkForImage).not.toHaveBeenCalled();
  });

  it('processes <= 300 KB JPEG uploads via cloud registry providers and allows ENABLE_OCR_SPIKE=true in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ENABLE_OCR_SPIKE', 'true');

    const payloadBytes = new Uint8Array(2048);
    payloadBytes[0] = 0xff;
    payloadBytes[1] = 0xd8;

    const formData = new FormData();
    formData.append('image', new File([payloadBytes], 'strip.jpg', { type: 'image/jpeg' }));
    formData.append(
      'expectedCode',
      `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`,
    );

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(200);

    const json = (await response.json()) as {
      payloadBytes: number;
      certCodeLength: number;
      providers: OcrProviderResult[];
    };

    expect(json.payloadBytes).toBe(2048);
    expect(json.certCodeLength).toBe(10);
    expect(json.providers).toHaveLength(2);
    expect(mockRunOcrBenchmarkForImage).toHaveBeenCalledTimes(1);
    expect(mockRunOcrBenchmarkForImage).toHaveBeenCalledWith(
      expect.objectContaining({
        mimeType: 'image/jpeg',
        codeLength: 10,
        expectedCode: VALID_CODE,
        buffer: expect.any(Uint8Array),
      }),
      {
        includeDisabled: true,
        providerIds: ['google-vision', 'gemini'],
      },
    );
  });
});
