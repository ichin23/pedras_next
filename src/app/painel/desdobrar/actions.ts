'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  AuthGuardError,
  requireApprovedCompany,
  requireApprovedCompanyRole,
} from '@/lib/auth/session';
import { formatCertificateCode, getCertCodeLength } from '@/lib/damm/damm';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  closeCertificateRemainderSchema,
  splitCertificateSchema,
} from '@/lib/validation/split';
import type {
  CertificateStatus,
  ChainStage,
  CompanyRole,
  Json,
} from '@/types/database.types';

export interface SplitChildActionInput {
  stoneVariety: string;
  weightKg: number | string;
  areaM2?: number | string | null;
  thicknessMm?: number | string | null;
  dimensionsCm?: string | null;
  pieceCount?: number | string | null;
  notes?: string | null;
}

export interface SplitCertificateActionInput {
  parentCertificateId: string;
  children: SplitChildActionInput[];
  declaredWasteKg?: number | string | null;
  notes?: string | null;
  idempotencyKey: string;
}

export interface CloseCertificateRemainderActionInput {
  parentCertificateId: string;
  reason: string;
  idempotencyKey: string;
}

export interface GetCertificateLineageActionInput {
  certificateId: string;
}

export interface SplitChildCreatedResult {
  certificateId: string;
  certificateCode: string;
  formattedCode: string;
  stoneVariety: string;
  initialWeightKg: number;
  areaM2: number | null;
  thicknessMm: number | null;
  pieceCount: number | null;
  dimensionsCm: string | null;
  depth: number;
}

