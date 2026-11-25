import {
  extractDigitCandidates,
  formatCertificateCode,
  getCertCodeLength,
  isValidDamm,
  levenshteinDistance,
  normalizeCertificateDigits,
  type DammCandidateMatch,
} from '@/lib/damm/damm';

export type OcrProviderId = 'google-vision' | 'gemini' | 'tesseract';

export type OcrMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export const DEFAULT_USD_TO_BRL = 5.8;

export const OCR_COST_USD_PER_1K: Record<OcrProviderId, number> = {
  'google-vision': 1.5,
  gemini: 0.2,
  tesseract: 0,
};

export const OCR_COST_BRL_PER_1K: Record<OcrProviderId, number> = {
  'google-vision': Number((OCR_COST_USD_PER_1K['google-vision'] * DEFAULT_USD_TO_BRL).toFixed(2)),
  gemini: Number((OCR_COST_USD_PER_1K.gemini * DEFAULT_USD_TO_BRL).toFixed(2)),
  tesseract: 0,
};

export interface OcrProviderInput {
  buffer: Uint8Array;
  mimeType: OcrMimeType;
  codeLength?: number;
  expectedCode?: string;
}

export interface OcrCandidateResult {
  digits: string;
  formatted: string;
  validDamm: boolean;
  source: DammCandidateMatch['source'] | 'structured';
  editDistance: number | null;
}

export interface OcrProviderResult {
  providerId: OcrProviderId;
  label: string;
  enabled: boolean;
  skippedReason?: string;
  error?: string;
  rawText: string;
  normalizedDigits: string;
  formattedCode: string;
  validDamm: boolean;
  candidates: OcrCandidateResult[];
  latencyMs: number;
  estimatedCostBrlPer1k: number;
  editDistance: number | null;
  exactMatch: boolean;
  preprocessed?: boolean;
}

export interface OcrProvider {
  id: OcrProviderId;
  label: string;
  enabled: boolean;
  disabledReason?: string;
  recognize(input: OcrProviderInput): Promise<OcrProviderResult>;
}

export interface BuildProviderResultParams {
  providerId: OcrProviderId;
  label: string;
  rawText: string;
  structuredCandidates?: string[];
  latencyMs: number;
  codeLength?: number;
  expectedCode?: string;
  estimatedCostBrlPer1k?: number;
  enabled?: boolean;
  skippedReason?: string;
  error?: string;
  preprocessed?: boolean;
}

const SOURCE_RANK: Record<OcrCandidateResult['source'], number> = {
  structured: 0,
  'exact-token': 1,
  'joined-digits': 2,
  'sliding-window': 3,
};

/**
 * Resolves the USD-to-BRL conversion rate from environment or falls back to 5.80.
 */
export function getUsdToBrlRate(env?: Record<string, string | undefined>): number {
  const sourceEnv =
    env ?? (typeof process !== 'undefined' && process.env ? process.env : undefined);
  const raw = sourceEnv?.OCR_USD_TO_BRL?.trim();
  if (!raw) {
    return DEFAULT_USD_TO_BRL;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_USD_TO_BRL;
  }
  return parsed;
}

/**
 * Computes estimated cost in BRL per 1,000 OCR scans for a given provider.
 */
export function estimateCostBrlPer1k(
  providerId: OcrProviderId,
  usdToBrlRate = getUsdToBrlRate(),
): number {
  return Number((OCR_COST_USD_PER_1K[providerId] * usdToBrlRate).toFixed(2));
}

/**
 * Normalizes raw + structured OCR text into Damm-ranked candidate results without mutating
 * invalid digits into guessed valid codes.
 */
export function buildProviderResult(params: BuildProviderResultParams): OcrProviderResult {
  const enabled = params.enabled ?? true;
  const estimatedCostBrlPer1k =
    params.estimatedCostBrlPer1k ?? estimateCostBrlPer1k(params.providerId);
  const latencyMs = Math.max(0, Math.round(params.latencyMs));

  if (!enabled || params.error) {
    return {
      providerId: params.providerId,
      label: params.label,
      enabled,
      ...(params.skippedReason ? { skippedReason: params.skippedReason } : {}),
      ...(params.error ? { error: params.error } : {}),
      rawText: params.rawText,
      normalizedDigits: '',
      formattedCode: '',
      validDamm: false,
      candidates: [],
      latencyMs,
      estimatedCostBrlPer1k,
      editDistance: null,
      exactMatch: false,
      ...(params.preprocessed !== undefined ? { preprocessed: params.preprocessed } : {}),
    };
  }

  const targetLength = getCertCodeLength(params.codeLength);
  const expectedDigits = params.expectedCode ? normalizeCertificateDigits(params.expectedCode) : '';
  const merged = new Map<string, OcrCandidateResult>();

  const addCandidate = (
    digits: string,
    source: OcrCandidateResult['source'],
  ): void => {
    if (digits.length !== targetLength) {
      return;
    }
    const existing = merged.get(digits);
    if (existing) {
      if (SOURCE_RANK[source] < SOURCE_RANK[existing.source]) {
        existing.source = source;
      }
      return;
    }
    merged.set(digits, {
      digits,
      formatted: formatCertificateCode(digits),
      validDamm: isValidDamm(digits, targetLength),
      source,
      editDistance: expectedDigits ? levenshteinDistance(digits, expectedDigits) : null,
    });
  };

  for (const rawCandidate of params.structuredCandidates ?? []) {
    const clean = normalizeCertificateDigits(rawCandidate);
    if (clean.length === targetLength) {
      addCandidate(clean, 'structured');
    } else if (clean.length > targetLength) {
      for (const extracted of extractDigitCandidates(rawCandidate, targetLength)) {
        addCandidate(extracted.digits, extracted.source);
      }
    }
  }

  for (const extracted of extractDigitCandidates(params.rawText, targetLength)) {
    addCandidate(extracted.digits, extracted.source);
  }

  const candidates = Array.from(merged.values()).sort((a, b) => {
    if (a.validDamm !== b.validDamm) {
      return a.validDamm ? -1 : 1;
    }
    return SOURCE_RANK[a.source] - SOURCE_RANK[b.source];
  });

  const bestCandidate = candidates[0];
  const fallbackDigits = normalizeCertificateDigits(params.rawText);
  const normalizedDigits = bestCandidate ? bestCandidate.digits : fallbackDigits;
  const formattedCode = normalizedDigits ? formatCertificateCode(normalizedDigits) : '';
  const validDamm = bestCandidate
    ? bestCandidate.validDamm
    : isValidDamm(normalizedDigits, targetLength);
  const editDistance =
    expectedDigits && normalizedDigits
      ? levenshteinDistance(normalizedDigits, expectedDigits)
      : null;
  const exactMatch = Boolean(expectedDigits && normalizedDigits === expectedDigits);

  return {
    providerId: params.providerId,
    label: params.label,
    enabled: true,
    rawText: params.rawText,
    normalizedDigits,
    formattedCode,
    validDamm,
    candidates,
    latencyMs,
    estimatedCostBrlPer1k,
    editDistance,
    exactMatch,
    ...(params.preprocessed !== undefined ? { preprocessed: params.preprocessed } : {}),
  };
}
