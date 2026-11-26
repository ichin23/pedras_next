import { z } from 'zod';
import { CHAIN_STAGE_LABELS } from './mint';
import type {
  CertificateStatus,
  ChainStage,
  CompanyRole,
  TransferStatus,
} from '@/types/database.types';

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  pending: 'Aguardando confirmação',
  accepted: 'Recebimento confirmado',
  rejected: 'Recusada pelo destinatário',
  cancelled: 'Cancelada pelo remetente',
};

const optionalDispatchNoteSchema = z
  .string()
  .trim()
  .max(500, 'A observação de despacho deve ter no máximo 500 caracteres.')
  .optional()
  .nullable()
  .transform((value) => (value && value.length > 0 ? value : null));

export const initiateTransferSchema = z.object({
  certificateId: z.uuid('Identificador de certificado inválido.'),
  toCompanyId: z.uuid('Identificador da empresa destinatária inválido.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
  notes: optionalDispatchNoteSchema,
});

export type InitiateTransferInput = z.infer<typeof initiateTransferSchema>;

export const cancelTransferSchema = z.object({
  transferId: z.uuid('Identificador da transferência inválido.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type CancelTransferInput = z.infer<typeof cancelTransferSchema>;

export const confirmTransferSchema = z.object({
  transferId: z.uuid('Identificador da transferência inválido.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type ConfirmTransferInput = z.infer<typeof confirmTransferSchema>;

export const rejectTransferSchema = z.object({
  transferId: z.uuid('Identificador da transferência inválido.'),
  reason: z
    .string({ error: 'Informe a justificativa da recusa.' })
    .trim()
    .min(
      5,
      'Informe uma justificativa com pelo menos 5 caracteres para recusar a transferência.',
    )
    .max(500, 'A justificativa da recusa deve ter no máximo 500 caracteres.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type RejectTransferInput = z.infer<typeof rejectTransferSchema>;

const ALLOWED_TARGET_ROLE_MATRIX: Record<CompanyRole, readonly CompanyRole[]> = {
  mineradora: ['beneficiamento'],
  beneficiamento: ['importadora', 'distribuidora', 'loja'],
  importadora: ['distribuidora', 'loja'],
  distribuidora: ['loja'],
  loja: [],
};

const B2B_STAGE_ORDER: readonly ChainStage[] = [
  'mineradora',
  'beneficiamento',
  'importadora',
  'distribuidora',
  'loja',
];

export interface OutboundTransferCandidate {
  current_custodian_company_id: string;
  current_stage: ChainStage;
  status: CertificateStatus;
  depth: number;
  parent_id: string | null;
}

export interface SkippedStagesDescription {
  skippedStages: ChainStage[];
  label: string | null;
}

export function getAllowedTargetRoles(role: CompanyRole): CompanyRole[] {
  return [...ALLOWED_TARGET_ROLE_MATRIX[role]];
}

export function canRoleInitiateTransfers(role: CompanyRole): boolean {
  return ALLOWED_TARGET_ROLE_MATRIX[role].length > 0;
}

export function canRoleReceiveTransfers(role: CompanyRole): boolean {
  return role !== 'mineradora';
}

export function getOutboundTransferIneligibilityReason(
  cert: OutboundTransferCandidate,
  companyId: string,
): string | null {
  if (cert.current_custodian_company_id !== companyId) {
    return 'A empresa atual não detém custódia ativa deste certificado.';
  }

  if (cert.status !== 'active') {
    if (cert.status === 'partially_split' || cert.status === 'split_exhausted') {
      return 'Certificado já desdobrado não pode ser transferido diretamente; transfira os lotes filhos ativos.';
    }
    if (cert.status === 'in_transit') {
      return 'Certificado já possui transferência pendente em trânsito.';
    }
    return 'Somente certificados com status Ativo podem ser transferidos.';
  }

  if (cert.current_stage === 'loja' || cert.current_stage === 'consumidor_final') {
    return 'A etapa final de varejo (Loja) não inicia novas transferências entre empresas.';
  }

  if (
    cert.current_stage === 'beneficiamento' &&
    (cert.depth < 1 || cert.parent_id === null)
  ) {
    return 'Bloco bruto recebido no Beneficiamento deve ser desdobrado em lotes filhos antes de seguir na cadeia.';
  }

  return null;
}

export function isCertificateEligibleForOutboundTransfer(
  cert: OutboundTransferCandidate,
  companyId: string,
): boolean {
  return getOutboundTransferIneligibilityReason(cert, companyId) === null;
}

export function describeSkippedStages(
  fromStage: ChainStage,
  toStage: ChainStage,
): SkippedStagesDescription {
  const fromIdx = B2B_STAGE_ORDER.indexOf(fromStage);
  const toIdx = B2B_STAGE_ORDER.indexOf(toStage);

  if (fromIdx === -1 || toIdx <= fromIdx) {
    return { skippedStages: [], label: null };
  }

  if (fromStage === 'mineradora' && toStage !== 'beneficiamento') {
    return { skippedStages: [], label: null };
  }

  if (toIdx - fromIdx <= 1) {
    return { skippedStages: [], label: null };
  }

  const skippedStages = B2B_STAGE_ORDER.slice(fromIdx + 1, toIdx);
  const stageNames = skippedStages.map((stage) => CHAIN_STAGE_LABELS[stage]).join(' e ');
  const label =
    skippedStages.length === 1
      ? `Rota direta — etapa intermediária não aplicável (${stageNames}).`
      : `Rota direta — etapas intermediárias não aplicáveis (${stageNames}).`;

  return {
    skippedStages,
    label,
  };
}
