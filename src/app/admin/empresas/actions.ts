'use server';

import { revalidatePath } from 'next/cache';
import { AuthGuardError, requirePlatformAdmin } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  adminCompanySuspensionSchema,
  adminReviewCompanySchema,
  adminSuspensionWarningSchema,
} from '@/lib/validation/governance';
import type { CompanyRole } from '@/types/database.types';

export type AdminActionResult = {
  ok: boolean;
  message?: string;
  error?: string;
};

function isAuthGuardRejection(error: unknown): boolean {
  return (
    error instanceof AuthGuardError ||
    (error instanceof Error && error.name === 'AuthGuardError')
  );
}

function mapReviewRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Privilégio de Autoridade Certificadora exigido no banco de dados.';
    case 'P0002':
      return 'Empresa não encontrada para análise.';
    case 'P0001':
      return 'Esta solicitação não está mais pendente de análise.';
    case '22023':
      return 'Parâmetros inválidos para concluir a análise da empresa.';
    default:
      return 'Não foi possível concluir a análise da empresa agora. Tente novamente.';
  }
}

function mapSuspensionRpcError(
  error: { code?: string; message?: string },
  action: 'suspend' | 'reactivate',
): string {
  switch (error.code) {
    case '42501':
      return 'Privilégio de Autoridade Certificadora exigido no banco de dados.';
    case 'P0002':
      return 'Empresa não encontrada.';
    case 'P0001':
      return action === 'suspend'
        ? 'Somente empresas aprovadas podem ser suspensas.'
        : 'Somente empresas suspensas podem ser reativadas.';
    case '22023':
      return 'Informe uma justificativa válida para suspender a empresa.';
    default:
      return 'Não foi possível atualizar o status da empresa agora. Tente novamente.';
  }
}

export async function reviewCompanyAction(input: {
  companyId: string;
  decision: 'approve' | 'reject';
  assignedRole?: CompanyRole;
  reason?: string;
}): Promise<AdminActionResult> {
  try {
    await requirePlatformAdmin({ redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return { ok: false, error: 'Acesso restrito à Autoridade Certificadora.' };
    }
    throw error;
  }

  const parsed = adminReviewCompanySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para análise da empresa.',
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error: rpcError } = await supabase.rpc('admin_review_company', {
    p_company_id: parsed.data.companyId,
    p_decision: parsed.data.decision,
    p_assigned_role:
      parsed.data.decision === 'approve' ? (parsed.data.assignedRole ?? null) : null,
    p_reason: parsed.data.decision === 'reject' ? parsed.data.reason : null,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapReviewRpcError(rpcError),
    };
  }

  revalidatePath('/admin/empresas');
  revalidatePath('/painel');

  return {
    ok: true,
    message:
      parsed.data.decision === 'approve'
        ? 'Empresa aprovada com papel oficial imutável.'
        : 'Solicitação da empresa recusada com justificativa registrada.',
  };
}

export async function toggleCompanySuspensionAction(input: {
  companyId: string;
  action: 'suspend' | 'reactivate';
  reason?: string;
}): Promise<AdminActionResult> {
  try {
    await requirePlatformAdmin({ redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return { ok: false, error: 'Acesso restrito à Autoridade Certificadora.' };
    }
    throw error;
  }

  const parsed = adminCompanySuspensionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? 'Dados inválidos para suspensão ou reativação.',
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error: rpcError } = await supabase.rpc('admin_set_company_suspension', {
    p_company_id: parsed.data.companyId,
    p_action: parsed.data.action,
    p_reason: parsed.data.reason ?? null,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapSuspensionRpcError(rpcError, parsed.data.action),
    };
  }

  revalidatePath('/admin/empresas');
  revalidatePath('/painel');

  return {
    ok: true,
    message:
      parsed.data.action === 'suspend'
        ? 'Empresa suspensa imediatamente no banco de dados.'
        : 'Empresa reativada com sucesso.',
  };
}

function mapSuspensionWarningRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Privilégio de Autoridade Certificadora exigido no banco de dados.';
    case 'P0002':
      return 'Empresa não encontrada.';
    case 'P0001':
      return 'Somente empresas suspensas podem receber alerta público retroativo.';
    case '22023':
      return 'Informe um aviso público com pelo menos 5 caracteres.';
    default:
      return 'Não foi possível atualizar o alerta público retroativo agora. Tente novamente.';
  }
}

export async function toggleSuspensionWarningAction(input: {
  companyId: string;
  enabled: boolean;
  note?: string | null;
}): Promise<AdminActionResult> {
  try {
    await requirePlatformAdmin({ redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return { ok: false, error: 'Acesso restrito à Autoridade Certificadora.' };
    }
    throw error;
  }

  const parsed = adminSuspensionWarningSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para o alerta público.',
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error: rpcError } = await supabase.rpc('admin_set_suspension_warning', {
    p_company_id: parsed.data.companyId,
    p_enabled: parsed.data.enabled,
    p_note: parsed.data.note ?? null,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapSuspensionWarningRpcError(rpcError),
    };
  }

  revalidatePath('/admin/empresas');
  revalidatePath('/painel');
  revalidatePath('/verificar');

  return {
    ok: true,
    message: parsed.data.enabled
      ? 'Alerta público retroativo ativado para lotes não entregues.'
      : 'Alerta público retroativo desativado.',
  };
}
