// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequirePlatformAdmin,
  mockCreateServerSupabaseClient,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockRequirePlatformAdmin: vi.fn(),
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
    requirePlatformAdmin: mockRequirePlatformAdmin,
  };
});

import { AuthGuardError } from '@/lib/auth/session';
import {
  reviewCompanyAction,
  toggleCompanySuspensionAction,
  toggleSuspensionWarningAction,
} from './actions';

const VALID_COMPANY_ID = '10000000-0000-4000-8000-000000000002';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Central Admin Server Actions (src/app/admin/empresas/actions.ts)', () => {
  it('denies non-admin callers via requirePlatformAdmin without touching RPCs', async () => {
    mockRequirePlatformAdmin.mockRejectedValue(
      new AuthGuardError('NOT_ADMIN', 'Acesso restrito.', 403),
    );

    const reviewResult = await reviewCompanyAction({
      companyId: VALID_COMPANY_ID,
      decision: 'approve',
      assignedRole: 'mineradora',
    });

    const suspendResult = await toggleCompanySuspensionAction({
      companyId: VALID_COMPANY_ID,
      action: 'suspend',
      reason: 'Auditoria pendente de documentação.',
    });

    expect(reviewResult).toEqual({
      ok: false,
      error: 'Acesso restrito à Autoridade Certificadora.',
    });
    expect(suspendResult).toEqual({
      ok: false,
      error: 'Acesso restrito à Autoridade Certificadora.',
    });
    expect(mockRequirePlatformAdmin).toHaveBeenCalledWith({ redirectOnDenied: false });
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
  });

  it('approves pending company with immutable assignedRole via admin_review_company RPC', async () => {
    mockRequirePlatformAdmin.mockResolvedValue({ isPlatformAdmin: true });
    const rpc = vi.fn().mockResolvedValue({ data: { status: 'approved' }, error: null });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const missingRole = await reviewCompanyAction({
      companyId: VALID_COMPANY_ID,
      decision: 'approve',
    });
    expect(missingRole.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();

    const approved = await reviewCompanyAction({
      companyId: VALID_COMPANY_ID,
      decision: 'approve',
      assignedRole: 'beneficiamento',
    });

    expect(approved).toEqual({
      ok: true,
      message: 'Empresa aprovada com papel oficial imutável.',
    });
    expect(rpc).toHaveBeenCalledWith('admin_review_company', {
      p_company_id: VALID_COMPANY_ID,
      p_decision: 'approve',
      p_assigned_role: 'beneficiamento',
      p_reason: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/empresas');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('rejects blank or short reasons before calling RPC and forwards valid rejection reason', async () => {
    mockRequirePlatformAdmin.mockResolvedValue({ isPlatformAdmin: true });
    const rpc = vi.fn().mockResolvedValue({ data: { status: 'rejected' }, error: null });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    for (const badReason of [undefined, '', '   ', 'nao']) {
      const invalid = await reviewCompanyAction({
        companyId: VALID_COMPANY_ID,
        decision: 'reject',
        reason: badReason,
      });
      expect(invalid.ok).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
    }

    const rejected = await reviewCompanyAction({
      companyId: VALID_COMPANY_ID,
      decision: 'reject',
      reason: '  Alvará ANM vencido no protocolo.  ',
    });

    expect(rejected.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith('admin_review_company', {
      p_company_id: VALID_COMPANY_ID,
      p_decision: 'reject',
      p_assigned_role: null,
      p_reason: 'Alvará ANM vencido no protocolo.',
    });
  });

  it('enforces mandatory non-empty reason on suspend and executes reactivate via admin_set_company_suspension RPC', async () => {
    mockRequirePlatformAdmin.mockResolvedValue({ isPlatformAdmin: true });
    const rpc = vi.fn().mockResolvedValue({ data: { status: 'suspended' }, error: null });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    for (const badReason of [undefined, '', '    ', 'curt']) {
      const invalid = await toggleCompanySuspensionAction({
        companyId: VALID_COMPANY_ID,
        action: 'suspend',
        reason: badReason,
      });
      expect(invalid.ok).toBe(false);
      expect(rpc).not.toHaveBeenCalled();
    }

    const suspended = await toggleCompanySuspensionAction({
      companyId: VALID_COMPANY_ID,
      action: 'suspend',
      reason: '  Divergência de saldo detectada em fiscalização.  ',
    });

    expect(suspended.ok).toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(1, 'admin_set_company_suspension', {
      p_company_id: VALID_COMPANY_ID,
      p_action: 'suspend',
      p_reason: 'Divergência de saldo detectada em fiscalização.',
    });

    const reactivated = await toggleCompanySuspensionAction({
      companyId: VALID_COMPANY_ID,
      action: 'reactivate',
    });

    expect(reactivated.ok).toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(2, 'admin_set_company_suspension', {
      p_company_id: VALID_COMPANY_ID,
      p_action: 'reactivate',
      p_reason: null,
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/empresas');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
  });

  it('gates toggleSuspensionWarningAction by admin, validates note, calls admin_set_suspension_warning, maps errors, and revalidates /verificar', async () => {
    mockRequirePlatformAdmin.mockRejectedValueOnce(
      new AuthGuardError('NOT_ADMIN', 'Acesso restrito.', 403),
    );
    const denied = await toggleSuspensionWarningAction({
      companyId: VALID_COMPANY_ID,
      enabled: true,
      note: 'Aviso público válido',
    });
    expect(denied).toEqual({
      ok: false,
      error: 'Acesso restrito à Autoridade Certificadora.',
    });
    expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();

    mockRequirePlatformAdmin.mockResolvedValue({ isPlatformAdmin: true });
    const rpc = vi.fn().mockResolvedValue({ data: { public_suspension_warning: true }, error: null });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });

    const shortNote = await toggleSuspensionWarningAction({
      companyId: VALID_COMPANY_ID,
      enabled: true,
      note: 'abc',
    });
    expect(shortNote.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();

    const enabledRes = await toggleSuspensionWarningAction({
      companyId: VALID_COMPANY_ID,
      enabled: true,
      note: '  Lote sob auditoria de origem.  ',
    });
    expect(enabledRes.ok).toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(1, 'admin_set_suspension_warning', {
      p_company_id: VALID_COMPANY_ID,
      p_enabled: true,
      p_note: 'Lote sob auditoria de origem.',
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/empresas');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/verificar');

    const disabledRes = await toggleSuspensionWarningAction({
      companyId: VALID_COMPANY_ID,
      enabled: false,
    });
    expect(disabledRes.ok).toBe(true);
    expect(rpc).toHaveBeenNthCalledWith(2, 'admin_set_suspension_warning', {
      p_company_id: VALID_COMPANY_ID,
      p_enabled: false,
      p_note: null,
    });

    vi.clearAllMocks();
    mockRequirePlatformAdmin.mockResolvedValue({ isPlatformAdmin: true });
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0001' } });
    mockCreateServerSupabaseClient.mockResolvedValue({ rpc });
    const p0001Res = await toggleSuspensionWarningAction({
      companyId: VALID_COMPANY_ID,
      enabled: true,
      note: 'Empresa não suspensa',
    });
    expect(p0001Res).toEqual({
      ok: false,
      error: 'Somente empresas suspensas podem receber alerta público retroativo.',
    });
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});
