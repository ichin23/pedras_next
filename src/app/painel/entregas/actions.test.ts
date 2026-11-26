// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireApprovedCompany,
  mockRpc,
  mockRevalidatePath,
  MockAuthGuardError,
} = vi.hoisted(() => ({
  mockRequireApprovedCompany: vi.fn(),
  mockRpc: vi.fn(),
  mockRevalidatePath: vi.fn(),
  MockAuthGuardError: class AuthGuardError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'AuthGuardError';
    }
  },
}));

vi.mock('server-only', () => ({}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('@/lib/auth/session', () => ({
  AuthGuardError: MockAuthGuardError,
  requireApprovedCompany: mockRequireApprovedCompany,
}));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({ rpc: mockRpc }),
}));

import { cancelReadyForClaimAction, markReadyForClaimAction } from './actions';

const CERT_UUID = '20000000-0000-4000-8000-000000000011';
const IDEMP_UUID = '30000000-0000-4000-8000-000000000099';

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireApprovedCompany.mockResolvedValue({
    user: { id: 'u1', email: 'loja@pedras.test' },
    company: { id: 'co-loja', role: 'loja', status: 'approved' },
    isPlatformAdmin: false,
  });
});

describe('/painel/entregas actions', () => {
  it('blocks unapproved or disallowed roles (mineradora/importadora) before hitting RPC', async () => {
    mockRequireApprovedCompany.mockRejectedValueOnce(new MockAuthGuardError('suspended'));
    const denied = await markReadyForClaimAction({
      certificateId: CERT_UUID,
      idempotencyKey: IDEMP_UUID,
    });
    expect(denied.ok).toBe(false);
    expect(mockRpc).not.toHaveBeenCalled();

    mockRequireApprovedCompany.mockResolvedValueOnce({
      user: { id: 'u2', email: 'min@pedras.test' },
      company: { id: 'co-min', role: 'mineradora', status: 'approved' },
      isPlatformAdmin: false,
    });
    const wrongRole = await markReadyForClaimAction({
      certificateId: CERT_UUID,
      idempotencyKey: IDEMP_UUID,
    });
    expect(wrongRole.ok).toBe(false);
    expect(wrongRole.error).toMatch(/Beneficiamento, Distribuidora ou Loja/i);
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('calls mark_ready_for_claim and cancel_ready_for_claim RPCs and revalidates portal routes', async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        certificate_id: CERT_UUID,
        certificate_code: '1234567894',
        status: 'ready_for_claim',
        claim_ready_at: '2026-11-26T10:00:00Z',
        reissued: false,
        delivery_pin: '482910',
        idempotent_replay: false,
      },
      error: null,
    });

    const marked = await markReadyForClaimAction({
      certificateId: CERT_UUID,
      idempotencyKey: IDEMP_UUID,
    });
    expect(marked.ok).toBe(true);
    expect(marked.deliveryPin).toBe('482910');
    expect(mockRpc).toHaveBeenCalledWith('mark_ready_for_claim', {
      p_certificate_id: CERT_UUID,
      p_idempotency_key: IDEMP_UUID,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel/entregas');

    mockRpc.mockResolvedValueOnce({
      data: {
        certificate_id: CERT_UUID,
        certificate_code: '1234567894',
        status: 'active',
        idempotent_replay: false,
      },
      error: null,
    });

    const cancelled = await cancelReadyForClaimAction({
      certificateId: CERT_UUID,
      idempotencyKey: IDEMP_UUID,
    });
    expect(cancelled.ok).toBe(true);
    expect(cancelled.status).toBe('active');
    expect(mockRpc).toHaveBeenCalledWith('cancel_ready_for_claim', {
      p_certificate_id: CERT_UUID,
      p_idempotency_key: IDEMP_UUID,
    });
  });
});
