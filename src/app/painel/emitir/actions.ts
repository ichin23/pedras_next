'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { AuthGuardError, requireApprovedCompany } from '@/lib/auth/session';
import { formatCertificateCode, getCertCodeLength } from '@/lib/damm/damm';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { mintOriginBlockSchema } from '@/lib/validation/mint';
import type { Json } from '@/types/database.types';

export type MintActionResult = {
  ok: boolean;
  certificate?: {
    certificateId: string;
    certificateCode: string;
    formattedCode: string;
    idempotentReplay: boolean;
  };
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export interface MintOriginBlockActionInput {
  stoneVariety: string;
  quarryLotRef: string;
  initialWeightKg: number | string;
  areaM2?: number | string | null;
  dimensionsCm?: string | null;
  notes?: string | null;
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

function mapMintRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: sua empresa precisa estar aprovada com papel oficial Mineradora.';
    case '22023':
      return 'Parâmetros inválidos para emissão do bloco. Confira variedade, lote, peso e área.';
    case 'P0001':
      return 'Não foi possível emitir o certificado no estado atual da conta ou sequência.';
    default:
      return 'Não foi possível emitir o certificado na jazida agora. Tente reenviar mantendo os mesmos dados.';
  }
}

function parseMintRpcPayload(data: Json | null): {
  certificateId: string;
  certificateCode: string;
  idempotentReplay: boolean;
} | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return null;
  }

  const record = data as Record<string, Json | undefined>;
  const certificateId =
    typeof record.certificate_id === 'string' ? record.certificate_id : null;
  const certificateCode =
    typeof record.certificate_code === 'string' ? record.certificate_code : null;

  if (!certificateId || !certificateCode) {
    return null;
  }

  return {
    certificateId,
    certificateCode,
    idempotentReplay: record.idempotent_replay === true,
  };
}

export async function mintOriginBlockAction(
  input: MintOriginBlockActionInput,
): Promise<MintActionResult> {
  let companyRole: string;
  try {
    const ctx = await requireApprovedCompany({ redirectOnDenied: false });
    companyRole = ctx.company.role;
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return {
        ok: false,
        error: 'Empresa sem aprovação ativa na cadeia produtiva para emitir certificados.',
      };
    }
    throw error;
  }

  if (companyRole !== 'mineradora') {
    return {
      ok: false,
      error: 'Somente empresas aprovadas com papel Mineradora podem emitir blocos na jazida.',
    };
  }

  const parsed = mintOriginBlockSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Revise os campos do bloco antes de emitir.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('mint_origin_certificate', {
    p_stone_variety: parsed.data.stoneVariety,
    p_quarry_lot_ref: parsed.data.quarryLotRef,
    p_initial_weight_kg: parsed.data.initialWeightKg,
    p_area_m2: parsed.data.areaM2,
    p_dimensions_cm: parsed.data.dimensionsCm,
    p_notes: parsed.data.notes,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_code_length: getCertCodeLength(),
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapMintRpcError(rpcError),
    };
  }

  const payload = parseMintRpcPayload(data);
  if (!payload) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao registrar o certificado.',
    };
  }

  revalidatePath('/painel/emitir');
  revalidatePath('/painel/transferir');
  revalidatePath('/painel');

  return {
    ok: true,
    certificate: {
      certificateId: payload.certificateId,
      certificateCode: payload.certificateCode,
      formattedCode: formatCertificateCode(payload.certificateCode),
      idempotentReplay: payload.idempotentReplay,
    },
  };
}
