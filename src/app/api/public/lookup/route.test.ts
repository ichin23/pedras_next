// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const {
  mockCheckPublicLookupRateLimit,
  mockExtractClientIp,
  mockRpc,
  mockCreateAdminSupabaseClient,
} = vi.hoisted(() => ({
  mockCheckPublicLookupRateLimit: vi.fn(),
  mockExtractClientIp: vi.fn(() => '203.0.113.10'),
  mockRpc: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
}));

vi.mock('@/lib/security/rate-limit', () => ({
  extractClientIp: mockExtractClientIp,
  checkPublicLookupRateLimit: mockCheckPublicLookupRateLimit,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
}));

import { POST, dynamic } from './route';

const VALID_CODE = appendDammCheckDigit('739104825');
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

function makeJsonRequest(body: unknown): Request {
  return new Request('http://localhost:3000/api/public/lookup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckPublicLookupRateLimit.mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    resetAtMs: Date.now() + 60_000,
    retryAfterSeconds: 0,
    source: 'memory',
  });
  mockCreateAdminSupabaseClient.mockReturnValue({
    rpc: mockRpc,
  });
});

describe('POST /api/public/lookup', () => {
  it('exports dynamic = force-dynamic and returns 429 with Retry-After and no-store when rate limited', async () => {
    expect(dynamic).toBe('force-dynamic');
    mockCheckPublicLookupRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 30,
      remaining: 0,
      resetAtMs: Date.now() + 25_000,
      retryAfterSeconds: 25,
      source: 'upstash',
    });

    const response = await POST(makeJsonRequest({ code: VALID_CODE }));
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('25');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it('rejects malformed JSON and invalid Damm codes with 400 BEFORE touching Supabase', async () => {
    const badJsonRes = await POST(makeJsonRequest('{broken-json'));
    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.headers.get('cache-control')).toBe('no-store');
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();

    const badDammRes = await POST(makeJsonRequest({ code: INVALID_CODE }));
    expect(badDammRes.status).toBe(400);
    expect(badDammRes.headers.get('cache-control')).toBe('no-store');
    const json = (await badDammRes.json()) as { found: boolean; reason: string; error: string };
    expect(json.found).toBe(false);
    expect(json.reason).toBe('invalid_code');
    expect(json.error).toMatch(/Damm/i);
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it('returns 404 when lookup_certificate_public returns not_found and 503 on RPC/env failure', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { found: false, reason: 'not_found', certificate_code: VALID_CODE },
      error: null,
    });

    const notFoundRes = await POST(makeJsonRequest({ code: VALID_CODE }));
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.headers.get('cache-control')).toBe('no-store');
    expect(mockRpc).toHaveBeenCalledWith('lookup_certificate_public', { p_code: VALID_CODE });

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'connection refused' },
    });
    const rpcErrRes = await POST(makeJsonRequest({ code: VALID_CODE }));
    expect(rpcErrRes.status).toBe(503);
    expect(rpcErrRes.headers.get('cache-control')).toBe('no-store');

    mockCreateAdminSupabaseClient.mockImplementationOnce(() => {
      throw new Error('SUPABASE_SERVICE_ROLE_KEY missing');
    });
    const envErrRes = await POST(makeJsonRequest({ code: VALID_CODE }));
    expect(envErrRes.status).toBe(503);
    expect(envErrRes.headers.get('cache-control')).toBe('no-store');
  });

  it('returns 200 with sanitized provenance including retroactive_warnings and skipped_stages', async () => {
    const formatted = `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`;
    mockRpc.mockResolvedValueOnce({
      data: {
        found: true,
        certificate: {
          id: 'c1',
          certificate_code: VALID_CODE,
          parent_id: 'r1',
          root_id: 'r1',
          depth: 1,
          current_stage: 'loja',
          status: 'active',
          initial_weight_kg: 400,
          allocated_weight_kg: 0,
          waste_weight_kg: 0,
          area_m2: 7.5,
          thickness_mm: 20,
          dimensions_cm: '100x50x2',
          piece_count: 15,
          stone_variety: 'Pedra São Thomé Branca',
          quarry_lot_ref: 'Frente Norte',
          created_at: '2026-11-25T10:00:00Z',
          updated_at: '2026-11-25T12:00:00Z',
        },
        origin_company: {
          id: 'co-min',
          trade_name: 'Mineradora Jazida Real',
          role: 'mineradora',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          status: 'suspended',
        },
        current_custodian: {
          id: 'co-loja',
          trade_name: 'Loja Pedra Nobre',
          role: 'loja',
          municipality: 'São Paulo',
          state_uf: 'SP',
          status: 'approved',
        },
        root_certificate: {
          id: 'r1',
          certificate_code: appendDammCheckDigit('111111111'),
          parent_id: null,
          root_id: 'r1',
          depth: 0,
          current_stage: 'beneficiamento',
          status: 'partially_split',
          initial_weight_kg: 1000,
          allocated_weight_kg: 400,
          waste_weight_kg: 0,
          area_m2: null,
          thickness_mm: null,
          dimensions_cm: null,
          piece_count: null,
          stone_variety: 'Pedra São Thomé Branca',
          quarry_lot_ref: 'Frente Norte',
          created_at: '2026-11-25T08:00:00Z',
          updated_at: '2026-11-25T10:00:00Z',
        },
        parent_certificate: null,
        ancestors: [],
        direct_children_count: 0,
        direct_children: [],
        pending_transfer: null,
        timeline: [],
        skipped_stages: ['importadora', 'distribuidora'],
        is_direct_domestic_sale: true,
        retroactive_warnings: [
          {
            company_id: 'co-min',
            trade_name: 'Mineradora Jazida Real',
            role: 'mineradora',
            municipality: 'São Thomé das Letras',
            state_uf: 'MG',
            warning_note: 'Lote sob auditoria ambiental.',
            suspension_reason: 'Pendência cadastral',
            updated_at: '2026-11-25T14:00:00Z',
          },
        ],
      },
      error: null,
    });

    const response = await POST(makeJsonRequest({ code: formatted }));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(mockRpc).toHaveBeenCalledWith('lookup_certificate_public', { p_code: VALID_CODE });

    const body = (await response.json()) as {
      found: boolean;
      skipped_stages: string[];
      is_direct_domestic_sale: boolean;
      retroactive_warnings: Array<{ warning_note: string }>;
    };
    expect(body.found).toBe(true);
    expect(body.skipped_stages).toEqual(['importadora', 'distribuidora']);
    expect(body.is_direct_domestic_sale).toBe(true);
    expect(body.retroactive_warnings).toHaveLength(1);
    expect(body.retroactive_warnings[0]?.warning_note).toBe('Lote sob auditoria ambiental.');
  });
});
