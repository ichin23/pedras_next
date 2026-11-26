import { z } from 'zod';
import {
  formatCertificateCode,
  getCertCodeLength,
  isValidDamm,
  normalizeCertificateDigits,
} from '@/lib/damm/damm';
import { CHAIN_STAGE_LABELS } from '@/lib/validation/mint';
import type {
  CertificateStatus,
  ChainStage,
  CompanyRole,
  CompanyStatus,
  Json,
  TransferStatus,
} from '@/types/database.types';

export const SKIPPED_DOMESTIC_STAGE_BADGE =
  'Venda direta nacional — etapas intermediárias não aplicáveis';

export interface PublicCompanyNode {
  id: string;
  trade_name: string;
  role: CompanyRole;
  municipality: string;
  state_uf: string;
  status: CompanyStatus;
}

export interface PublicCertificateSummary {
  id: string;
  certificate_code: string;
  parent_id: string | null;
  root_id: string;
  depth: number;
  current_stage: ChainStage;
  status: CertificateStatus;
  initial_weight_kg: number;
  allocated_weight_kg: number;
  waste_weight_kg: number;
  area_m2: number | null;
  thickness_mm: number | null;
  dimensions_cm: string | null;
  piece_count: number | null;
  stone_variety: string;
  quarry_lot_ref: string | null;
  created_at: string;
  updated_at: string;
}

export type PublicLineageNode = PublicCertificateSummary;

export interface PublicPendingTransfer {
  id: string;
  status: TransferStatus;
  from_stage: ChainStage;
  to_stage: ChainStage;
  initiated_at: string;
  from_company: PublicCompanyNode;
  to_company: PublicCompanyNode;
}

export interface PublicTimelineEvent {
  id: number;
  event_type: string;
  certificate_id: string;
  certificate_code: string;
  certificate_depth: number;
  from_stage: ChainStage | null;
  to_stage: ChainStage | null;
  created_at: string;
  actor_company: PublicCompanyNode | null;
  from_company: PublicCompanyNode | null;
  to_company: PublicCompanyNode | null;
  skipped_stages: ChainStage[];
}

export interface PublicRetroactiveWarning {
  company_id: string;
  trade_name: string;
  role: CompanyRole;
  municipality: string;
  state_uf: string;
  warning_note: string | null;
  suspension_reason: string | null;
  updated_at: string | null;
}

export interface PublicClaimInfo {
  is_claimed: boolean;
  is_ready_for_claim: boolean;
  claim_ready_at: string | null;
  claimed_at: string | null;
  seller_company: PublicCompanyNode | null;
}

export interface PublicLookupFoundData {
  found: true;
  certificate: PublicCertificateSummary;
  origin_company: PublicCompanyNode;
  current_custodian: PublicCompanyNode;
  root_certificate: PublicLineageNode;
  parent_certificate: PublicLineageNode | null;
  ancestors: PublicLineageNode[];
  direct_children_count: number;
  direct_children: PublicLineageNode[];
  pending_transfer: PublicPendingTransfer | null;
  timeline: PublicTimelineEvent[];
  skipped_stages: ChainStage[];
  is_direct_domestic_sale: boolean;
  retroactive_warnings: PublicRetroactiveWarning[];
  claim_info: PublicClaimInfo;
}

export interface PublicLookupNotFoundData {
  found: false;
  reason: 'invalid_code' | 'not_found' | 'unavailable';
  certificate_code: string;
  message: string;
}

export type PublicLookupResult = PublicLookupFoundData | PublicLookupNotFoundData;

export const publicLookupRequestSchema = z.object({
  code: z
    .string({ error: 'Informe o código do certificado.' })
    .trim()
    .min(1, 'Informe o código numérico do certificado.')
    .max(32, 'O código informado excede o tamanho permitido.'),
});

export type PublicLookupRequestInput = z.infer<typeof publicLookupRequestSchema>;

export type ParsedPublicLookupCode =
  | {
      ok: true;
      digits: string;
      formatted: string;
    }
  | {
      ok: false;
      digits: string;
      error: string;
    };

/**
 * Normalizes and validates a certificate number in memory using the locked Damm check digit
 * before issuing any public BFF request or PostgreSQL lookup.
 */
export function parsePublicLookupCode(
  rawInput: string,
  expectedLength?: number,
): ParsedPublicLookupCode {
  const targetLength = getCertCodeLength(expectedLength);
  const digits = normalizeCertificateDigits(rawInput);

  if (!digits) {
    return {
      ok: false,
      digits: '',
      error: 'Informe o código numérico do certificado carimbado na pedra.',
    };
  }

  if (digits.length !== targetLength) {
    return {
      ok: false,
      digits,
      error: `O código do certificado deve conter exatamente ${targetLength} dígitos numéricos.`,
    };
  }

  if (!isValidDamm(digits, targetLength)) {
    return {
      ok: false,
      digits,
      error: 'Dígito verificador Damm inválido. Confira os números carimbados na peça.',
    };
  }

  return {
    ok: true,
    digits,
    formatted: formatCertificateCode(digits),
  };
}

