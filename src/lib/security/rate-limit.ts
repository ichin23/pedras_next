import 'server-only';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export const PUBLIC_LOOKUP_LIMIT = 30;
export const PUBLIC_OCR_LIMIT = 10;
export const PUBLIC_CLAIM_LIMIT = 10;
export const PUBLIC_PDF_LIMIT = 30;
const WINDOW_MS = 60_000;
const MAX_IN_MEMORY_KEYS = 5_000;

export type RateLimitBucket =
  | 'public_lookup'
  | 'public_ocr'
  | 'public_claim'
  | 'public_pdf';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  source: 'upstash' | 'memory';
}

type RateLimitEnv = Record<string, string | undefined>;

const memoryBuckets = new Map<string, number[]>();
const upstashLimiters = new Map<string, Ratelimit>();

/**
 * Extracts a best-effort client IP from reverse-proxy / CDN headers.
 */
export function extractClientIpFromHeaders(headersList: Pick<Headers, 'get'>): string {
  const xff = headersList.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }

  const realIp = headersList.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }

  const cfIp = headersList.get('cf-connecting-ip')?.trim();
  if (cfIp) {
    return cfIp;
  }

  return 'anonymous';
}

/**
 * Extracts a best-effort client IP from a Request object's headers.
 */
export function extractClientIp(request: Request): string {
  return extractClientIpFromHeaders(request.headers);
}

/**
 * Clears in-memory sliding-window state (for deterministic Vitest isolation).
 */
export function resetInMemoryRateLimitForTest(): void {
  memoryBuckets.clear();
  upstashLimiters.clear();
}

function pruneMemoryBuckets(now: number): void {
  const cutoff = now - WINDOW_MS;
  for (const [key, timestamps] of memoryBuckets.entries()) {
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      memoryBuckets.delete(key);
    } else if (active.length !== timestamps.length) {
      memoryBuckets.set(key, active);
    }
  }

  while (memoryBuckets.size >= MAX_IN_MEMORY_KEYS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (!oldestKey) {
      break;
    }
    memoryBuckets.delete(oldestKey);
  }
}

function checkInMemorySlidingWindow(
  bucket: RateLimitBucket,
  identifier: string,
  limit: number,
): RateLimitDecision {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const key = `${bucket}:${identifier}`;

  if (!memoryBuckets.has(key) && memoryBuckets.size >= MAX_IN_MEMORY_KEYS) {
    pruneMemoryBuckets(now);
  }

  const existing = (memoryBuckets.get(key) ?? []).filter((ts) => ts > cutoff);

  if (existing.length >= limit) {
    const oldestTimestamp = existing[0] ?? now;
    const resetAtMs = oldestTimestamp + WINDOW_MS;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1000));
    memoryBuckets.set(key, existing);
    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAtMs,
      retryAfterSeconds,
      source: 'memory',
    };
  }

  existing.push(now);
  memoryBuckets.set(key, existing);

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - existing.length),
    resetAtMs: now + WINDOW_MS,
    retryAfterSeconds: 0,
    source: 'memory',
  };
}

function getOrCreateUpstashLimiter(
  url: string,
  token: string,
  bucket: RateLimitBucket,
  limit: number,
): Ratelimit {
  const cacheKey = `${url}|${token}|${bucket}|${limit}`;
  const cached = upstashLimiters.get(cacheKey);
  if (cached) {
    return cached;
  }

  const redis = new Redis({ url, token });
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, '1 m'),
    prefix: `pedras:ratelimit:${bucket}`,
  });

  upstashLimiters.set(cacheKey, limiter);
  return limiter;
}

async function checkSlidingWindow(
  bucket: RateLimitBucket,
  identifier: string,
  limit: number,
  env: RateLimitEnv = process.env,
): Promise<RateLimitDecision> {
  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      const limiter = getOrCreateUpstashLimiter(upstashUrl, upstashToken, bucket, limit);
      const outcome = await limiter.limit(identifier);
      const now = Date.now();
      const resetAtMs = typeof outcome.reset === 'number' ? outcome.reset : now + WINDOW_MS;
      const retryAfterSeconds = outcome.success
        ? 0
        : Math.max(1, Math.ceil((resetAtMs - now) / 1000));

      return {
        allowed: outcome.success,
        limit: outcome.limit,
        remaining: outcome.remaining,
        resetAtMs,
        retryAfterSeconds,
        source: 'upstash',
      };
    } catch {
      // Fall back to bounded in-memory sliding window if Upstash network fails.
      return checkInMemorySlidingWindow(bucket, identifier, limit);
    }
  }

  return checkInMemorySlidingWindow(bucket, identifier, limit);
}

/**
 * Sliding-window IP rate limit (30 req/min) for public certificate lookups.
 */
export function checkPublicLookupRateLimit(
  identifier: string,
  env: RateLimitEnv = process.env,
): Promise<RateLimitDecision> {
  return checkSlidingWindow('public_lookup', identifier, PUBLIC_LOOKUP_LIMIT, env);
}

/**
 * Sliding-window IP rate limit (10 req/min) for public 1 cm stone-edge OCR scans.
 */
export function checkPublicOcrRateLimit(
  identifier: string,
  env: RateLimitEnv = process.env,
): Promise<RateLimitDecision> {
  return checkSlidingWindow('public_ocr', identifier, PUBLIC_OCR_LIMIT, env);
}

/**
 * Sliding-window IP rate limit (10 req/min) for public consumer delivery claims.
 */
export function checkPublicClaimRateLimit(
  identifier: string,
  env: RateLimitEnv = process.env,
): Promise<RateLimitDecision> {
  return checkSlidingWindow('public_claim', identifier, PUBLIC_CLAIM_LIMIT, env);
}

/**
 * Sliding-window IP rate limit (30 req/min) for public PDF certificate downloads.
 */
export function checkPublicPdfRateLimit(
  identifier: string,
  env: RateLimitEnv = process.env,
): Promise<RateLimitDecision> {
  return checkSlidingWindow('public_pdf', identifier, PUBLIC_PDF_LIMIT, env);
}
