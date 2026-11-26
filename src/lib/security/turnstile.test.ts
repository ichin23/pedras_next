// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { DEV_TURNSTILE_BYPASS_TOKEN, verifyTurnstileToken } from './turnstile';

describe('verifyTurnstileToken', () => {
  it('accepts dev bypass token in non-production when secret key is absent and fails closed in production', async () => {
    const devOk = await verifyTurnstileToken({
      token: DEV_TURNSTILE_BYPASS_TOKEN,
      env: { NODE_ENV: 'test' },
    });
    expect(devOk).toEqual({ ok: true, mode: 'dev_bypass' });

    const devInvalid = await verifyTurnstileToken({
      token: 'random-token',
      env: { NODE_ENV: 'development' },
    });
    expect(devInvalid.ok).toBe(false);
    if (!devInvalid.ok) {
      expect(devInvalid.reason).toBe('rejected');
    }

    const prodFailClosed = await verifyTurnstileToken({
      token: DEV_TURNSTILE_BYPASS_TOKEN,
      env: { NODE_ENV: 'production' },
    });
    expect(prodFailClosed.ok).toBe(false);
    if (!prodFailClosed.ok) {
      expect(prodFailClosed.reason).toBe('not_configured');
    }
  });

  it('calls Cloudflare siteverify with secret + token when TURNSTILE_SECRET_KEY is configured', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const verified = await verifyTurnstileToken({
      token: 'cf-live-token',
      remoteIp: '203.0.113.20',
      env: { NODE_ENV: 'production', TURNSTILE_SECRET_KEY: 'secret-cf-key' },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(verified).toEqual({ ok: true, mode: 'cloudflare' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(String(init.body)).toContain('secret=secret-cf-key');
    expect(String(init.body)).toContain('response=cf-live-token');
    expect(String(init.body)).toContain('remoteip=203.0.113.20');

    const failFetch = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const rejected = await verifyTurnstileToken({
      token: 'bad-token',
      env: { NODE_ENV: 'production', TURNSTILE_SECRET_KEY: 'secret-cf-key' },
      fetchImpl: failFetch as unknown as typeof fetch,
    });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.reason).toBe('rejected');
    }
  });
});