export type SplitActionResult = {
  ok: boolean;
  split?: {
    splitBatchId: string;
    parentCertificateId: string;
    parentCertificateCode: string;
    formattedParentCode: string;
    parentStatus: CertificateStatus;
    initialWeightKg: number;
    allocatedWeightKg: number;
    wasteWeightKg: number;
    remainingWeightKg: number;
    children: SplitChildCreatedResult[];
    idempotentReplay: boolean;
  };
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export type CloseRemainderActionResult = {
  ok: boolean;
  closeout?: {
    certificateId: string;
    certificateCode: string;
    formattedCode: string;
    status: CertificateStatus;
    closedWeightKg: number;
    allocatedWeightKg: number;
    wasteWeightKg: number;
    remainingWeightKg: number;
    reason: string;
    idempotentReplay: boolean;
  };
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

export interface LineageCertificateNode {
  id: string;
  certificateCode: string;
  formattedCode: string;
  parentId: string | null;
  rootId: string;
  depth: number;
  originCompanyId: string;
  issuerCompanyId: string;
  currentCustodianCompanyId: string;
  currentStage: ChainStage;
  status: CertificateStatus;
  initialWeightKg: number;
  allocatedWeightKg: number;
  wasteWeightKg: number;
  areaM2: number | null;
  thicknessMm: number | null;
  dimensionsCm: string | null;
  pieceCount: number | null;
  stoneVariety: string;
  quarryLotRef: string | null;
  createdAt: string;
}

export interface LineageCompanyNode {
  id: string;
  tradeName: string;
  role: CompanyRole;
  municipality: string;
  stateUf: string;
}

export interface CertificateLineageData {
  root: LineageCertificateNode | null;
  ancestors: LineageCertificateNode[];
  target: LineageCertificateNode;
  directChildren: LineageCertificateNode[];
  descendants: LineageCertificateNode[];
  companiesById: Record<string, LineageCompanyNode>;
}

export type LineageActionResult = {
  ok: boolean;
  lineage?: CertificateLineageData;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

const lineageInputSchema = z.object({
  certificateId: z.uuid('Identificador de certificado inválido.'),
});

function isAuthGuardRejection(error: unknown): boolean {
  return (
    error instanceof AuthGuardError ||
    (error instanceof Error && error.name === 'AuthGuardError')
  );
}

function getAuthGuardCode(error: unknown): string | undefined {
  if (error instanceof AuthGuardError) {
    return error.code;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function extractFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  const appendError = (key: string, message: string) => {
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(message);
  };

  for (const issue of error.issues) {
    const rootKey = issue.path[0];
    if (typeof rootKey === 'string' && rootKey.length > 0) {
      appendError(rootKey, issue.message);
    }
    if (issue.path.length > 1) {
      appendError(issue.path.map(String).join('.'), issue.message);
    }
  }
  return fieldErrors;
}

function isJsonRecord(value: Json | undefined | null): value is Record<string, Json | undefined> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function readRequiredString(record: Record<string, Json | undefined>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readOptionalString(record: Record<string, Json | undefined>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' ? value : null;
}

function readRequiredNumber(record: Record<string, Json | undefined>, key: string): number | null {
  const value = record[key];
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readOptionalNumber(record: Record<string, Json | undefined>, key: string): number | null {
  const value = record[key];
  if (value === null || value === undefined) {
    return null;
  }
  return readRequiredNumber(record, key);
}

function mapSplitRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: sua empresa precisa estar aprovada como Beneficiamento e deter custódia ativa do bloco.';
    case 'P0002':
      return 'Bloco pai não encontrado para desdobramento.';
    case '22023':
      return 'Parâmetros inválidos para desdobramento. Confira pesos, dimensões, quantidade de lotes e chave de idempotência.';
    case 'P0001': {
      const msg = error.message ?? '';
      if (/mass balance exceeded/i.test(msg)) {
        return 'Saldo do bloco insuficiente: a soma dos lotes filhos e da perda declarada excede o peso inicial disponível.';
      }
      if (/quartzite density yield bounds|implied density/i.test(msg)) {
        return 'Densidade aparente fora da faixa física do quartzito São Thomé (2.200 a 3.100 kg/m³). Revise peso, área e espessura.';
      }
      if (/maximum split depth/i.test(msg)) {
        return 'Limite máximo de profundidade de desdobramento (10 níveis) atingido para este certificado.';
      }
      if (/beneficiamento stage/i.test(msg)) {
        return 'O certificado precisa estar na etapa Beneficiamento para ser desdobrado.';
      }
      if (/not eligible/i.test(msg)) {
        return 'Certificado não está em estado elegível para desdobramento (precisa estar Ativo ou Parcialmente desdobrado).';
      }
      if (/default_quartzite|yield parameters/i.test(msg)) {
        return 'Parâmetros físicos de rendimento do quartzito não estão configurados no servidor.';
      }
      return 'O bloco não está elegível para este desdobramento no momento.';
    }
    default:
      return 'Não foi possível registrar o desdobramento agora. Tente reenviar mantendo os mesmos dados.';
  }
}

function mapCloseRemainderRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: sua empresa precisa estar aprovada como Beneficiamento e deter custódia ativa do bloco.';
    case 'P0002':
      return 'Bloco pai não encontrado para encerramento de saldo residual.';
    case '22023':
      return 'Parâmetros inválidos: informe justificativa com pelo menos 5 caracteres e chave de idempotência válida.';
    case 'P0001': {
      const msg = error.message ?? '';
      if (/no remaining unallocated weight/i.test(msg)) {
        return 'Este bloco não possui saldo residual positivo para encerramento.';
      }
      if (/beneficiamento stage/i.test(msg)) {
        return 'O certificado precisa estar na etapa Beneficiamento para encerrar o saldo residual.';
      }
      if (/not eligible/i.test(msg)) {
        return 'Certificado não está em estado elegível para encerramento de saldo residual.';
      }
      return 'Não foi possível encerrar o saldo residual neste estado do certificado.';
    }
    default:
      return 'Não foi possível encerrar o saldo residual agora. Tente novamente.';
  }
}

function mapLineageRpcError(error: { code?: string; message?: string }): string {
  switch (error.code) {
    case '42501':
      return 'Operação não autorizada: sua empresa não tem permissão para consultar a linhagem deste certificado.';
    case 'P0002':
      return 'Certificado não encontrado para consulta de linhagem.';
    case '22023':
      return 'Identificador de certificado inválido para consulta de linhagem.';
    default:
      return 'Não foi possível carregar a linhagem do certificado agora. Tente novamente.';
  }
}

function parseSplitChild(item: Json): SplitChildCreatedResult | null {
  if (!isJsonRecord(item)) {
    return null;
  }

  const certificateId = readRequiredString(item, 'certificate_id');
  const certificateCode = readRequiredString(item, 'certificate_code');
  const stoneVariety = readRequiredString(item, 'stone_variety');
  const initialWeightKg = readRequiredNumber(item, 'initial_weight_kg');
  const depth = readRequiredNumber(item, 'depth');

  if (
    !certificateId ||
    !certificateCode ||
    !stoneVariety ||
    initialWeightKg === null ||
    depth === null
  ) {
    return null;
  }

  return {
    certificateId,
    certificateCode,
    formattedCode: formatCertificateCode(certificateCode),
    stoneVariety,
    initialWeightKg,
    areaM2: readOptionalNumber(item, 'area_m2'),
    thicknessMm: readOptionalNumber(item, 'thickness_mm'),
    pieceCount: readOptionalNumber(item, 'piece_count'),
    dimensionsCm: readOptionalString(item, 'dimensions_cm'),
    depth,
  };
}

function parseSplitRpcPayload(data: Json | null): SplitActionResult['split'] | null {
  if (!isJsonRecord(data)) {
    return null;
  }

  const splitBatchId = readRequiredString(data, 'split_batch_id');
  const parentCertificateId = readRequiredString(data, 'parent_certificate_id');
  const parentCertificateCode = readRequiredString(data, 'parent_certificate_code');
  const parentStatus = readRequiredString(data, 'parent_status') as CertificateStatus | null;
  const initialWeightKg = readRequiredNumber(data, 'initial_weight_kg');
  const allocatedWeightKg = readRequiredNumber(data, 'allocated_weight_kg');
  const wasteWeightKg = readRequiredNumber(data, 'waste_weight_kg');
  const remainingWeightKg = readRequiredNumber(data, 'remaining_weight_kg');
  const rawChildren = data.children;

  if (
    !splitBatchId ||
    !parentCertificateId ||
    !parentCertificateCode ||
    !parentStatus ||
    initialWeightKg === null ||
    allocatedWeightKg === null ||
    wasteWeightKg === null ||
    remainingWeightKg === null ||
    !Array.isArray(rawChildren)
  ) {
    return null;
  }

  const children: SplitChildCreatedResult[] = [];
  for (const rawChild of rawChildren) {
    const parsedChild = parseSplitChild(rawChild);
    if (!parsedChild) {
      return null;
    }
    children.push(parsedChild);
  }

  return {
    splitBatchId,
    parentCertificateId,
    parentCertificateCode,
    formattedParentCode: formatCertificateCode(parentCertificateCode),
    parentStatus,
    initialWeightKg,
    allocatedWeightKg,
    wasteWeightKg,
    remainingWeightKg,
    children,
    idempotentReplay: data.idempotent_replay === true,
  };
}

function parseCloseRemainderPayload(
  data: Json | null,
): CloseRemainderActionResult['closeout'] | null {
  if (!isJsonRecord(data)) {
    return null;
  }

  const certificateId = readRequiredString(data, 'certificate_id');
  const certificateCode = readRequiredString(data, 'certificate_code');
  const status = readRequiredString(data, 'status') as CertificateStatus | null;
  const closedWeightKg = readRequiredNumber(data, 'closed_weight_kg');
  const allocatedWeightKg = readRequiredNumber(data, 'allocated_weight_kg');
  const wasteWeightKg = readRequiredNumber(data, 'waste_weight_kg');
  const remainingWeightKg = readRequiredNumber(data, 'remaining_weight_kg');
  const reason = readRequiredString(data, 'reason');

  if (
    !certificateId ||
    !certificateCode ||
    !status ||
    closedWeightKg === null ||
    allocatedWeightKg === null ||
    wasteWeightKg === null ||
    remainingWeightKg === null ||
    !reason
  ) {
    return null;
  }

  return {
    certificateId,
    certificateCode,
    formattedCode: formatCertificateCode(certificateCode),
    status,
    closedWeightKg,
    allocatedWeightKg,
    wasteWeightKg,
    remainingWeightKg,
    reason,
    idempotentReplay: data.idempotent_replay === true,
  };
}

function parseLineageCertificateNode(value: Json | undefined): LineageCertificateNode | null {
  if (!isJsonRecord(value)) {
    return null;
  }

  const id = readRequiredString(value, 'id');
  const certificateCode = readRequiredString(value, 'certificate_code');
  const rootId = readRequiredString(value, 'root_id');
  const depth = readRequiredNumber(value, 'depth');
  const originCompanyId = readRequiredString(value, 'origin_company_id');
  const issuerCompanyId = readRequiredString(value, 'issuer_company_id');
  const currentCustodianCompanyId = readRequiredString(value, 'current_custodian_company_id');
  const currentStage = readRequiredString(value, 'current_stage') as ChainStage | null;
  const status = readRequiredString(value, 'status') as CertificateStatus | null;
  const initialWeightKg = readRequiredNumber(value, 'initial_weight_kg');
  const allocatedWeightKg = readOptionalNumber(value, 'allocated_weight_kg') ?? 0;
  const wasteWeightKg = readOptionalNumber(value, 'waste_weight_kg') ?? 0;
  const stoneVariety = readRequiredString(value, 'stone_variety');
  const createdAt = readRequiredString(value, 'created_at');

  if (
    !id ||
    !certificateCode ||
    !rootId ||
    depth === null ||
    !originCompanyId ||
    !issuerCompanyId ||
    !currentCustodianCompanyId ||
    !currentStage ||
    !status ||
    initialWeightKg === null ||
    !stoneVariety ||
    !createdAt
  ) {
    return null;
  }

  return {
    id,
    certificateCode,
    formattedCode: formatCertificateCode(certificateCode),
    parentId: readOptionalString(value, 'parent_id'),
    rootId,
    depth,
    originCompanyId,
    issuerCompanyId,
    currentCustodianCompanyId,
    currentStage,
    status,
    initialWeightKg,
    allocatedWeightKg,
    wasteWeightKg,
    areaM2: readOptionalNumber(value, 'area_m2'),
    thicknessMm: readOptionalNumber(value, 'thickness_mm'),
    dimensionsCm: readOptionalString(value, 'dimensions_cm'),
    pieceCount: readOptionalNumber(value, 'piece_count'),
    stoneVariety,
    quarryLotRef: readOptionalString(value, 'quarry_lot_ref'),
    createdAt,
  };
}

function parseLineageCertificateList(raw: Json | undefined): LineageCertificateNode[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }

  const parsed: LineageCertificateNode[] = [];
  for (const item of raw) {
    const node = parseLineageCertificateNode(item);
    if (!node) {
      return null;
    }
    parsed.push(node);
  }
  return parsed;
}

function parseLineageCompanies(
  raw: Json | undefined,
): Record<string, LineageCompanyNode> | null {
  if (!isJsonRecord(raw)) {
    return null;
  }

  const companiesById: Record<string, LineageCompanyNode> = {};
  for (const [key, item] of Object.entries(raw)) {
    if (!isJsonRecord(item)) {
      return null;
    }
    const id = readRequiredString(item, 'id');
    const tradeName = readRequiredString(item, 'trade_name');
    const role = readRequiredString(item, 'role') as CompanyRole | null;
    const municipality = readRequiredString(item, 'municipality');
    const stateUf = readRequiredString(item, 'state_uf');

    if (!id || !tradeName || !role || !municipality || !stateUf) {
      return null;
    }

    companiesById[key] = {
      id,
      tradeName,
      role,
      municipality,
      stateUf,
    };
  }

  return companiesById;
}

function parseLineagePayload(data: Json | null): CertificateLineageData | null {
  if (!isJsonRecord(data)) {
    return null;
  }

  const rootRaw = data['root'];
  const root =
    rootRaw === null || rootRaw === undefined ? null : parseLineageCertificateNode(rootRaw);
  if (rootRaw !== null && rootRaw !== undefined && !root) {
    return null;
  }

  const target = parseLineageCertificateNode(data['target']);
  const ancestors = parseLineageCertificateList(data['ancestors']);
  const directChildren = parseLineageCertificateList(data['direct_children']);
  const descendants = parseLineageCertificateList(data['descendants']);
  const companiesById = parseLineageCompanies(data['companies']);

  if (!target || !ancestors || !directChildren || !descendants || !companiesById) {
    return null;
  }

  return {
    root,
    ancestors,
    target,
    directChildren,
    descendants,
    companiesById,
  };
}

function revalidateSplitOperationalPaths() {
  revalidatePath('/painel/desdobrar');
  revalidatePath('/painel/transferir');
  revalidatePath('/painel');
}

export async function splitCertificateAction(
  input: SplitCertificateActionInput,
): Promise<SplitActionResult> {
  try {
    await requireApprovedCompanyRole(['beneficiamento'], { redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      const code = getAuthGuardCode(error);
      return {
        ok: false,
        error:
          code === 'FORBIDDEN'
            ? 'Somente empresas aprovadas com papel Beneficiamento podem desdobrar blocos.'
            : 'Empresa sem aprovação ativa na cadeia produtiva para desdobrar blocos.',
      };
    }
    throw error;
  }

  const parsed = splitCertificateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        'Revise os lotes filhos e a perda declarada antes de desdobrar.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('split_certificate', {
    p_parent_certificate_id: parsed.data.parentCertificateId,
    p_children: parsed.data.children.map((child) => ({
      stone_variety: child.stoneVariety,
      weight_kg: child.weightKg,
      area_m2: child.areaM2,
      thickness_mm: child.thicknessMm,
      dimensions_cm: child.dimensionsCm,
      piece_count: child.pieceCount,
      notes: child.notes,
    })),
    p_declared_waste_kg: parsed.data.declaredWasteKg,
    p_notes: parsed.data.notes,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_code_length: getCertCodeLength(),
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapSplitRpcError(rpcError),
    };
  }

  const split = parseSplitRpcPayload(data);
  if (!split) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao registrar o desdobramento.',
    };
  }

  revalidateSplitOperationalPaths();

  return {
    ok: true,
    split,
    message: split.idempotentReplay
      ? 'Desdobramento já registrado anteriormente (reenvio seguro).'
      : `${split.children.length} lote(s) filho(s) emitido(s) com sucesso.`,
  };
}

