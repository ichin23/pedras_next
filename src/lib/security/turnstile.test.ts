// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  DEV_TURNSTILE_BYPASS_TOKEN,
  MAX_TURNSTILE_TOKEN_LENGTH,
  TURNSTILE_ACTIONS,
  resolveExpectedHostnames,
  verifyTurnstileToken,
} from './turnstile';

describe('resolveExpectedHostnames', () => {
  it('normalizes comma-separated hostnames and strips local hostnames in production', () => {
    const devHosts = resolveExpectedHostnames({
      NODE_ENV: 'development',
      TURNSTILE_HOSTNAMES: ' https://LocalHost:3000/ , 127.0.0.1 , pedrasnext.vercel.app ',
    });
    expect(Array.from(devHosts)).toEqual(['localhost', '127.0.0.1', 'pedrasnext.vercel.app']);

    const prodHosts = resolveExpectedHostnames({
      NODE_ENV: 'production',
      TURNSTILE_HOSTNAMES: 'localhost, 127.0.0.1, https://pedrasnext.vercel.app/',
    });
    expect(Array.from(prodHosts)).toEqual(['pedrasnext.vercel.app']);
  });
});

describe('verifyTurnstileToken', () => {
  it('rejects empty or oversized tokens before reading config or calling Cloudflare', async () => {
    const emptyRes = await verifyTurnstileToken({
      token: '   ',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: { NODE_ENV: 'test' },
    });
    expect(emptyRes.ok).toBe(false);
    if (!emptyRes.ok) {
      expect(emptyRes.reason).toBe('missing_token');
    }

    const tooLongRes = await verifyTurnstileToken({
      token: 'a'.repeat(MAX_TURNSTILE_TOKEN_LENGTH + 1),
      expectedAction: TURNSTILE_ACTIONS.portalLogin,
      env: { NODE_ENV: 'test' },
    });
    expect(tooLongRes.ok).toBe(false);
    if (!tooLongRes.ok) {
      expect(tooLongRes.reason).toBe('rejected');
    }
  });

  it('accepts dev bypass token in non-production when secret key is absent and fails closed in production', async () => {
    const devOk = await verifyTurnstileToken({
      token: DEV_TURNSTILE_BYPASS_TOKEN,
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: { NODE_ENV: 'test' },
    });
    expect(devOk).toEqual({ ok: true, mode: 'dev_bypass' });

    const devInvalid = await verifyTurnstileToken({
      token: 'random-token',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: { NODE_ENV: 'development' },
    });
    expect(devInvalid.ok).toBe(false);
    if (!devInvalid.ok) {
      expect(devInvalid.reason).toBe('rejected');
    }

    const prodFailClosed = await verifyTurnstileToken({
      token: DEV_TURNSTILE_BYPASS_TOKEN,
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: { NODE_ENV: 'production' },
    });
    expect(prodFailClosed.ok).toBe(false);
    if (!prodFailClosed.ok) {
      expect(prodFailClosed.reason).toBe('not_configured');
    }
  });

  it('fails closed when TURNSTILE_HOSTNAMES is empty or only localhost in production', async () => {
    const fetchMock = vi.fn();

    const missingHostnames = await verifyTurnstileToken({
      token: 'cf-live-token',
      expectedAction: TURNSTILE_ACTIONS.portalLogin,
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-cf-key',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(missingHostnames.ok).toBe(false);
    if (!missingHostnames.ok) {
      expect(missingHostnames.reason).toBe('not_configured');
    }

    const localhostInProd = await verifyTurnstileToken({
      token: 'cf-live-token',
      expectedAction: TURNSTILE_ACTIONS.portalLogin,
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-cf-key',
        TURNSTILE_HOSTNAMES: 'localhost,127.0.0.1',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(localhostInProd.ok).toBe(false);
    if (!localhostInProd.ok) {
      expect(localhostInProd.reason).toBe('not_configured');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requires success === true, matching action, and allowlisted hostname from Cloudflare siteverify', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: 'consumer_claim',
            hostname: 'pedrasnext.vercel.app',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: 'portal_login',
            hostname: 'pedrasnext.vercel.app',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            action: 'consumer_claim',
            hostname: 'evil.example.com',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            action: 'consumer_claim',
            hostname: 'pedrasnext.vercel.app',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

    const verified = await verifyTurnstileToken({
      token: 'cf-live-token',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      remoteIp: '203.0.113.20',
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET: 'secret-cf-fallback',
        TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(verified).toEqual({ ok: true, mode: 'cloudflare' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(String(init.body)).toContain('secret=secret-cf-fallback');
    expect(String(init.body)).toContain('response=cf-live-token');
    expect(String(init.body)).toContain('remoteip=203.0.113.20');

    const wrongAction = await verifyTurnstileToken({
      token: 'cf-live-token',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-cf-key',
        TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(wrongAction.ok).toBe(false);
    if (!wrongAction.ok) {
      expect(wrongAction.reason).toBe('rejected');
    }

    const wrongHostname = await verifyTurnstileToken({
      token: 'cf-live-token',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-cf-key',
        TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(wrongHostname.ok).toBe(false);
    if (!wrongHostname.ok) {
      expect(wrongHostname.reason).toBe('rejected');
    }

    const rejected = await verifyTurnstileToken({
      token: 'bad-token',
      expectedAction: TURNSTILE_ACTIONS.consumerClaim,
      env: {
        NODE_ENV: 'production',
        TURNSTILE_SECRET_KEY: 'secret-cf-key',
        TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.reason).toBe('rejected');
    }
  });

  it('maps HTTP 400 invalid-input-secret to not_configured and HTTP 500 to unavailable', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            'error-codes': ['invalid-input-secret'],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response('Internal Server Error', {
          status: 500,
          headers: { 'content-type': 'text/plain' },
        }),
      );

    try {
      const badSecret = await verifyTurnstileToken({
        token: 'cf-live-token',
        expectedAction: TURNSTILE_ACTIONS.portalLogin,
        env: {
          NODE_ENV: 'production',
          TURNSTILE_SECRET_KEY: 'wrong-key',
          TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
        },
        fetchImpl: fetchMock as unknown as typeof fetch,
      });
      expect(badSecret).toEqual({
        ok: false,
        reason: 'not_configured',
        error: 'Chave secreta Turnstile inválida ou mal configurada no servidor.',
      });

      const upstream500 = await verifyTurnstileToken({
        token: 'cf-live-token',
        expectedAction: TURNSTILE_ACTIONS.portalLogin,
        env: {
          NODE_ENV: 'production',
          TURNSTILE_SECRET_KEY: 'secret-cf-key',
          TURNSTILE_HOSTNAMES: 'pedrasnext.vercel.app',
        },
        fetchImpl: fetchMock as unknown as typeof fetch,
      });
      expect(upstream500).toEqual({
        ok: false,
        reason: 'unavailable',
        error: 'Não foi possível validar o desafio Turnstile agora. Tente novamente.',
      });

      expect(errorSpy).toHaveBeenCalledTimes(2);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
