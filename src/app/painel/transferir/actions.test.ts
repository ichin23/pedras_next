// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
import {
  cancelTransferAction,
  confirmTransferAction,
  initiateTransferAction,
  rejectTransferAction,
} from './actions';

const VALID_CERT_ID = '30000000-0000-4000-8000-000000000020';
const VALID_BENEFICIAMENTO_ID = '10000000-0000-4000-8000-000000000021';
const VALID_TRANSFER_ID = '40000000-0000-4000-8000-000000000022';
const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000023';

function buildApprovedContext(role: 'mineradora' | 'beneficiamento' = 'mineradora') {
  return {
    user: { id: 'user-1', email: `${role}@pedrasaothome.local` },
    isPlatformAdmin: false,
    company: {
      id: '10000000-0000-4000-8000-000000000001',
      cnpj: '11222333000181',
      legalName: 'Empresa Teste Ltda',
      tradeName: 'Empresa Teste',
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('First-hop transfer Server Actions (src/app/painel/transferir/actions.ts)', () => {
  it('blocks all 4 transfer actions on AuthGuardError without calling Supabase', async () => {
    mockRequireApprovedCompany.mockRejectedValue(
      new AuthGuardError('COMPANY_NOT_APPROVED', 'Empresa suspensa.', 403),
    );

    const results = await Promise.all([
      initiateTransferAction({
        certificateId: VALID_CERT_ID,
        toCompanyId: VALID_BENEFICIAMENTO_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }),
      cancelTransferAction({
        transferId: VALID_TRANSFER_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }),
      confirmTransferAction({
        transferId: VALID_TRANSFER_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }),
      rejectTransferAction({
        transferId: VALID_TRANSFER_ID,
        reason: 'Lote com peso divergente.',
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }),
    ]);

    for (const res of results) {
      expect(res.ok).toBe(false);
      expect(res.error).toBeTruthy();
    }
    expect(mockRequireApprovedCompany).toHaveBeenCalledTimes(4);
    expect(mockRequireApprovedCompany).toHaveBeenCalledWith({ redirectOnDenied: false });
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('blocks invalid UUIDs and blank/short rejection reasons via Zod before calling RPC', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('mineradora'));

    const badInitiate = await initiateTransferAction({
      certificateId: 'bad-uuid',
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: 'bad-key',
    });
    expect(badInitiate.ok).toBe(false);
    expect(badInitiate.fieldErrors?.certificateId).toBeDefined();
    expect(badInitiate.fieldErrors?.idempotencyKey).toBeDefined();

    const badCancel = await cancelTransferAction({
      transferId: 'bad-uuid',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(badCancel.ok).toBe(false);
    expect(badCancel.fieldErrors?.transferId).toBeDefined();

    const badConfirm = await confirmTransferAction({
      transferId: VALID_TRANSFER_ID,
      idempotencyKey: 'bad-key',
    });
    expect(badConfirm.ok).toBe(false);
    expect(badConfirm.fieldErrors?.idempotencyKey).toBeDefined();

    for (const shortReason of ['', '   ', 'nao']) {
      const badReject = await rejectTransferAction({
        transferId: VALID_TRANSFER_ID,
        reason: shortReason,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      });
      expect(badReject.ok).toBe(false);
      expect(badReject.fieldErrors?.reason).toBeDefined();
    }

    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('invokes initiate_transfer RPC, forwards idempotentReplay, revalidates paths, and maps stage/duplicate errors', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('mineradora'));
    const rpc = vi.fn().mockResolvedValue({
      data: {
        transfer_id: VALID_TRANSFER_ID,
        certificate_id: VALID_CERT_ID,
        certificate_code: '6350676288',
        status: 'pending',
        from_stage: 'mineradora',
        to_stage: 'beneficiamento',
        idempotent_replay: false,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const initiated = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
      notes: '  Remessa matinal para serragem  ',
    });

    expect(rpc).toHaveBeenCalledWith('initiate_transfer', {
      p_certificate_id: VALID_CERT_ID,
      p_to_company_id: VALID_BENEFICIAMENTO_ID,
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
      p_notes: 'Remessa matinal para serragem',
    });
    expect(initiated).toMatchObject({
      ok: true,
      transferId: VALID_TRANSFER_ID,
      idempotentReplay: false,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/transferir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/desdobrar');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/emitir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
    expect(mockRevalidatePath).toHaveBeenCalledTimes(4);

    vi.clearAllMocks();
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('mineradora'));

    const rpcStageErr = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'invalid stage transition: mineradora first hop must target approved beneficiamento',
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcStageErr });
    const stageRejected = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(stageRejected).toEqual({
      ok: false,
      error:
        'Transferência bloqueada: Mineradora só pode enviar blocos brutos para Beneficiamento aprovado.',
    });

    const rpcUnapprovedErr = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'recipient company is not approved',
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcUnapprovedErr });
    const unapprovedRejected = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(unapprovedRejected).toEqual({
      ok: false,
      error: 'A empresa destinatária não está com status Aprovada.',
    });

    const rpcDuplicateErr = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "uq_transfers_one_pending_per_cert"',
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcDuplicateErr });
    const duplicateRejected = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(duplicateRejected).toEqual({
      ok: false,
      error: 'Este certificado já possui uma transferência pendente ativa.',
    });

    const rpcRawBlockErr = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'beneficiamento must split raw parent block into child certificates before downstream transfer',
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcRawBlockErr });
    const rawBlockRejected = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(rawBlockRejected.ok).toBe(false);
    expect(rawBlockRejected.error).toMatch(/desdobrad|lotes filhos/i);

    const rpcBackwardErr = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'P0001',
        message: 'invalid stage transition from distribuidora to beneficiamento',
      },
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcBackwardErr });
    const backwardRejected = await initiateTransferAction({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_BENEFICIAMENTO_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(backwardRejected.ok).toBe(false);
    expect(backwardRejected.error).toMatch(/etapa|posteriores|inválida/i);
    expect(backwardRejected.error).not.toMatch(/Mineradora só pode/i);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('invokes cancel_transfer, confirm_transfer, and reject_transfer RPCs with exact args, replay flag, and revalidation', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('mineradora'));
    const rpcCancel = vi.fn().mockResolvedValue({
      data: {
        transfer_id: VALID_TRANSFER_ID,
        certificate_id: VALID_CERT_ID,
        certificate_code: '6350676288',
        status: 'cancelled',
        certificate_status: 'active',
        idempotent_replay: true,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcCancel });

    const cancelled = await cancelTransferAction({
      transferId: VALID_TRANSFER_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(rpcCancel).toHaveBeenCalledWith('cancel_transfer', {
      p_transfer_id: VALID_TRANSFER_ID,
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
    });
    expect(cancelled).toMatchObject({
      ok: true,
      transferId: VALID_TRANSFER_ID,
      idempotentReplay: true,
    });

    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('beneficiamento'));
    const rpcConfirm = vi.fn().mockResolvedValue({
      data: {
        transfer_id: VALID_TRANSFER_ID,
        certificate_id: VALID_CERT_ID,
        certificate_code: '6350676288',
        status: 'accepted',
        current_stage: 'beneficiamento',
        certificate_status: 'active',
        idempotent_replay: false,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcConfirm });

    const confirmed = await confirmTransferAction({
      transferId: VALID_TRANSFER_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(rpcConfirm).toHaveBeenCalledWith('confirm_transfer', {
      p_transfer_id: VALID_TRANSFER_ID,
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
    });
    expect(confirmed).toMatchObject({
      ok: true,
      transferId: VALID_TRANSFER_ID,
      idempotentReplay: false,
    });

    const rpcReject = vi.fn().mockResolvedValue({
      data: {
        transfer_id: VALID_TRANSFER_ID,
        certificate_id: VALID_CERT_ID,
        certificate_code: '6350676288',
        status: 'rejected',
        rejection_reason: 'Carimbo ilegível na entrega.',
        certificate_status: 'active',
        idempotent_replay: false,
      },
      error: null,
    });
    mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcReject });

    const rejected = await rejectTransferAction({
      transferId: VALID_TRANSFER_ID,
      reason: '  Carimbo ilegível na entrega.  ',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(rpcReject).toHaveBeenCalledWith('reject_transfer', {
      p_transfer_id: VALID_TRANSFER_ID,
      p_reason: 'Carimbo ilegível na entrega.',
      p_idempotency_key: VALID_IDEMPOTENCY_KEY,
    });
    expect(rejected).toMatchObject({
      ok: true,
      transferId: VALID_TRANSFER_ID,
      idempotentReplay: false,
    });

    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/transferir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/desdobrar');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/emitir');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
    expect(mockRevalidatePath).toHaveBeenCalledTimes(12);
  });

  it('maps 42501, P0002, P0001 pending conflict, and 22023 errors cleanly on transfer resolution', async () => {
    mockRequireApprovedCompany.mockResolvedValue(buildApprovedContext('beneficiamento'));

    const errors: Array<{ code: string; message: string; expected: RegExp }> = [
      {
        code: '42501',
        message: 'only designated recipient company can confirm transfer',
        expected: /não autorizada/i,
      },
      {
        code: 'P0002',
        message: 'transfer not found',
        expected: /não encontrados/i,
      },
      {
        code: 'P0001',
        message: 'transfer is not pending',
        expected: /estado elegível/i,
      },
      {
        code: '22023',
        message: 'rejection reason is required',
        expected: /Parâmetros inválidos|justificativa/i,
      },
    ];

    for (const item of errors) {
      const rpcErr = vi.fn().mockResolvedValue({
        data: null,
        error: { code: item.code, message: item.message },
      });
      mockCreateServerSupabaseClient.mockResolvedValueOnce({ rpc: rpcErr });

      const result = await rejectTransferAction({
        transferId: VALID_TRANSFER_ID,
        reason: 'Motivo válido para recusa.',
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      });

      expect(result.ok).toBe(false);
      expect(result.error).toMatch(item.expected);
    }

    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
