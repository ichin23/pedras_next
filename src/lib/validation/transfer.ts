import { z } from 'zod';
import type { TransferStatus } from '@/types/database.types';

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
