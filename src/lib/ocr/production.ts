import 'server-only';
import { getOcrProviders, type OcrEnv } from '@/lib/ocr/registry';
import type { OcrProviderId, OcrProviderInput, OcrProviderResult } from '@/lib/ocr/types';

const DEFAULT_PROVIDER_ORDER: readonly OcrProviderId[] = [
  'google-vision',
  'gemini',
  'tesseract',
];

export interface RunProductionOcrOptions {
  env?: OcrEnv;
}

export interface ProductionOcrResponse {
  ok: boolean;
  providerUsed: OcrProviderId | null;
  attemptedProviders: OcrProviderId[];
  requiresUserConfirmation: true;
  result: OcrProviderResult | null;
  error?: string;
}

/**
 * Resolves the production OCR provider fallback order honoring OCR_PRIMARY_PROVIDER
 * (defaulting to google-vision -> gemini -> tesseract).
 */
export function getProductionOcrProviderOrder(env: OcrEnv = process.env): OcrProviderId[] {
  const configuredPrimary = env.OCR_PRIMARY_PROVIDER?.trim().toLowerCase() as
    | OcrProviderId
    | undefined;

  if (configuredPrimary && DEFAULT_PROVIDER_ORDER.includes(configuredPrimary)) {
    return [
      configuredPrimary,
      ...DEFAULT_PROVIDER_ORDER.filter((id) => id !== configuredPrimary),
    ];
  }

  return [...DEFAULT_PROVIDER_ORDER];
}

/**
 * Runs enabled OCR providers in configured priority order, preferring the first valid Damm
 * reading without silently mutating invalid digits and always requiring user confirmation.
 */
export async function runProductionOcr(
  input: OcrProviderInput,
  options?: RunProductionOcrOptions,
): Promise<ProductionOcrResponse> {
  const env = options?.env ?? process.env;
  const order = getProductionOcrProviderOrder(env);
  const providersById = new Map(getOcrProviders(env).map((provider) => [provider.id, provider]));

  const attemptedProviders: OcrProviderId[] = [];
  let bestFallbackResult: OcrProviderResult | null = null;
  let lastError: string | undefined;

  for (const providerId of order) {
    const provider = providersById.get(providerId);
    if (!provider || !provider.enabled) {
      continue;
    }

    attemptedProviders.push(providerId);

    let outcome: OcrProviderResult;
    try {
      outcome = await provider.recognize(input);
    } catch (error) {
      lastError =
        error instanceof Error ? error.message : 'Erro inesperado no motor de OCR.';
      continue;
    }

    if (outcome.error) {
      lastError = outcome.error;
      continue;
    }

    if (outcome.validDamm) {
      return {
        ok: true,
        providerUsed: providerId,
        attemptedProviders,
        requiresUserConfirmation: true,
        result: outcome,
      };
    }

    if (
      !bestFallbackResult ||
      (outcome.candidates.length > 0 && bestFallbackResult.candidates.length === 0) ||
      (outcome.normalizedDigits.length > 0 && bestFallbackResult.normalizedDigits.length === 0)
    ) {
      bestFallbackResult = outcome;
    }
  }

  if (bestFallbackResult) {
    return {
      ok: true,
      providerUsed: bestFallbackResult.providerId,
      attemptedProviders,
      requiresUserConfirmation: true,
      result: bestFallbackResult,
    };
  }

  return {
    ok: false,
    providerUsed: null,
    attemptedProviders,
    requiresUserConfirmation: true,
    result: null,
    error:
      lastError ??
      'Nenhum provedor de OCR disponível conseguiu ler o carimbo da pedra.',
  };
}
