// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CookieMethodsServer } from '@supabase/ssr';

const { mockCreateServerClient, mockGetClaims, mockGetSession } = vi.hoisted(() => ({
  mockCreateServerClient: vi.fn(),
  mockGetClaims: vi.fn(),
  mockGetSession: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: mockCreateServerClient,
}));

import { config, proxy } from './proxy';

function buildRequest(pathWithQuery: string, cookieHeader?: string): NextRequest {
  const headers = new Headers();
  if (cookieHeader) {
    headers.set('cookie', cookieHeader);
  }
  return new NextRequest(`http://localhost:3000${pathWithQuery}`, { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');

  mockCreateServerClient.mockImplementation(
    (
      _url: string,
      _anonKey: string,
      options: { cookies: CookieMethodsServer },
    ) => ({
      auth: {
        getClaims: async () => {
          return mockGetClaims(options.cookies);
        },
        getSession: mockGetSession,
      },
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('src/proxy.ts', () => {
  it('redirects unauthenticated /painel and /admin/empresas requests to /entrar?next=...', async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    const painelRes = await proxy(buildRequest('/painel'));
    expect(painelRes.status).toBe(307);
    expect(painelRes.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fpainel',
    );

    const adminRes = await proxy(buildRequest('/admin/empresas?status=pending'));
    expect(adminRes.status).toBe(307);
    expect(adminRes.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fadmin%2Fempresas%3Fstatus%3Dpending',
    );

    const entregasRes = await proxy(buildRequest('/painel/entregas'));
    expect(entregasRes.status).toBe(307);
    expect(entregasRes.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fpainel%2Fentregas',
    );

    expect(mockGetClaims).toHaveBeenCalledTimes(3);
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('allows unauthenticated public routes /, /entrar, /cadastro-empresa, /verificar, /verificar/[code], and public BFF APIs without redirecting', async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });

    for (const publicPath of [
      '/',
      '/entrar',
      '/cadastro-empresa',
      '/verificar',
      '/verificar/1234567894',
      '/api/public/lookup',
      '/api/public/claim',
      '/api/public/certificate-pdf/1234567894',
      '/api/ocr',
    ]) {
      const response = await proxy(buildRequest(publicPath));
      expect(response.status).toBe(200);
      expect(response.headers.get('location')).toBeNull();
    }

    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('allows authenticated requests with valid getClaims() and propagates refreshed cookies via setAll', async () => {
    mockGetClaims.mockImplementation(async (cookies: CookieMethodsServer) => {
      await cookies.setAll?.(
        [
          {
            name: 'sb-access-token',
            value: 'refreshed-jwt',
            options: { path: '/', httpOnly: true, sameSite: 'lax' },
          },
        ],
        {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
        },
      );
      return {
        data: {
          claims: {
            sub: '00000000-0000-4000-8000-000000000002',
            role: 'authenticated',
          },
        },
        error: null,
      };
    });

    const painelRes = await proxy(buildRequest('/painel', 'sb-access-token=stale-jwt'));
    expect(painelRes.status).toBe(200);
    expect(painelRes.headers.get('location')).toBeNull();
    expect(painelRes.cookies.get('sb-access-token')?.value).toBe('refreshed-jwt');
    expect(painelRes.headers.get('cache-control')).toContain('no-store');

    const adminRes = await proxy(buildRequest('/admin/empresas', 'sb-access-token=stale-jwt'));
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers.get('location')).toBeNull();
    expect(adminRes.cookies.get('sb-access-token')?.value).toBe('refreshed-jwt');
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('copies cleared/refreshed cookies onto redirect response when getClaims() rejects or returns error', async () => {
    mockGetClaims.mockImplementationOnce(async (cookies: CookieMethodsServer) => {
      await cookies.setAll?.(
        [
          {
            name: 'sb-access-token',
            value: '',
            options: { path: '/', maxAge: 0 },
          },
        ],
        { 'Cache-Control': 'private, no-store' },
      );
      return { data: null, error: new Error('Invalid JWT') };
    });

    const painelRes = await proxy(buildRequest('/painel'));
    expect(painelRes.status).toBe(307);
    expect(painelRes.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fpainel',
    );
    expect(painelRes.cookies.get('sb-access-token')?.value).toBe('');

    mockGetClaims.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const networkErrProtected = await proxy(buildRequest('/admin/empresas'));
    expect(networkErrProtected.status).toBe(307);
    expect(networkErrProtected.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fadmin%2Fempresas',
    );

    mockGetClaims.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const networkErrPublic = await proxy(buildRequest('/'));
    expect(networkErrPublic.status).toBe(200);
    expect(networkErrPublic.headers.get('location')).toBeNull();
  });

  it('fails closed on /painel and /admin when Supabase env is unconfigured without crashing /', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');

    const publicRes = await proxy(buildRequest('/'));
    expect(publicRes.status).toBe(200);

    const protectedRes = await proxy(buildRequest('/painel'));
    expect(protectedRes.status).toBe(307);
    expect(protectedRes.headers.get('location')).toBe(
      'http://localhost:3000/entrar?next=%2Fpainel',
    );
  });

  it('matches /painel and /admin/empresas while excluding _next/static, _next/image, favicon, and image assets', () => {
    expect(Array.isArray(config.matcher)).toBe(true);
    const pattern = config.matcher[0];
    const matcherRegex = new RegExp(`^${pattern}$`);

    expect(matcherRegex.test('/painel')).toBe(true);
    expect(matcherRegex.test('/admin/empresas')).toBe(true);
    expect(matcherRegex.test('/verificar')).toBe(true);
    expect(matcherRegex.test('/verificar/1234567894')).toBe(true);
    expect(matcherRegex.test('/api/public/lookup')).toBe(true);
    expect(matcherRegex.test('/api/ocr')).toBe(true);
    expect(matcherRegex.test('/')).toBe(true);

    expect(matcherRegex.test('/_next/static/chunks/main.js')).toBe(false);
    expect(matcherRegex.test('/_next/image')).toBe(false);
    expect(matcherRegex.test('/favicon.ico')).toBe(false);
    expect(matcherRegex.test('/assets/pedra.png')).toBe(false);
    expect(matcherRegex.test('/assets/logo.svg')).toBe(false);
  });
});