export async function closeCertificateRemainderAction(
  input: CloseCertificateRemainderActionInput,
): Promise<CloseRemainderActionResult> {
  try {
    await requireApprovedCompanyRole(['beneficiamento'], { redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      const code = getAuthGuardCode(error);
      return {
        ok: false,
        error:
          code === 'FORBIDDEN'
            ? 'Somente empresas aprovadas com papel Beneficiamento podem encerrar saldo residual.'
            : 'Empresa sem aprovação ativa na cadeia produtiva para encerrar saldo residual.',
      };
    }
    throw error;
  }

  const parsed = closeCertificateRemainderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        'Informe uma justificativa válida antes de encerrar o saldo residual.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('close_certificate_remainder', {
    p_parent_certificate_id: parsed.data.parentCertificateId,
    p_reason: parsed.data.reason,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapCloseRemainderRpcError(rpcError),
    };
  }

  const closeout = parseCloseRemainderPayload(data);
  if (!closeout) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao encerrar o saldo residual.',
    };
  }

  revalidateSplitOperationalPaths();

  return {
    ok: true,
    closeout,
    message: closeout.idempotentReplay
      ? 'Encerramento do saldo residual já registrado anteriormente (reenvio seguro).'
      : 'Saldo residual encerrado como perda e bloco marcado como esgotado.',
  };
}

export async function getCertificateLineageAction(
  input: GetCertificateLineageActionInput | string,
): Promise<LineageActionResult> {
  try {
    await requireApprovedCompany({ redirectOnDenied: false });
  } catch (error) {
    if (isAuthGuardRejection(error)) {
      return {
        ok: false,
        error: 'Empresa sem aprovação ativa na cadeia produtiva para consultar linhagem.',
      };
    }
    throw error;
  }

  const normalizedInput = typeof input === 'string' ? { certificateId: input } : input;
  const parsed = lineageInputSchema.safeParse(normalizedInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Identificador de certificado inválido.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error: rpcError } = await supabase.rpc('get_certificate_lineage', {
    p_certificate_id: parsed.data.certificateId,
  });

  if (rpcError) {
    return {
      ok: false,
      error: mapLineageRpcError(rpcError),
    };
  }

  const lineage = parseLineagePayload(data);
  if (!lineage) {
    return {
      ok: false,
      error: 'Resposta inesperada do servidor ao carregar a linhagem do certificado.',
    };
  }

  return {
    ok: true,
    lineage,
  };
}
