import { z } from 'zod';
import { formatCertificateCode, normalizeCertificateDigits } from '@/lib/damm/damm';
import type { CertificateStatus, CompanyRole, Database } from '@/types/database.types';

export const CLAIM_ELIGIBLE_ROLES: readonly CompanyRole[] = [
  'beneficiamento',
  'distribuidora',
  'loja',
];

export type DeliveryEligibleCertificateRow = Database['public']['Tables']['certificates']['Row'];

/**
 * Returns true if the company role is authorized to release processed child lots
 * directly to a final consumer with a one-time Delivery Claim PIN.
 */
export function canRoleMarkReadyForClaim(role: CompanyRole): boolean {
  return CLAIM_ELIGIBLE_ROLES.includes(role);
}

/**
 * Checks whether a certificate row is eligible for consumer delivery PIN management
 * (depth >= 1, held by the company, active or ready_for_claim).
 */
export function isCertificateEligibleForConsumerDelivery(
  cert: Pick<
    DeliveryEligibleCertificateRow,
    'depth' | 'parent_id' | 'current_custodian_company_id' | 'status'
  >,
  companyId: string,
  role: CompanyRole,
): boolean {
  const allowedStatus: readonly CertificateStatus[] = ['active', 'ready_for_claim'];
  return (
    canRoleMarkReadyForClaim(role) &&
    cert.current_custodian_company_id === companyId &&
    cert.depth >= 1 &&
    cert.parent_id !== null &&
    allowedStatus.includes(cert.status)
  );
}

/**
 * Strips non-digit characters and caps a Delivery Claim PIN at 6 digits.
 */
export function normalizeDeliveryPin(raw: string): string {
  return raw.replace(/[^0-9]/g, '').slice(0, 6);
}

export const markReadyForClaimSchema = z.object({
  certificateId: z.uuid('Certificado inválido para geração de PIN.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type MarkReadyForClaimInput = z.infer<typeof markReadyForClaimSchema>;

export const cancelReadyForClaimSchema = z.object({
  certificateId: z.uuid('Certificado inválido para cancelamento da entrega.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type CancelReadyForClaimInput = z.infer<typeof cancelReadyForClaimSchema>;

export const publicClaimRequestSchema = z.object({
  code: z
    .string({ error: 'Informe o código do certificado.' })
    .trim()
    .min(1, 'Informe o código do certificado.')
    .max(32, 'O código informado excede o tamanho permitido.'),
  pin: z
    .string({ error: 'Informe o PIN de entrega de 6 dígitos.' })
    .transform((value) => value.replace(/[^0-9]/g, ''))
    .refine((digits) => /^[0-9]{6}$/.test(digits), {
      message: 'O PIN de entrega deve conter exatamente 6 dígitos numéricos.',
    }),
  turnstileToken: z
    .string({ error: 'Confirme a verificação de segurança Turnstile.' })
    .trim()
    .min(1, 'Confirme a verificação de segurança antes de reivindicar.')
    .max(2048, 'Token de verificação de segurança inválido.'),
});

export type PublicClaimRequestInput = z.infer<typeof publicClaimRequestSchema>;

/**
 * Formats a WhatsApp/receipt message containing the certificate code, PIN (when freshly issued),
 * and public /verificar/[code] link.
 */
export function buildWhatsappDeliveryMessage(params: {
  certificateCode: string;
  stoneVariety: string;
  sellerTradeName: string;
  deliveryPin?: string | null;
  verifyBaseUrl?: string;
}): string {
  const digits = normalizeCertificateDigits(params.certificateCode);
  const formattedCode = formatCertificateCode(digits);
  const baseUrl = (params.verifyBaseUrl ?? '').replace(/\/+$/, '');
  const verifyUrl = `${baseUrl}/verificar/${digits}`;

  const lines = [
    `*Pedras de São Thomé — Certificado de Origem Autenticado*`,
    `Lote: ${formattedCode} (${params.stoneVariety})`,
    `Fornecedor: ${params.sellerTradeName}`,
  ];

  if (params.deliveryPin && /^[0-9]{6}$/.test(params.deliveryPin)) {
    lines.push(`*PIN de Entrega (uso único):* ${params.deliveryPin}`);
  }

  lines.push(
    `Acesse para conferir a origem e travar seu certificado contra clonagem: ${verifyUrl}`,
  );

  return lines.join('\n');
}

/**
 * Builds an official https://wa.me/?text=... URL safe for mobile and desktop share sheets.
 */
export function buildWhatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
