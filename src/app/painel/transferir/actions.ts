'use server';

import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { AuthGuardError, requireApprovedCompany } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  cancelTransferSchema,
  confirmTransferSchema,
  initiateTransferSchema,
  rejectTransferSchema,
} from '@/lib/validation/transfer';
import type { Database, Json } from '@/types/database.types';

export type TransferActionResult = {
  ok: boolean;
  message?: string;
  idempotentReplay?: boolean;
  transferId?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export interface InitiateTransferActionInput {
  certificateId: string;
  toCompanyId: string;
  idempotencyKey: string;
  notes?: string | null;
}

export interface TransferDecisionActionInput {
  transferId: string;
  idempotencyKey: string;
}

export interface RejectTransferActionInput {
  transferId: string;
  reason: string;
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

function mapTransferRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: sua empresa precisa estar aprovada e deter custódia/destinatário válidos.';
    case 'P0002':
      return 'Certificado, transferência ou empresa destinatária não encontrados.';
    case '23505':
      return 'Este certificado já possui uma transferência pendente ativa.';
    case 'P0001': {
      const msg = error.message ?? '';
      if (/beneficiamento must split raw parent block|raw parent block/i.test(msg)) {
        return 'Transferência bloqueada: blocos brutos recebidos pelo Beneficiamento devem ser desdobrados em lotes filhos antes de seguir na cadeia.';
      }
      if (/mineradora first hop/i.test(msg)) {
        return 'Transferência bloqueada: Mineradora só pode enviar blocos brutos para Beneficiamento aprovado.';
      }
      if (/stage transition|invalid stage/i.test(msg)) {
        return 'Transição de etapa inválida: a transferência deve seguir somente para etapas posteriores aprovadas na cadeia.';
      }
      if (/recipient company is not approved|not approved/i.test(msg)) {
        return 'A empresa destinatária não está com status Aprovada.';
      }
      return 'Transferência ou certificado não está em estado elegível para esta operação.';
    }
    case '22023':
      return 'Parâmetros inválidos ou justificativa obrigatória ausente.';
    default:
      return 'Não foi possível concluir a operação de transferência agora. Tente novamente.';
  }
}

function parseTransferRpcPayload(data: Json | null): {
  transferId: string;
  idempotentReplay: boolean;
} | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const record = data as Record<string, Json | undefined>;
  const transferId = typeof record.transfer_id === 'string' ? record.transfer_id : null;
  if (!transferId) {
    return null;
  }

  return {
    transferId,
    idempotentReplay: record.idempotent_replay === true,
  };
}

async function runApprovedTransferMutation<TInput, TParsed>(
  schema: z.ZodType<TParsed>,
  input: TInput,
  successMessage: string,
  replayMessage: string,
  invokeRpc: (
    supabase: SupabaseClient<Database>,
    parsed: TParsed,
  ) => PromiseLike<{
    data: Json | null;
    error: { code?: string; message?: string } | null;
  }>,
): Promise<TransferActionResult> {
  try {
    await requireApprovedCompany({ redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return {
        ok: false,
        error: 'Empresa sem aprovação ativa na cadeia produtiva para movimentar custódia.',
      };
    }
    throw error;
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Dados inválidos para a operação de transferência.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await invokeRpc(supabase, parsed.data);

  if (rpcError) {
    return {
      ok: false,
      error: mapTransferRpcError(rpcError),
    };
  }

  const payload = parseTransferRpcPayload(data);
  if (!payload) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao registrar a transferência.',
    };
  }

  revalidatePath('/painel/transferir');
  revalidatePath('/painel/desdobrar');
  revalidatePath('/painel/emitir');
  revalidatePath('/painel');

  return {
    ok: true,
    transferId: payload.transferId,
    idempotentReplay: payload.idempotentReplay,
    message: payload.idempotentReplay ? replayMessage : successMessage,
  };
}

export async function initiateTransferAction(
  input: InitiateTransferActionInput,
): Promise<TransferActionResult> {
  return runApprovedTransferMutation(
    initiateTransferSchema,
    input,
    'Transferência iniciada. Aguardando confirmação do destinatário.',
    'Transferência já registrada anteriormente (reenvio seguro).',
    (supabase, parsed) =>
      supabase.rpc('initiate_transfer', {
        p_certificate_id: parsed.certificateId,
        p_to_company_id: parsed.toCompanyId,
        p_idempotency_key: parsed.idempotencyKey,
        p_notes: parsed.notes,
      }),
  );
}

export async function cancelTransferAction(
  input: TransferDecisionActionInput,
): Promise<TransferActionResult> {
  return runApprovedTransferMutation(
    cancelTransferSchema,
    input,
    'Transferência pendente cancelada. Custódia mantida no remetente.',
    'Cancelamento já registrado anteriormente (reenvio seguro).',
    (supabase, parsed) =>
      supabase.rpc('cancel_transfer', {
        p_transfer_id: parsed.transferId,
        p_idempotency_key: parsed.idempotencyKey,
      }),
  );
}

export async function confirmTransferAction(
  input: TransferDecisionActionInput,
): Promise<TransferActionResult> {
  return runApprovedTransferMutation(
    confirmTransferSchema,
    input,
    'Recebimento físico confirmado. Custódia transferida com sucesso.',
    'Confirmação já registrada anteriormente (reenvio seguro).',
    (supabase, parsed) =>
      supabase.rpc('confirm_transfer', {
        p_transfer_id: parsed.transferId,
        p_idempotency_key: parsed.idempotencyKey,
      }),
  );
}

export async function rejectTransferAction(
  input: RejectTransferActionInput,
): Promise<TransferActionResult> {
  return runApprovedTransferMutation(
    rejectTransferSchema,
    input,
    'Transferência recusada com justificativa registrada. Custódia devolvida ao remetente.',
    'Recusa já registrada anteriormente (reenvio seguro).',
    (supabase, parsed) =>
      supabase.rpc('reject_transfer', {
        p_transfer_id: parsed.transferId,
        p_reason: parsed.reason,
        p_idempotency_key: parsed.idempotencyKey,
      }),
  );
}
