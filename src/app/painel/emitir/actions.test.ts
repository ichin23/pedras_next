// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireApprovedCompany,
  mockCreateServerSupabaseClient,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockRequireApprovedCompany: vi.fn(),
  mockCreateServerSupabaseClient: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: mockCreateServerSupabaseClient,
}));

vi.mock('@/lib/auth/session', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/session')>(
    '@/lib/auth/session',
  );
  return {
    ...actual,
    requireApprovedCompany: mockRequireApprovedCompany,
  };
});

import { AuthGuardError } from '@/lib/auth/session';
import { mintOriginBlockAction } from './actions';

const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000010';
const VALID_CERT_ID = '30000000-0000-4000-8000-000000000011';

function buildApprovedCompanyContext(role: 'mineradora' | 'beneficiamento' | 'loja' = 'mineradora') {
  return {
    user: { id: 'user-1', email: 'mineradora@pedrasaothome.local' },
    isPlatformAdmin: false,
    company: {
      id: '10000000-0000-4000-8000-000000000001',
      cnpj: '11222333000181',
      legalName: 'Mineradora Serra Branca Ltda',
      tradeName: 'Serra Branca',
      desiredRole: role,
      role,
      status: 'approved' as const,
      stateUf: 'MG',
      municipality: 'São Thomé das Letras',
      quarryRegistry: 'ANM-001',
      rejectionReason: null,
      suspensionReason: null,
      memberRole: 'owner',
      approvedAt: '2026-11-25T12:00:00Z',
      suspendedAt: null,
      reviewedAt: '2026-11-25T12:00:00Z',
    },
  };
}

const VALID_INPUT = {
  stoneVariety: 'Pedra São Thomé Branca',
  quarryLotRef: 'Frente Leste Lote 04',
  initialWeightKg: '1500.25',
  areaM2: '12.5',
  dimensionsCm: '210 x 130 x 85',
  notes: 'Bloco recém-extraído',
  idempotencyKey: VALID_IDEMPOTENCY_KEY,
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  delete process.env.CERT_CODE_LENGTH;
});

describe('mintOriginBlockAction (src/app/painel/emitir/actions.ts)', () => {
  it('denies unauthenticated or unapproved callers via AuthGuardError without touching Supabase', async () => {
    mockRequireApprovedCompany.mockRejectedValue(
      new AuthGuardError('COMPANY_NOT_APPROVED', 'Empresa sem aprovação ativa.', 403),
    );

    const result = await mintOriginBlockAction(VALID_INPUT);

    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
    expect(mockRequireApprovedCompany).toHaveBeenCalledWith({ redirectOnDenied: false });
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('rejects approved non-mineradora companies without invoking RPC', async () => {
    for (const nonMinerRole of ['beneficiamento', 'loja'] as const) {
      vi.clearAllMocks();
      mockRequireApprovedCompany.mockResolvedValue(buildApprovedCompanyContext(nonMinerRole));

      const result = await mintOriginBlockAction(VALID_INPUT);

      expect(result.ok).toBe(false);
      expect(result.error).toMatch(/Mineradora/i);
      expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
    }
  });

  it('returns fieldErrors for invalid Zod payloads without invoking RPC', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedCompanyContext('mineradora'));

    const result = await mintOriginBlockAction({
      stoneVariety: 'A',
      quarryLotRef: '',
      initialWeightKg: 0,
      idempotencyKey: 'not-a-uuid',
    });

    expect(result.ok).toBe(false);
    expect(result.fieldErrors).toBeDefined();
    expect(result.fieldErrors?.stoneVariety?.length).toBeGreaterThan(0);
    expect(result.fieldErrors?.quarryLotRef?.length).toBeGreaterThan(0);
    expect(result.fieldErrors?.initialWeightKg?.length).toBeGreaterThan(0);
    expect(result.fieldErrors?.idempotencyKey?.length).toBeGreaterThan(0);
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('calls mint_origin_certificate RPC with getCertCodeLength(), formats code, propagates idempotentReplay, and revalidates paths', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedCompanyContext('mineradora'));
    const rpc = vi.fn().mockResolvedValue({
      data: {
        certificate_id: VALID_CERT_ID,
        certificate_code: '6350676288',
        root_id: VALID_CERT_ID,
        status: 'active',
        current_stage: 'mineradora',
        initial_weight_kg: 1500.25,
        idempotent_replay: true,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const result = await mintOriginBlockAction(VALID_INPUT);

    expect(rpc).toHaveBeenCalledWith('mint_origin_certificate', {
      p_stone_variety: 'Pedra São Thomé Branca',
      p_quarry_lot_ref: 'Frente Leste Lote 04',
      p_initial_weight_kg: 1500.25,
      p_area_m2: 12.5,
      p_dimensions_cm: '210 x 130 x 85',
      p_notes: 'Bloco recém-extraído',
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
      p_code_length: 10,
    });
    expect(result).toEqual({
      ok: true,
      certificate: {
        certificateId: VALID_CERT_ID,
        certificateCode: '6350676288',
        formattedCode: '635-067-6288',
        idempotentReplay: true,
      },
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/emitir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/transferir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('maps PostgreSQL SQLSTATE 42501 and 22023 errors to clean pt-BR messages', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedCompanyContext('mineradora'));

    const rpc42501 = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'approved mineradora company membership required' },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpc42501 });
    const denied = await mintOriginBlockAction(VALID_INPUT);
    expect(denied.ok).toBe(false);
    expect(denied.error).toMatch(/autorizada|Mineradora|aprovada/i);

    const rpc22023 = vi.fn().mockResolvedValue({
      data: null,
      error: { code: '22023', message: 'initial_weight_kg must be greater than zero' },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpc22023 });
    const invalidParam = await mintOriginBlockAction(VALID_INPUT);
    expect(invalidParam.ok).toBe(false);
    expect(invalidParam.error).toMatch(/inválidos/i);

    const rpcP0001 = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'P0001', message: 'sequence exhausted' },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcP0001 });
    const stateErr = await mintOriginBlockAction(VALID_INPUT);
    expect(stateErr.ok).toBe(false);
    expect(stateErr.error).toBeTruthy();

    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('forwards CERT_CODE_LENGTH=12 and formats 12-digit certificate codes as XXXX-XXXX-XXXX', async () => {
    process.env.CERT_CODE_LENGTH = '12';
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedCompanyContext('mineradora'));
    const rpc = vi.fn().mockResolvedValue({
      data: {
        certificate_id: VALID_CERT_ID,
        certificate_code: '635067628812',
        root_id: VALID_CERT_ID,
        status: 'active',
        current_stage: 'mineradora',
        initial_weight_kg: 1500.25,
        idempotent_replay: false,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const result = await mintOriginBlockAction({
      stoneVariety: 'Pedra São Thomé Amarela',
      quarryLotRef: 'Setor Sul 09',
      initialWeightKg: 980,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });

    expect(rpc).toHaveBeenCalledWith(
      'mint_origin_certificate',
      expect.objectContaining({
        p_code_length: 12,
        p_area_m2: null,
        p_dimensions_cm: null,
        p_notes: null,
      }),
    );
    expect(result).toEqual({
      ok: true,
      certificate: {
        certificateId: VALID_CERT_ID,
        certificateCode: '635067628812',
        formattedCode: '6350-6762-8812',
        idempotentReplay: false,
      },
    });
  });
});