/**
 * Formats intentionally skipped domestic/export stages into a clear pt-BR consumer badge
 * so direct national sales never look like incomplete provenance.
 */
export function formatSkippedStagesSummary(
  skippedStages: readonly ChainStage[],
  isDirectDomesticSale?: boolean,
): { badge: string; detail: string } | null {
  if (!skippedStages || skippedStages.length === 0) {
    return null;
  }

  const stageNames = skippedStages.map((stage) => CHAIN_STAGE_LABELS[stage] ?? stage);
  const formattedList =
    stageNames.length === 1
      ? stageNames[0]
      : `${stageNames.slice(0, -1).join(', ')} e ${stageNames[stageNames.length - 1]}`;

  const detail =
    isDirectDomesticSale || skippedStages.includes('importadora')
      ? `Etapas omitidas na rota direta: ${formattedList}.`
      : `Etapa intermediária não utilizada: ${formattedList}.`;

  return {
    badge: SKIPPED_DOMESTIC_STAGE_BADGE,
    detail,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeCompanyNode(raw: unknown): PublicCompanyNode | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.trade_name !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    trade_name: raw.trade_name,
    role: raw.role as CompanyRole,
    municipality: typeof raw.municipality === 'string' ? raw.municipality : '',
    state_uf: typeof raw.state_uf === 'string' ? raw.state_uf : '',
    status: (typeof raw.status === 'string' ? raw.status : 'approved') as CompanyStatus,
  };
}

function normalizeCertificateNode(raw: unknown): PublicCertificateSummary | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.certificate_code !== 'string') {
    return null;
  }

  return {
    id: raw.id,
    certificate_code: raw.certificate_code,
    parent_id: typeof raw.parent_id === 'string' ? raw.parent_id : null,
    root_id: typeof raw.root_id === 'string' ? raw.root_id : raw.id,
    depth: Number(raw.depth ?? 0),
    current_stage: raw.current_stage as ChainStage,
    status: raw.status as CertificateStatus,
    initial_weight_kg: Number(raw.initial_weight_kg ?? 0),
    allocated_weight_kg: Number(raw.allocated_weight_kg ?? 0),
    waste_weight_kg: Number(raw.waste_weight_kg ?? 0),
    area_m2: raw.area_m2 === null || raw.area_m2 === undefined ? null : Number(raw.area_m2),
    thickness_mm:
      raw.thickness_mm === null || raw.thickness_mm === undefined
        ? null
        : Number(raw.thickness_mm),
    dimensions_cm: typeof raw.dimensions_cm === 'string' ? raw.dimensions_cm : null,
    piece_count:
      raw.piece_count === null || raw.piece_count === undefined ? null : Number(raw.piece_count),
    stone_variety: typeof raw.stone_variety === 'string' ? raw.stone_variety : '',
    quarry_lot_ref: typeof raw.quarry_lot_ref === 'string' ? raw.quarry_lot_ref : null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : '',
  };
}

function normalizeStageArray(raw: unknown): ChainStage[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is ChainStage => typeof item === 'string');
}

function normalizePendingTransfer(raw: unknown): PublicPendingTransfer | null {
  if (!isRecord(raw) || typeof raw.id !== 'string') {
    return null;
  }
  const fromCompany = normalizeCompanyNode(raw.from_company);
  const toCompany = normalizeCompanyNode(raw.to_company);
  if (!fromCompany || !toCompany) {
    return null;
  }

  return {
    id: raw.id,
    status: raw.status as TransferStatus,
    from_stage: raw.from_stage as ChainStage,
    to_stage: raw.to_stage as ChainStage,
    initiated_at: typeof raw.initiated_at === 'string' ? raw.initiated_at : '',
    from_company: fromCompany,
    to_company: toCompany,
  };
}

function normalizeTimeline(raw: unknown): PublicTimelineEvent[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter(isRecord)
    .map((entry) => ({
      id: Number(entry.id ?? 0),
      event_type: typeof entry.event_type === 'string' ? entry.event_type : '',
      certificate_id: typeof entry.certificate_id === 'string' ? entry.certificate_id : '',
      certificate_code: typeof entry.certificate_code === 'string' ? entry.certificate_code : '',
      certificate_depth: Number(entry.certificate_depth ?? 0),
      from_stage: typeof entry.from_stage === 'string' ? (entry.from_stage as ChainStage) : null,
      to_stage: typeof entry.to_stage === 'string' ? (entry.to_stage as ChainStage) : null,
      created_at: typeof entry.created_at === 'string' ? entry.created_at : '',
      actor_company: normalizeCompanyNode(entry.actor_company),
      from_company: normalizeCompanyNode(entry.from_company),
      to_company: normalizeCompanyNode(entry.to_company),
      skipped_stages: normalizeStageArray(entry.skipped_stages),
    }));
}

