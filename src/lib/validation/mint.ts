import { z } from 'zod';
import type { CertificateStatus, ChainStage } from '@/types/database.types';

export const STONE_VARIETY_PRESETS = [
  'Pedra São Thomé Branca',
  'Pedra São Thomé Amarela',
  'Pedra São Thomé Rosa',
  'Pedra São Thomé Mesclada',
  'Pedra São Thomé Cinza',
  'Pedra São Thomé Laje Bruta',
] as const;

export const CERTIFICATE_STATUS_LABELS: Record<CertificateStatus, string> = {
  active: 'Ativo em custódia',
  in_transit: 'Em trânsito',
  partially_split: 'Parcialmente desdobrado',
  split_exhausted: 'Saldo esgotado',
  ready_for_claim: 'Pronto para entrega',
  claimed: 'Reivindicado / Entregue',
  revoked: 'Revogado',
};

export const CHAIN_STAGE_LABELS: Record<ChainStage, string> = {
  mineradora: 'Mineradora',
  beneficiamento: 'Beneficiamento',
  importadora: 'Importadora',
  distribuidora: 'Distribuidora',
  loja: 'Loja',
  consumidor_final: 'Consumidor final',
};

export const CERTIFICATE_EVENT_LABELS: Record<string, string> = {
  certificate_minted: 'Bloco emitido na jazida',
  certificate_split: 'Bloco desdobrado em lotes filhos',
  certificate_split_child_minted: 'Lote filho emitido por desdobramento',
  certificate_remainder_closed: 'Saldo residual encerrado como perda',
  transfer_initiated: 'Transferência iniciada',
  transfer_cancelled: 'Transferência cancelada',
  transfer_confirmed: 'Recebimento confirmado',
  transfer_rejected: 'Transferência recusada',
  certificate_ready_for_claim: 'Liberado para entrega ao consumidor (PIN gerado)',
  certificate_claim_pin_reissued: 'PIN de entrega ao consumidor reemitido',
  certificate_claim_cancelled: 'Liberação para entrega cancelada',
  consumer_claimed: 'Reivindicado pelo consumidor final',
};

function preprocessRequiredWeight(value: unknown): unknown {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function preprocessOptionalPositiveNumber(value: unknown): unknown {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function normalizeOptionalText(maxLen: number, maxErrorMessage: string) {
  return z
    .string()
    .trim()
    .max(maxLen, maxErrorMessage)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));
}

export const mintOriginBlockSchema = z.object({
  stoneVariety: z
    .string({ error: 'Informe a variedade da pedra.' })
    .trim()
    .min(2, 'Informe a variedade da pedra (mínimo 2 caracteres).')
    .max(120, 'A variedade da pedra deve ter no máximo 120 caracteres.'),
  quarryLotRef: z
    .string({ error: 'Informe a referência do setor ou lote na jazida.' })
    .trim()
    .min(2, 'Informe a referência do lote na jazida (mínimo 2 caracteres).')
    .max(120, 'A referência do lote deve ter no máximo 120 caracteres.'),
  initialWeightKg: z.preprocess(
    preprocessRequiredWeight,
    z
      .number({ error: 'Informe o peso inicial do bloco em kg.' })
      .finite('O peso inicial deve ser um número finito.')
      .gt(0, 'O peso inicial deve ser maior que zero.')
      .max(500_000, 'O peso inicial não pode exceder 500.000 kg.'),
  ),
  areaM2: z.preprocess(
    preprocessOptionalPositiveNumber,
    z
      .number({ error: 'Informe uma área estimada numérica válida em m².' })
      .finite('A área estimada deve ser um número finito.')
      .gt(0, 'A área estimada deve ser maior que zero.')
      .max(100_000, 'A área estimada não pode exceder 100.000 m².')
      .nullable(),
  ),
  dimensionsCm: normalizeOptionalText(
    120,
    'As dimensões devem ter no máximo 120 caracteres.',
  ),
  notes: normalizeOptionalText(
    500,
    'As observações devem ter no máximo 500 caracteres.',
  ),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type MintOriginBlockInput = z.infer<typeof mintOriginBlockSchema>;
