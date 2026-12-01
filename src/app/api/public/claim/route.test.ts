// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const {
  mockCheckPublicClaimRateLimit,
  mockExtractClientIp,
  mockVerifyTurnstileToken,
  mockRpc,
  mockCreateAdminSupabaseClient,
} = vi.hoisted(() => ({
  mockCheckPublicClaimRateLimit: vi.fn(),
  mockExtractClientIp: vi.fn(() => '203.0.113.10'),
  mockVerifyTurnstileToken: vi.fn(),
  mockRpc: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
}));

vi.mock('@/lib/security/rate-limit', () => ({
  extractClientIp: mockExtractClientIp,
  checkPublicClaimRateLimit: mockCheckPublicClaimRateLimit,
}));

vi.mock('@/lib/security/turnstile', () => ({
  TURNSTILE_ACTIONS: {
    consumerClaim: 'consumer_claim',
    companySignup: 'company_signup',
    portalLogin: 'portal_login',
  },
  verifyTurnstileToken: mockVerifyTurnstileToken,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
}));

import { POST, dynamic } from './route';

const VALID_CODE = appendDammCheckDigit('739104825');
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

function makeJsonRequest(body: unknown): Request {
  return new Request('http://localhost:3000/api/public/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckPublicClaimRateLimit.mockResolvedValue({
    allowed: true,
    limit: 10,
    remaining: 9,
    resetAtMs: Date.now() + 60_000,
    retryAfterSeconds: 0,
    source: 'memory',
  });
  mockVerifyTurnstileToken.mockResolvedValue({ ok: true, mode: 'dev_bypass' });
  mockCreateAdminSupabaseClient.mockReturnValue({ rpc: mockRpc });
});

describe('POST /api/public/claim', () => {
  it('enforces dynamic = force-dynamic and 429 rate limits before hitting Supabase', async () => {
    expect(dynamic).toBe('force-dynamic');
    mockCheckPublicClaimRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 10,
      remaining: 0,
      resetAtMs: Date.now() + 30_000,
      retryAfterSeconds: 30,
      source: 'memory',
    });

    const res = await POST(
      makeJsonRequest({ code: VALID_CODE, pin: '123456', turnstileToken: 'dev-turnstile-ok' }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mockVerifyTurnstileToken).not.toHaveBeenCalled();
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it('rejects invalid Damm code (400) and failed Turnstile (403) before calling claim RPC', async () => {
    const badCode = await POST(
      makeJsonRequest({ code: INVALID_CODE, pin: '123456', turnstileToken: 'dev-turnstile-ok' }),
    );
    expect(badCode.status).toBe(400);
    expect(mockVerifyTurnstileToken).not.toHaveBeenCalled();

    mockVerifyTurnstileToken.mockResolvedValueOnce({
      ok: false,
      reason: 'rejected',
      error: 'Verificação Turnstile recusada.',
    });
    const badTurnstile = await POST(
      makeJsonRequest({ code: VALID_CODE, pin: '123456', turnstileToken: 'invalid-tok' }),
    );
    expect(badTurnstile.status).toBe(403);
    expect(mockVerifyTurnstileToken).toHaveBeenCalledWith({
      token: 'invalid-tok',
      expectedAction: 'consumer_claim',
      remoteIp: '203.0.113.10',
    });
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it('accepts cf-turnstile-response as an alias for turnstileToken', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: 'invalid_pin', certificate_code: VALID_CODE },
      error: null,
    });

    const res = await POST(
      makeJsonRequest({
        code: VALID_CODE,
        pin: '123456',
        'cf-turnstile-response': 'cf-alias-token',
      }),
    );

    expect(res.status).toBe(400);
    expect(mockVerifyTurnstileToken).toHaveBeenCalledWith({
      token: 'cf-alias-token',
      expectedAction: 'consumer_claim',
      remoteIp: '203.0.113.10',
    });
  });

  it('maps invalid_pin (400), already_claimed (409), and successful claim + lookup refresh (200)', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { ok: false, reason: 'invalid_pin', certificate_code: VALID_CODE },
      error: null,
    });
    const wrongPin = await POST(
      makeJsonRequest({ code: VALID_CODE, pin: '999999', turnstileToken: 'dev-turnstile-ok' }),
    );
    expect(wrongPin.status).toBe(400);
    expect(mockRpc).toHaveBeenCalledWith('claim_certificate_public', {
      p_code: VALID_CODE,
      p_pin: '999999',
    });

    mockRpc.mockResolvedValueOnce({
      data: {
        ok: false,
        reason: 'already_claimed',
        certificate_code: VALID_CODE,
        claimed_at: '2026-11-26T10:00:00Z',
      },
      error: null,
    });
    const duplicate = await POST(
      makeJsonRequest({ code: VALID_CODE, pin: '123456', turnstileToken: 'dev-turnstile-ok' }),
    );
    expect(duplicate.status).toBe(409);

    mockRpc
      .mockResolvedValueOnce({
        data: {
          ok: true,
          reason: 'claimed',
          certificate_id: 'c1',
          certificate_code: VALID_CODE,
          claimed_at: '2026-11-26T12:00:00Z',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          found: true,
          certificate: {
            id: 'c1',
            certificate_code: VALID_CODE,
            parent_id: 'r1',
            root_id: 'r1',
            depth: 1,
            current_stage: 'consumidor_final',
            status: 'claimed',
            initial_weight_kg: 400,
            allocated_weight_kg: 0,
            waste_weight_kg: 0,
            area_m2: null,
            thickness_mm: null,
            dimensions_cm: null,
            piece_count: null,
            stone_variety: 'Pedra São Thomé Branca',
            quarry_lot_ref: null,
            created_at: '2026-11-25T10:00:00Z',
            updated_at: '2026-11-26T12:00:00Z',
          },
          origin_company: {
            id: 'min-1',
            trade_name: 'Mineradora Real',
            role: 'mineradora',
            municipality: 'São Thomé das Letras',
            state_uf: 'MG',
            status: 'approved',
          },
          current_custodian: {
            id: 'loja-1',
            trade_name: 'Loja Nobre',
            role: 'loja',
            municipality: 'São Paulo',
            state_uf: 'SP',
            status: 'approved',
          },
          root_certificate: null,
          parent_certificate: null,
          ancestors: [],
          direct_children_count: 0,
          direct_children: [],
          pending_transfer: null,
          timeline: [],
          skipped_stages: ['importadora', 'distribuidora'],
          is_direct_domestic_sale: true,
          retroactive_warnings: [],
          claim_info: {
            is_claimed: true,
            is_ready_for_claim: false,
            claim_ready_at: '2026-11-26T11:00:00Z',
            claimed_at: '2026-11-26T12:00:00Z',
            seller_company: null,
          },
        },
        error: null,
      });

    const okRes = await POST(
      makeJsonRequest({ code: VALID_CODE, pin: '123456', turnstileToken: 'dev-turnstile-ok' }),
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('cache-control')).toBe('no-store');
    const okJson = (await okRes.json()) as {
      ok: boolean;
      claimed_at: string;
      lookup: { claim_info: { is_claimed: boolean } } | null;
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.claimed_at).toBe('2026-11-26T12:00:00Z');
    expect(okJson.lookup?.claim_info.is_claimed).toBe(true);
  });
});
