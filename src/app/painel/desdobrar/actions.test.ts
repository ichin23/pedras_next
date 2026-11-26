// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireApprovedCompany,
  mockRequireApprovedCompanyRole,
  mockCreateServerSupabaseClient,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockRequireApprovedCompany: vi.fn(),
  mockRequireApprovedCompanyRole: vi.fn(),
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
    requireApprovedCompanyRole: mockRequireApprovedCompanyRole,
  };
});

import { AuthGuardError } from '@/lib/auth/session';
import {
  closeCertificateRemainderAction,
  getCertificateLineageAction,
  splitCertificateAction,
} from './actions';

const VALID_PARENT_ID = '30000000-0000-4000-8000-000000000001';
const VALID_CHILD_1_ID = '30000000-0000-4000-8000-000000000002';
const VALID_CHILD_2_ID = '30000000-0000-4000-8000-000000000003';
const VALID_SPLIT_BATCH_ID = '50000000-0000-4000-8000-000000000010';
const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000020';
const MINERADORA_ID = '10000000-0000-4000-8000-000000000001';
const BENEFICIAMENTO_ID = '10000000-0000-4000-8000-000000000002';

function buildApprovedContext(
  role: 'mineradora' | 'beneficiamento' | 'loja' = 'beneficiamento',
) {
  return {
    user: { id: 'user-1', email: `${role}@pedrasaothome.local` },
    isPlatformAdmin: false,
    company: {
      id: role === 'mineradora' ? MINERADORA_ID : BENEFICIAMENTO_ID,
      cnpj: '22333444000195',
      legalName: 'Beneficiamento São Thomé Ltda',
      tradeName: 'Serraria São Thomé',
      desiredRole: role,
      role,
      status: 'approved' as const,
      stateUf: 'MG',
      municipality: 'São Thomé das Letras',
      quarryRegistry: null,
      rejectionReason: null,
      suspensionReason: null,
      memberRole: 'owner',
      approvedAt: '2026-11-25T12:00:00Z',
      suspendedAt: null,
      reviewedAt: '2026-11-25T12:00:00Z',
    },
  };
}

