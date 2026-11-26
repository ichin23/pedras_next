// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockLimit, mockSlidingWindow, mockRatelimitConstructor, mockRedisConstructor } =
  vi.hoisted(() => ({
    mockLimit: vi.fn(),
    mockSlidingWindow: vi.fn(() => 'sliding-window-algo'),
    mockRatelimitConstructor: vi.fn(),
    mockRedisConstructor: vi.fn(),
  }));

vi.mock('server-only', () => ({}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class MockRatelimit {
    static slidingWindow = mockSlidingWindow;

    constructor(config: unknown) {
      mockRatelimitConstructor(config);
    }

    limit = mockLimit;
  },
}));

vi.mock('@upstash/redis', () => ({
  Redis: class MockRedis {
    constructor(config: unknown) {
      mockRedisConstructor(config);
    }
  },
}));

import {
  PUBLIC_CLAIM_LIMIT,
  PUBLIC_LOOKUP_LIMIT,
  PUBLIC_OCR_LIMIT,
  PUBLIC_PDF_LIMIT,
  checkPublicClaimRateLimit,
  checkPublicLookupRateLimit,
  checkPublicOcrRateLimit,
  checkPublicPdfRateLimit,
  extractClientIp,
  resetInMemoryRateLimitForTest,
} from './rate-limit';

beforeEach(() => {
  vi.clearAllMocks();
  resetInMemoryRateLimitForTest();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('extractClientIp', () => {
  it('parses first x-forwarded-for IP, x-real-ip, cf-connecting-ip, and anonymous fallback', () => {
    const xffReq = new Request('http://localhost/api/public/lookup', {
      headers: { 'x-forwarded-for': ' 203.0.113.10 , 10.0.0.1 ' },
    });
    expect(extractClientIp(xffReq)).toBe('203.0.113.10');

    const realIpReq = new Request('http://localhost/api/public/lookup', {
      headers: { 'x-real-ip': '198.51.100.42' },
    });
    expect(extractClientIp(realIpReq)).toBe('198.51.100.42');

    const cfReq = new Request('http://localhost/api/public/lookup', {
      headers: { 'cf-connecting-ip': '192.0.2.77' },
    });
    expect(extractClientIp(cfReq)).toBe('192.0.2.77');

    const bareReq = new Request('http://localhost/api/public/lookup');
    expect(extractClientIp(bareReq)).toBe('anonymous');
  });
});

describe('sliding-window rate limiting', () => {
  it('enforces 30/1m lookup and 10/1m OCR in-memory fallback and resets after window advance', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-26T12:00:00Z'));

    for (let i = 0; i < PUBLIC_LOOKUP_LIMIT; i += 1) {
      const res = await checkPublicLookupRateLimit('203.0.113.1', {});
      expect(res.allowed).toBe(true);
      expect(res.source).toBe('memory');
      expect(res.remaining).toBe(PUBLIC_LOOKUP_LIMIT - 1 - i);
    }

    const blockedLookup = await checkPublicLookupRateLimit('203.0.113.1', {});
    expect(blockedLookup.allowed).toBe(false);
    expect(blockedLookup.remaining).toBe(0);
    expect(blockedLookup.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    for (let i = 0; i < PUBLIC_OCR_LIMIT; i += 1) {
      const res = await checkPublicOcrRateLimit('203.0.113.2', {});
      expect(res.allowed).toBe(true);
    }

    const blockedOcr = await checkPublicOcrRateLimit('203.0.113.2', {});
    expect(blockedOcr.allowed).toBe(false);
    expect(blockedOcr.remaining).toBe(0);
    expect(blockedOcr.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    vi.advanceTimersByTime(61_000);
    const afterWindow = await checkPublicOcrRateLimit('203.0.113.2', {});
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(PUBLIC_OCR_LIMIT - 1);
  });

  it('delegates to @upstash/ratelimit + @upstash/redis when UPSTASH_REDIS_REST_* env vars are set', async () => {
    const futureReset = Date.now() + 25_000;
    mockLimit.mockResolvedValueOnce({
      success: false,
      limit: 10,
      remaining: 0,
      reset: futureReset,
      pending: Promise.resolve(),
    });

    const result = await checkPublicOcrRateLimit('198.51.100.8', {
      UPSTASH_REDIS_REST_URL: 'https://test-redis.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'secret-token',
    });

    expect(mockRedisConstructor).toHaveBeenCalledWith({
      url: 'https://test-redis.upstash.io',
      token: 'secret-token',
    });
    expect(mockSlidingWindow).toHaveBeenCalledWith(10, '1 m');
    expect(mockRatelimitConstructor).toHaveBeenCalledWith(
      expect.objectContaining({
        prefix: 'pedras:ratelimit:public_ocr',
      }),
    );
    expect(mockLimit).toHaveBeenCalledWith('198.51.100.8');
    expect(result.allowed).toBe(false);
    expect(result.source).toBe('upstash');
    expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('enforces 10/1m public_claim and 30/1m public_pdf sliding-window buckets', async () => {
    for (let i = 0; i < PUBLIC_CLAIM_LIMIT; i += 1) {
      const claimRes = await checkPublicClaimRateLimit('203.0.113.55', {});
      expect(claimRes.allowed).toBe(true);
    }
    const claimBlocked = await checkPublicClaimRateLimit('203.0.113.55', {});
    expect(claimBlocked.allowed).toBe(false);
    expect(claimBlocked.limit).toBe(10);

    for (let i = 0; i < PUBLIC_PDF_LIMIT; i += 1) {
      const pdfRes = await checkPublicPdfRateLimit('203.0.113.56', {});
      expect(pdfRes.allowed).toBe(true);
    }
    const pdfBlocked = await checkPublicPdfRateLimit('203.0.113.56', {});
    expect(pdfBlocked.allowed).toBe(false);
    expect(pdfBlocked.limit).toBe(30);
  });
});
