'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { AuthGuardError, requireApprovedCompany } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  cancelReadyForClaimSchema,
  canRoleMarkReadyForClaim,
  markReadyForClaimSchema,
} from '@/lib/validation/claim';
import type { Json } from '@/types/database.types';

export interface ConsumerDeliveryActionResult {
  ok: boolean;
  certificateId?: string;
  certificateCode?: string;
  status?: 'ready_for_claim' | 'active';
  deliveryPin?: string | null;
  claimReadyAt?: string | null;
  reissued?: boolean;
  idempotentReplay?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
}

export interface ConsumerDeliveryActionInput {
  certificateId: string;
  idempotencyKey: string;
}

function isAuthGuardRejection(error: unknown): boolean {
  return (
    error instanceof AuthGuardError ||
    (error instanceof Error && error.name === 'AuthGuardError')
  );
}

function extractFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && key.length > 0) {
      if (!fieldErrors[key]) {
        fieldErrors[key] = [];
      }
      fieldErrors[key].push(issue.message);
    }
  }
  return fieldErrors;
}

function mapClaimPinRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: apenas Beneficiamento, Distribuidora ou Loja aprovadas em custódia podem gerar ou cancelar PINs de entrega.';
    case 'P0002':
      return 'Certificado não encontrado.';
    case 'P0001': {
      const msg = error.message ?? '';
      if (/raw parent blocks|depth 0/i.test(msg)) {
        return 'Blocos brutos da jazida (profundidade 0) precisam ser desdobrados antes da entrega ao consumidor final.';
      }
      if (/pending custody transfer|pending/i.test(msg)) {
        return 'Este certificado possui uma transferência B2B pendente e não pode ser liberado para entrega final.';
      }
      if (/already|claimed/i.test(msg)) {
        return 'Este certificado já foi reivindicado pelo consumidor final e está bloqueado permanentemente.';
      }
      return 'Este certificado não está em situação elegível para alterar o PIN de entrega.';
    }
    case '22023':
      return 'Parâmetros inválidos para a operação de entrega.';
    default:
      return 'Não foi possível concluir a operação de entrega agora. Tente novamente.';
  }
}

export async function markReadyForClaimAction(
  input: ConsumerDeliveryActionInput,
): Promise<ConsumerDeliveryActionResult> {
  let roleAllowed = false;
  try {
    const ctx = await requireApprovedCompany({ redirectOnDenied: false });
    roleAllowed = canRoleMarkReadyForClaim(ctx.company.role);
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return {
        ok: false,
        error: 'Empresa sem aprovação ativa para liberar lotes ao consumidor final.',
      };
    }
    throw error;
  }

  if (!roleAllowed) {
    return {
      ok: false,
      error:
        'Apenas empresas de Beneficiamento, Distribuidora ou Loja podem emitir PIN de entrega ao consumidor.',
    };
  }

  const parsed = markReadyForClaimSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para geração de PIN.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('mark_ready_for_claim', {
    p_certificate_id: parsed.data.certificateId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapClaimPinRpcError(rpcError),
    };
  }

  const record =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, Json | undefined>)
      : null;

  const certificateId =
    record && typeof record.certificate_id === 'string' ? record.certificate_id : null;
  const certificateCode =
    record && typeof record.certificate_code === 'string' ? record.certificate_code : null;

  if (!certificateId || !certificateCode) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao gerar o PIN de entrega.',
    };
  }

  const idempotentReplay = record?.idempotent_replay === true;
  const reissued = record?.reissued === true;
  const deliveryPin =
    record && typeof record.delivery_pin === 'string' ? record.delivery_pin : null;
  const claimReadyAt =
    record && typeof record.claim_ready_at === 'string' ? record.claim_ready_at : null;

  revalidatePath('/painel/entregas');
  revalidatePath('/painel/transferir');
  revalidatePath('/painel');

  return {
    ok: true,
    certificateId,
    certificateCode,
    status: 'ready_for_claim',
    deliveryPin,
    claimReadyAt,
    reissued,
    idempotentReplay,
    message: idempotentReplay
      ? 'Liberação já registrada anteriormente (reenvio seguro).'
      : reissued
        ? 'Novo PIN de 6 dígitos emitido. O PIN anterior foi invalidado.'
        : 'Lote liberado para entrega ao consumidor com PIN de uso único.',
  };
}

export async function cancelReadyForClaimAction(
  input: ConsumerDeliveryActionInput,
): Promise<ConsumerDeliveryActionResult> {
  let roleAllowed = false;
  try {
    const ctx = await requireApprovedCompany({ redirectOnDenied: false });
    roleAllowed = canRoleMarkReadyForClaim(ctx.company.role);
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return {
        ok: false,
        error: 'Empresa sem aprovação ativa para cancelar a entrega ao consumidor.',
      };
    }
    throw error;
  }

  if (!roleAllowed) {
    return {
      ok: false,
      error:
        'Apenas empresas de Beneficiamento, Distribuidora ou Loja podem cancelar o PIN de entrega.',
    };
  }

  const parsed = cancelReadyForClaimSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para cancelamento.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('cancel_ready_for_claim', {
    p_certificate_id: parsed.data.certificateId,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapClaimPinRpcError(rpcError),
    };
  }

  const record =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, Json | undefined>)
      : null;

  const certificateId =
    record && typeof record.certificate_id === 'string' ? record.certificate_id : null;
  const certificateCode =
    record && typeof record.certificate_code === 'string' ? record.certificate_code : null;

  if (!certificateId || !certificateCode) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao cancelar a liberação de entrega.',
    };
  }

  const idempotentReplay = record?.idempotent_replay === true;

  revalidatePath('/painel/entregas');
  revalidatePath('/painel/transferir');
  revalidatePath('/painel');

  return {
    ok: true,
    certificateId,
    certificateCode,
    status: 'active',
    deliveryPin: null,
    idempotentReplay,
    message: idempotentReplay
      ? 'Cancelamento já registrado anteriormente (reenvio seguro).'
      : 'Liberação para entrega cancelada. O lote retornou para custódia ativa.',
  };
}
