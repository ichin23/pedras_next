// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import { MAX_OCR_PAYLOAD_BYTES } from '@/lib/ocr/crop';

const {
  mockCheckPublicOcrRateLimit,
  mockExtractClientIp,
  mockRunProductionOcr,
} = vi.hoisted(() => ({
  mockCheckPublicOcrRateLimit: vi.fn(),
  mockExtractClientIp: vi.fn(() => '203.0.113.20'),
  mockRunProductionOcr: vi.fn(),
}));

vi.mock('@/lib/security/rate-limit', () => ({
  extractClientIp: mockExtractClientIp,
  checkPublicOcrRateLimit: mockCheckPublicOcrRateLimit,
}));

vi.mock('@/lib/ocr/production', () => ({
  runProductionOcr: mockRunProductionOcr,
}));

import { POST, dynamic } from './route';

const VALID_CODE = appendDammCheckDigit('739104825');

function createMultipartRequest(formData: FormData): Request {
  return new Request('http://localhost:3000/api/ocr', {
    method: 'POST',
    body: formData,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckPublicOcrRateLimit.mockResolvedValue({
    allowed: true,
    limit: 10,
    remaining: 9,
    resetAtMs: Date.now() + 60_000,
    retryAfterSeconds: 0,
    source: 'memory',
  });
});

describe('POST /api/ocr', () => {
  it('exports dynamic = force-dynamic and returns 429 with Retry-After and no-store when rate limited', async () => {
    expect(dynamic).toBe('force-dynamic');
    mockCheckPublicOcrRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 10,
      remaining: 0,
      resetAtMs: Date.now() + 42_000,
      retryAfterSeconds: 42,
      source: 'upstash',
    });

    const formData = new FormData();
    formData.append('image', new File([new Uint8Array([1, 2, 3])], 'strip.jpg', { type: 'image/jpeg' }));

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('42');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockRunProductionOcr).not.toHaveBeenCalled();
  });

  it('rejects missing/empty uploads (400), unsupported MIME (415), and > 300 KB (413)', async () => {
    const missingRes = await POST(createMultipartRequest(new FormData()));
    expect(missingRes.status).toBe(400);
    expect(missingRes.headers.get('cache-control')).toBe('no-store');

    const emptyForm = new FormData();
    emptyForm.append('image', new File([], 'empty.jpg', { type: 'image/jpeg' }));
    const emptyRes = await POST(createMultipartRequest(emptyForm));
    expect(emptyRes.status).toBe(400);

    const gifForm = new FormData();
    gifForm.append('image', new File([new Uint8Array([1, 2, 3])], 'strip.gif', { type: 'image/gif' }));
    const gifRes = await POST(createMultipartRequest(gifForm));
    expect(gifRes.status).toBe(415);
    expect(gifRes.headers.get('cache-control')).toBe('no-store');

    const largeForm = new FormData();
    largeForm.append(
      'image',
      new File([new Uint8Array(MAX_OCR_PAYLOAD_BYTES + 1)], 'huge.jpg', { type: 'image/jpeg' }),
    );
    const largeRes = await POST(createMultipartRequest(largeForm));
    expect(largeRes.status).toBe(413);
    expect(largeRes.headers.get('cache-control')).toBe('no-store');
    expect(mockRunProductionOcr).not.toHaveBeenCalled();
  });

  it('returns 503 when runProductionOcr returns ok: false', async () => {
    mockRunProductionOcr.mockResolvedValueOnce({
      ok: false,
      providerUsed: null,
      attemptedProviders: ['google-vision', 'tesseract'],
      requiresUserConfirmation: true,
      result: null,
      error: 'Todos os motores OCR falharam.',
    });

    const formData = new FormData();
    formData.append('image', new File([new Uint8Array([1, 2, 3, 4])], 'strip.png', { type: 'image/png' }));

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('processes valid <= 300 KB JPEG crop, forwards expectedCode, and always sets requiresUserConfirmation: true', async () => {
    mockRunProductionOcr.mockResolvedValueOnce({
      ok: true,
      providerUsed: 'google-vision',
      attemptedProviders: ['google-vision'],
      requiresUserConfirmation: true,
      result: {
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
        latencyMs: 95,
        estimatedCostBrlPer1k: 8.7,
        editDistance: 0,
        exactMatch: true,
      },
    });

    const formData = new FormData();
    formData.append('image', new File([new Uint8Array(1024)], 'strip.jpg', { type: 'image/jpeg' }));
    formData.append(
      'expectedCode',
      `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`,
    );

    const response = await POST(createMultipartRequest(formData));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');

    const body = (await response.json()) as {
      ok: boolean;
      payloadBytes: number;
      certCodeLength: number;
      providerUsed: string;
      attemptedProviders: string[];
      requiresUserConfirmation: boolean;
      result: { normalizedDigits: string };
    };

    expect(body.ok).toBe(true);
    expect(body.payloadBytes).toBe(1024);
    expect(body.certCodeLength).toBe(10);
    expect(body.providerUsed).toBe('google-vision');
    expect(body.attemptedProviders).toEqual(['google-vision']);
    expect(body.requiresUserConfirmation).toBe(true);
    expect(body.result.normalizedDigits).toBe(VALID_CODE);
    expect(mockRunProductionOcr).toHaveBeenCalledWith({
      buffer: expect.any(Uint8Array),
      mimeType: 'image/jpeg',
      codeLength: 10,
      expectedCode: VALID_CODE,
    });
  });
});