const VALID_SPLIT_INPUT = {
  parentCertificateId: VALID_PARENT_ID,
  declaredWasteKg: '35',
  notes: '  Primeiro desdobramento do bloco bruto  ',
  idempotencyKey: VALID_IDEMPOTENCY_KEY,
  children: [
    {
      stoneVariety: '  Pedra São Thomé Branca — Chapa Serrada  ',
      weightKg: '265',
      areaM2: '5',
      thicknessMm: '20',
      dimensionsCm: '  100 x 50 x 2  ',
      pieceCount: '10',
      notes: '  Lote serrado A  ',
    },
    {
      stoneVariety: 'Pedra São Thomé Branca — Caco Irregular',
      weightKg: 200,
      areaM2: '',
      thicknessMm: null,
      dimensionsCm: '   ',
      pieceCount: null,
      notes: null,
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  delete process.env.CERT_CODE_LENGTH;
});

describe('/painel/desdobrar Server Actions (src/app/painel/desdobrar/actions.ts)', () => {
  it('blocks split, closeout, and lineage actions on AuthGuardError without calling Supabase', async () => {
    mockRequireApprovedCompanyRole.mockRejectedValue(
      new AuthGuardError('FORBIDDEN', 'Papel da empresa não autorizado para esta operação.', 403),
    );
    mockRequireApprovedCompany.mockRejectedValue(
      new AuthGuardError('COMPANY_NOT_APPROVED', 'Empresa sem aprovação ativa.', 403),
    );

    const splitDenied = await splitCertificateAction(VALID_SPLIT_INPUT);
    const closeDenied = await closeCertificateRemainderAction({
      parentCertificateId: VALID_PARENT_ID,
      reason: 'Aparas sem aproveitamento comercial.',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    const lineageDenied = await getCertificateLineageAction({
      certificateId: VALID_PARENT_ID,
    });

    expect(splitDenied.ok).toBe(false);
    expect(splitDenied.error).toMatch(/Beneficiamento|autorizad/i);
    expect(closeDenied.ok).toBe(false);
    expect(closeDenied.error).toMatch(/Beneficiamento|autorizad/i);
    expect(lineageDenied.ok).toBe(false);
    expect(lineageDenied.error).toMatch(/aprovação|permissão/i);

    expect(mockRequireApprovedCompanyRole).toHaveBeenCalledTimes(2);
    expect(mockRequireApprovedCompanyRole).toHaveBeenNthCalledWith(1, ['beneficiamento'], {
      redirectOnDenied: false,
    });
    expect(mockRequireApprovedCompanyRole).toHaveBeenNthCalledWith(2, ['beneficiamento'], {
      redirectOnDenied: false,
    });
    expect(mockRequireApprovedCompany).toHaveBeenCalledWith({ redirectOnDenied: false });
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('rejects invalid Zod payloads (empty children, impossible density, bad UUID, short reason) before calling RPC', async () => {
    mockRequireApprovedCompanyRole.mockResolvedValue(buildApprovedContext('beneficiamento'));
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('mineradora'));

    const emptyChildren = await splitCertificateAction({
      parentCertificateId: VALID_PARENT_ID,
      children: [],
      declaredWasteKg: 0,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(emptyChildren.ok).toBe(false);
    expect(emptyChildren.fieldErrors?.children).toBeDefined();

    const impossibleDensity = await splitCertificateAction({
      parentCertificateId: VALID_PARENT_ID,
      children: [
        {
          stoneVariety: 'Pedra São Thomé Branca — Calibrada',
          weightKg: 50,
          areaM2: 10,
          thicknessMm: 20,
        },
      ],
      declaredWasteKg: 0,
      idempotencyKey: 'not-a-uuid',
    });
    expect(impossibleDensity.ok).toBe(false);
    expect(impossibleDensity.fieldErrors?.idempotencyKey).toBeDefined();
    expect(impossibleDensity.fieldErrors?.children).toBeDefined();

    const shortCloseout = await closeCertificateRemainderAction({
      parentCertificateId: VALID_PARENT_ID,
      reason: 'abc',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(shortCloseout.ok).toBe(false);
    expect(shortCloseout.fieldErrors?.reason).toBeDefined();

    const badLineage = await getCertificateLineageAction({ certificateId: 'invalido' });
    expect(badLineage.ok).toBe(false);
    expect(badLineage.fieldErrors?.certificateId).toBeDefined();

    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('calls split_certificate with snake_case children and p_code_length, formats codes, forwards idempotentReplay, and revalidates 3 paths', async () => {
    mockRequireApprovedCompanyRole.mockResolvedValue(buildApprovedContext('beneficiamento'));
    const rpc = vi.fn().mockResolvedValue({
      data: {
        split_batch_id: VALID_SPLIT_BATCH_ID,
        parent_certificate_id: VALID_PARENT_ID,
        parent_certificate_code: '6350676288',
        parent_status: 'partially_split',
        initial_weight_kg: 1000,
        allocated_weight_kg: 465,
        waste_weight_kg: 35,
        remaining_weight_kg: 500,
        children: [
          {
            certificate_id: VALID_CHILD_1_ID,
            certificate_code: '1234567897',
            stone_variety: 'Pedra São Thomé Branca — Chapa Serrada',
            initial_weight_kg: 265,
            area_m2: 5,
            thickness_mm: 20,
            piece_count: 10,
            dimensions_cm: '100 x 50 x 2',
            depth: 1,
          },
          {
            certificate_id: VALID_CHILD_2_ID,
            certificate_code: '9876543210',
            stone_variety: 'Pedra São Thomé Branca — Caco Irregular',
            initial_weight_kg: 200,
            area_m2: null,
            thickness_mm: null,
            piece_count: null,
            dimensions_cm: null,
            depth: 1,
          },
        ],
        idempotent_replay: true,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const result = await splitCertificateAction(VALID_SPLIT_INPUT);

    expect(rpc).toHaveBeenCalledWith('split_certificate', {
      p_parent_certificate_id: VALID_PARENT_ID,
      p_children: [
        {
          stone_variety: 'Pedra São Thomé Branca — Chapa Serrada',
          weight_kg: 265,
          area_m2: 5,
          thickness_mm: 20,
          dimensions_cm: '100 x 50 x 2',
          piece_count: 10,
          notes: 'Lote serrado A',
        },
        {
          stone_variety: 'Pedra São Thomé Branca — Caco Irregular',
          weight_kg: 200,
          area_m2: null,
          thickness_mm: null,
          dimensions_cm: null,
          piece_count: null,
          notes: null,
        },
      ],
      p_declared_waste_kg: 35,
      p_notes: 'Primeiro desdobramento do bloco bruto',
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
      p_code_length: 10,
    });

    expect(result).toMatchObject({
      ok: true,
      split: {
        splitBatchId: VALID_SPLIT_BATCH_ID,
        parentCertificateId: VALID_PARENT_ID,
        parentCertificateCode: '6350676288',
        formattedParentCode: '635-067-6288',
        parentStatus: 'partially_split',
        initialWeightKg: 1000,
        allocatedWeightKg: 465,
        wasteWeightKg: 35,
        remainingWeightKg: 500,
        idempotentReplay: true,
        children: [
          {
            certificateId: VALID_CHILD_1_ID,
            certificateCode: '1234567897',
            formattedCode: '123-456-7897',
            stoneVariety: 'Pedra São Thomé Branca — Chapa Serrada',
            initialWeightKg: 265,
            areaM2: 5,
            thicknessMm: 20,
            pieceCount: 10,
            dimensionsCm: '100 x 50 x 2',
            depth: 1,
          },
          {
            certificateId: VALID_CHILD_2_ID,
            certificateCode: '9876543210',
            formattedCode: '987-654-3210',
            stoneVariety: 'Pedra São Thomé Branca — Caco Irregular',
            initialWeightKg: 200,
            areaM2: null,
            thicknessMm: null,
            pieceCount: null,
            dimensionsCm: null,
            depth: 1,
          },
        ],
      },
    });

    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/desdobrar');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/transferir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
    expect(mockRevalidatePath).toHaveBeenCalledTimes(3);
  });

  it('calls close_certificate_remainder, formats code, forwards idempotentReplay, and revalidates 3 paths', async () => {
    mockRequireApprovedCompanyRole.mockResolvedValue(buildApprovedContext('beneficiamento'));
    const rpc = vi.fn().mockResolvedValue({
      data: {
        certificate_id: VALID_PARENT_ID,
        certificate_code: '6350676288',
        status: 'split_exhausted',
        closed_weight_kg: 18.5,
        allocated_weight_kg: 946.5,
        waste_weight_kg: 53.5,
        remaining_weight_kg: 0,
        reason: 'Aparas finas sem valor comercial.',
        idempotent_replay: false,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const result = await closeCertificateRemainderAction({
      parentCertificateId: VALID_PARENT_ID,
      reason: '  Aparas finas sem valor comercial.  ',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });

    expect(rpc).toHaveBeenCalledWith('close_certificate_remainder', {
      p_parent_certificate_id: VALID_PARENT_ID,
      p_reason: 'Aparas finas sem valor comercial.',
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
    });
    expect(result).toMatchObject({
      ok: true,
      closeout: {
        certificateId: VALID_PARENT_ID,
        certificateCode: '6350676288',
        formattedCode: '635-067-6288',
        status: 'split_exhausted',
        closedWeightKg: 18.5,
        allocatedWeightKg: 946.5,
        wasteWeightKg: 53.5,
        remainingWeightKg: 0,
        reason: 'Aparas finas sem valor comercial.',
        idempotentReplay: false,
      },
    });

    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/desdobrar');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/transferir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
    expect(mockRevalidatePath).toHaveBeenCalledTimes(3);
  });

  it('parses get_certificate_lineage JSONB keys (root, ancestors, target, direct_children, descendants, companies) into CertificateLineageData', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('beneficiamento'));
    const rootNode = {
      id: VALID_PARENT_ID,
      certificate_code: '6350676288',
      parent_id: null,
      root_id: VALID_PARENT_ID,
      depth: 0,
      origin_company_id: MINERADORA_ID,
      issuer_company_id: MINERADORA_ID,
      current_custodian_company_id: BENEFICIAMENTO_ID,
      current_stage: 'beneficiamento',
      status: 'partially_split',
      initial_weight_kg: 1000,
      allocated_weight_kg: 465,
      waste_weight_kg: 35,
      area_m2: null,
      thickness_mm: null,
      dimensions_cm: '220 x 140 x 90',
      piece_count: null,
      stone_variety: 'Pedra São Thomé Branca',
      quarry_lot_ref: 'Frente Norte 01',
      created_at: '2026-11-25T10:00:00Z',
    };
    const childNode = {
      id: VALID_CHILD_1_ID,
      certificate_code: '1234567897',
      parent_id: VALID_PARENT_ID,
      root_id: VALID_PARENT_ID,
      depth: 1,
      origin_company_id: MINERADORA_ID,
      issuer_company_id: BENEFICIAMENTO_ID,
      current_custodian_company_id: BENEFICIAMENTO_ID,
      current_stage: 'beneficiamento',
      status: 'active',
      initial_weight_kg: 265,
      allocated_weight_kg: 0,
      waste_weight_kg: 0,
      area_m2: 5,
      thickness_mm: 20,
      dimensions_cm: '100 x 50 x 2',
      piece_count: 10,
      stone_variety: 'Pedra São Thomé Branca — Chapa Serrada',
      quarry_lot_ref: 'Frente Norte 01',
      created_at: '2026-11-25T14:00:00Z',
    };

    const rpc = vi.fn().mockResolvedValue({
      data: {
        root: rootNode,
        ancestors: [rootNode],
        target: childNode,
        direct_children: [],
        descendants: [],
        companies: {
          [MINERADORA_ID]: {
            id: MINERADORA_ID,
            trade_name: 'Mineradora Serra Branca',
            role: 'mineradora',
            municipality: 'São Thomé das Letras',
            state_uf: 'MG',
          },
          [BENEFICIAMENTO_ID]: {
            id: BENEFICIAMENTO_ID,
            trade_name: 'Serraria São Thomé',
            role: 'beneficiamento',
            municipality: 'São Thomé das Letras',
            state_uf: 'MG',
          },
        },
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const result = await getCertificateLineageAction({ certificateId: VALID_CHILD_1_ID });

    expect(rpc).toHaveBeenCalledWith('get_certificate_lineage', {
      p_certificate_id: VALID_CHILD_1_ID,
    });
    expect(result.ok).toBe(true);
    expect(result.lineage).toEqual({
      root: {
        id: VALID_PARENT_ID,
        certificateCode: '6350676288',
        formattedCode: '635-067-6288',
        parentId: null,
        rootId: VALID_PARENT_ID,
        depth: 0,
        originCompanyId: MINERADORA_ID,
        issuerCompanyId: MINERADORA_ID,
        currentCustodianCompanyId: BENEFICIAMENTO_ID,
        currentStage: 'beneficiamento',
        status: 'partially_split',
        initialWeightKg: 1000,
        allocatedWeightKg: 465,
        wasteWeightKg: 35,
        areaM2: null,
        thicknessMm: null,
        dimensionsCm: '220 x 140 x 90',
        pieceCount: null,
        stoneVariety: 'Pedra São Thomé Branca',
        quarryLotRef: 'Frente Norte 01',
        createdAt: '2026-11-25T10:00:00Z',
      },
      ancestors: [
        expect.objectContaining({
          id: VALID_PARENT_ID,
          formattedCode: '635-067-6288',
        }),
      ],
      target: {
        id: VALID_CHILD_1_ID,
        certificateCode: '1234567897',
        formattedCode: '123-456-7897',
        parentId: VALID_PARENT_ID,
        rootId: VALID_PARENT_ID,
        depth: 1,
        originCompanyId: MINERADORA_ID,
        issuerCompanyId: BENEFICIAMENTO_ID,
        currentCustodianCompanyId: BENEFICIAMENTO_ID,
        currentStage: 'beneficiamento',
        status: 'active',
        initialWeightKg: 265,
        allocatedWeightKg: 0,
        wasteWeightKg: 0,
        areaM2: 5,
        thicknessMm: 20,
        dimensionsCm: '100 x 50 x 2',
        pieceCount: 10,
        stoneVariety: 'Pedra São Thomé Branca — Chapa Serrada',
        quarryLotRef: 'Frente Norte 01',
        createdAt: '2026-11-25T14:00:00Z',
      },
      directChildren: [],
      descendants: [],
      companiesById: {
        [MINERADORA_ID]: {
          id: MINERADORA_ID,
          tradeName: 'Mineradora Serra Branca',
          role: 'mineradora',
          municipality: 'São Thomé das Letras',
          stateUf: 'MG',
        },
        [BENEFICIAMENTO_ID]: {
          id: BENEFICIAMENTO_ID,
          tradeName: 'Serraria São Thomé',
          role: 'beneficiamento',
          municipality: 'São Thomé das Letras',
          stateUf: 'MG',
        },
      },
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('maps SQLSTATE 42501, P0002, 22023, and P0001 (mass balance, density, depth) errors to deterministic pt-BR without revalidation', async () => {
    mockRequireApprovedCompanyRole.mockResolvedValue(buildApprovedContext('beneficiamento'));
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('beneficiamento'));

    const splitCases: Array<{ code: string; message: string; expected: RegExp }> = [
      {
        code: '42501',
        message: 'parent certificate is not in caller company custody',
        expected: /não autorizada|custódia/i,
      },
      {
        code: 'P0002',
        message: 'parent certificate not found',
        expected: /não encontrado/i,
      },
      {
        code: '22023',
        message: 'children array must contain between 1 and 50 items',
        expected: /Parâmetros inválidos/i,
      },
      {
        code: 'P0001',
        message: 'mass balance exceeded: allocated (900) + waste (200) exceeds initial weight (1000)',
        expected: /Saldo do bloco insuficiente|excede/i,
      },
      {
        code: 'P0001',
        message: 'implied density (1500 kg/m3) outside quartzite density yield bounds [2200.00, 3100.00]',
        expected: /Densidade|quartzito/i,
      },
      {
        code: 'P0001',
        message: 'maximum split depth (10) reached for certificate 6350676288',
        expected: /profundidade|10/i,
      },
    ];

    for (const item of splitCases) {
      mockCreateServerSupabaseClient.mockResolvedValueOnce({
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { code: item.code, message: item.message },
        }),
      });
      const res = await splitCertificateAction(VALID_SPLIT_INPUT);
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(item.expected);
    }

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: {
          code: 'P0001',
          message: 'certificate has no remaining unallocated weight to close',
        },
      }),
    });
    const noRemainder = await closeCertificateRemainderAction({
      parentCertificateId: VALID_PARENT_ID,
      reason: 'Encerramento sem saldo.',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(noRemainder.ok).toBe(false);
    expect(noRemainder.error).toMatch(/saldo residual/i);

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: '42501', message: 'not authorized to inspect certificate lineage' },
      }),
    });
    const lineageDenied = await getCertificateLineageAction({
      certificateId: VALID_PARENT_ID,
    });
    expect(lineageDenied.ok).toBe(false);
    expect(lineageDenied.error).toMatch(/não autorizada|permissão/i);

    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