function normalizeWarnings(raw: unknown): PublicRetroactiveWarning[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((entry): entry is Record<string, unknown> => isRecord(entry) && typeof entry.company_id === 'string')
    .map((entry) => ({
      company_id: String(entry.company_id),
      trade_name: typeof entry.trade_name === 'string' ? entry.trade_name : '',
      role: entry.role as CompanyRole,
      municipality: typeof entry.municipality === 'string' ? entry.municipality : '',
      state_uf: typeof entry.state_uf === 'string' ? entry.state_uf : '',
      warning_note: typeof entry.warning_note === 'string' ? entry.warning_note : null,
      suspension_reason:
        typeof entry.suspension_reason === 'string' ? entry.suspension_reason : null,
      updated_at: typeof entry.updated_at === 'string' ? entry.updated_at : null,
    }));
}

function normalizeClaimInfo(
  raw: unknown,
  certificate: PublicCertificateSummary,
): PublicClaimInfo {
  if (!isRecord(raw)) {
    return {
      is_claimed: certificate.status === 'claimed',
      is_ready_for_claim: certificate.status === 'ready_for_claim',
      claim_ready_at: null,
      claimed_at: certificate.status === 'claimed' ? certificate.updated_at : null,
      seller_company: null,
    };
  }

  return {
    is_claimed:
      typeof raw.is_claimed === 'boolean' ? raw.is_claimed : certificate.status === 'claimed',
    is_ready_for_claim:
      typeof raw.is_ready_for_claim === 'boolean'
        ? raw.is_ready_for_claim
        : certificate.status === 'ready_for_claim',
    claim_ready_at: typeof raw.claim_ready_at === 'string' ? raw.claim_ready_at : null,
    claimed_at:
      typeof raw.claimed_at === 'string'
        ? raw.claimed_at
        : certificate.status === 'claimed'
          ? certificate.updated_at
          : null,
    seller_company: normalizeCompanyNode(raw.seller_company),
  };
}

/**
 * Normalizes and validates the JSONB payload returned by lookup_certificate_public.
 */
export function parsePublicLookupRpcPayload(raw: Json | unknown): PublicLookupResult {
  if (!isRecord(raw) || typeof raw.found !== 'boolean') {
    return {
      found: false,
      reason: 'unavailable',
      certificate_code: '',
      message: 'Não foi possível interpretar a resposta do registro de rastreabilidade.',
    };
  }

  if (raw.found === false) {
    const code = typeof raw.certificate_code === 'string' ? raw.certificate_code : '';
    const reason =
      raw.reason === 'invalid_code' || raw.reason === 'not_found'
        ? raw.reason
        : 'unavailable';

    const defaultMessage =
      reason === 'invalid_code'
        ? 'Código numérico ou dígito verificador Damm inválido.'
        : reason === 'not_found'
          ? 'Certificado não encontrado na base oficial de Pedras de São Thomé.'
          : 'Não foi possível consultar o registro público no momento.';

    return {
      found: false,
      reason,
      certificate_code: code,
      message: defaultMessage,
    };
  }

  const certificate = normalizeCertificateNode(raw.certificate);
  const originCompany = normalizeCompanyNode(raw.origin_company);
  const currentCustodian = normalizeCompanyNode(raw.current_custodian);
  const rootCertificate = normalizeCertificateNode(raw.root_certificate) ?? certificate;

  if (!certificate || !originCompany || !currentCustodian || !rootCertificate) {
    return {
      found: false,
      reason: 'unavailable',
      certificate_code: '',
      message: 'Os dados públicos do certificado estão incompletos no momento.',
    };
  }

  const ancestors = Array.isArray(raw.ancestors)
    ? raw.ancestors
        .map(normalizeCertificateNode)
        .filter((node): node is PublicLineageNode => node !== null)
    : [];

  const directChildren = Array.isArray(raw.direct_children)
    ? raw.direct_children
        .map(normalizeCertificateNode)
        .filter((node): node is PublicLineageNode => node !== null)
    : [];

  const skippedStages = normalizeStageArray(raw.skipped_stages);

  return {
    found: true,
    certificate,
    origin_company: originCompany,
    current_custodian: currentCustodian,
    root_certificate: rootCertificate,
    parent_certificate: normalizeCertificateNode(raw.parent_certificate),
    ancestors,
    direct_children_count: Number(raw.direct_children_count ?? directChildren.length),
    direct_children: directChildren,
    pending_transfer: normalizePendingTransfer(raw.pending_transfer),
    timeline: normalizeTimeline(raw.timeline),
    skipped_stages: skippedStages,
    is_direct_domestic_sale: Boolean(raw.is_direct_domestic_sale),
    retroactive_warnings: normalizeWarnings(raw.retroactive_warnings),
    claim_info: normalizeClaimInfo(raw.claim_info, certificate),
  };
}
