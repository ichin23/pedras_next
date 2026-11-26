// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const {
  mockCheckPublicPdfRateLimit,
  mockExtractClientIp,
  mockRpc,
  mockCreateAdminSupabaseClient,
} = vi.hoisted(() => ({
  mockCheckPublicPdfRateLimit: vi.fn(),
  mockExtractClientIp: vi.fn(() => '203.0.113.10'),
  mockRpc: vi.fn(),
  mockCreateAdminSupabaseClient: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('@/lib/security/rate-limit', () => ({
  extractClientIp: mockExtractClientIp,
  checkPublicPdfRateLimit: mockCheckPublicPdfRateLimit,
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminSupabaseClient: mockCreateAdminSupabaseClient,
}));

import { GET, dynamic } from './route';

const VALID_CODE = appendDammCheckDigit('739104825');
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

beforeEach(() => {
  vi.clearAllMocks();
  mockCheckPublicPdfRateLimit.mockResolvedValue({
    allowed: true,
    limit: 30,
    remaining: 29,
    resetAtMs: Date.now() + 60_000,
    retryAfterSeconds: 0,
    source: 'memory',
  });
  mockCreateAdminSupabaseClient.mockReturnValue({ rpc: mockRpc });
});

describe('GET /api/public/certificate-pdf/[code]', () => {
  it('enforces dynamic = force-dynamic, 429 rate limits, and 400 Damm pre-check', async () => {
    expect(dynamic).toBe('force-dynamic');
    mockCheckPublicPdfRateLimit.mockResolvedValueOnce({
      allowed: false,
      limit: 30,
      remaining: 0,
      resetAtMs: Date.now() + 20_000,
      retryAfterSeconds: 20,
      source: 'memory',
    });

    const limited = await GET(
      new Request(`http://localhost:3000/api/public/certificate-pdf/${VALID_CODE}`),
      { params: Promise.resolve({ code: VALID_CODE }) },
    );
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('20');
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();

    const invalid = await GET(
      new Request(`http://localhost:3000/api/public/certificate-pdf/${INVALID_CODE}`),
      { params: Promise.resolve({ code: INVALID_CODE }) },
    );
    expect(invalid.status).toBe(400);
    expect(mockCreateAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it('returns 404 when absent and returns downloadable application/pdf bytes when found', async () => {
    mockRpc.mockResolvedValueOnce({
      data: { found: false, reason: 'not_found', certificate_code: VALID_CODE },
      error: null,
    });
    const missing = await GET(
      new Request(`http://localhost:3000/api/public/certificate-pdf/${VALID_CODE}`),
      { params: Promise.resolve({ code: VALID_CODE }) },
    );
    expect(missing.status).toBe(404);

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
          status: 'ready_for_claim',
          initial_weight_kg: 400,
          allocated_weight_kg: 0,
          waste_weight_kg: 0,
          area_m2: 8.5,
          thickness_mm: 18,
          dimensions_cm: '50x50',
          piece_count: 20,
          stone_variety: 'Pedra São Thomé Branca',
          quarry_lot_ref: 'Frente Norte',
          created_at: '2026-11-25T10:00:00Z',
          updated_at: '2026-11-26T10:00:00Z',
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
          is_claimed: false,
          is_ready_for_claim: true,
          claim_ready_at: '2026-11-26T10:00:00Z',
          claimed_at: null,
          seller_company: null,
        },
      },
      error: null,
    });

    const okRes = await GET(
      new Request(`http://localhost:3000/api/public/certificate-pdf/${VALID_CODE}`),
      { params: Promise.resolve({ code: VALID_CODE }) },
    );

    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('content-type')).toBe('application/pdf');
    expect(okRes.headers.get('content-disposition')).toBe(
      `attachment; filename="certificado-origem-${VALID_CODE}.pdf"`,
    );
    expect(okRes.headers.get('cache-control')).toBe('no-store');

    const bytes = new Uint8Array(await okRes.arrayBuffer());
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
