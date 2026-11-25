import { createGeminiProvider } from '@/lib/ocr/providers/gemini';
import { createGoogleVisionProvider } from '@/lib/ocr/providers/google-vision';
import { createTesseractNodeProvider } from '@/lib/ocr/providers/tesseract-node';
import {
  buildProviderResult,
  estimateCostBrlPer1k,
  getUsdToBrlRate,
  type OcrProvider,
  type OcrProviderId,
  type OcrProviderInput,
  type OcrProviderResult,
} from '@/lib/ocr/types';

export type OcrEnv = Record<string, string | undefined>;

export interface RunOcrBenchmarkOptions {
  includeDisabled?: boolean;
  providerIds?: OcrProviderId[];
  env?: OcrEnv;
  usdToBrlRate?: number;
}

function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new Error(
      'O registro de provedores OCR só pode ser executado no servidor/CLI.',
    );
  }
}

/**
 * Returns all OCR providers configured from environment variables (cloud adapters gated by keys;
 * local Node Tesseract always active).
 */
export function getOcrProviders(env: OcrEnv = process.env): OcrProvider[] {
  assertServerRuntime();
  const usdToBrlRate = getUsdToBrlRate(env);

  return [
    createGoogleVisionProvider({ env, usdToBrlRate }),
    createGeminiProvider({ env, usdToBrlRate }),
    createTesseractNodeProvider(),
  ];
}

/**
 * Returns only currently enabled OCR providers.
 */
export function getEnabledOcrProviders(env: OcrEnv = process.env): OcrProvider[] {
  assertServerRuntime();
  return getOcrProviders(env).filter((provider) => provider.enabled);
}

/**
 * Runs selected OCR providers against an image buffer, returning structured skipped records
 * for unconfigured cloud adapters when includeDisabled is true.
 */
export async function runOcrBenchmarkForImage(
  input: OcrProviderInput,
  options?: RunOcrBenchmarkOptions,
): Promise<OcrProviderResult[]> {
  assertServerRuntime();

  const env = options?.env ?? process.env;
  const usdToBrlRate = options?.usdToBrlRate ?? getUsdToBrlRate(env);
  const allProviders = getOcrProviders(env);
  const allowedIds = options?.providerIds ? new Set<OcrProviderId>(options.providerIds) : null;
  const selectedProviders = allowedIds
    ? allProviders.filter((provider) => allowedIds.has(provider.id))
    : allProviders;

  const tasks = selectedProviders.map(async (provider): Promise<OcrProviderResult | null> => {
    if (!provider.enabled) {
      if (!options?.includeDisabled) {
        return null;
      }
      return buildProviderResult({
        providerId: provider.id,
        label: provider.label,
        rawText: '',
        latencyMs: 0,
        codeLength: input.codeLength,
        expectedCode: input.expectedCode,
        estimatedCostBrlPer1k: estimateCostBrlPer1k(provider.id, usdToBrlRate),
        enabled: false,
        skippedReason: provider.disabledReason ?? 'Provedor desabilitado.',
      });
    }

    try {
      return await provider.recognize(input);
    } catch (error) {
      return buildProviderResult({
        providerId: provider.id,
        label: provider.label,
        rawText: '',
        latencyMs: 0,
        codeLength: input.codeLength,
        expectedCode: input.expectedCode,
        estimatedCostBrlPer1k: estimateCostBrlPer1k(provider.id, usdToBrlRate),
        error: error instanceof Error ? error.message : 'Erro inesperado no provedor OCR.',
      });
    }
  });

  const results = await Promise.all(tasks);
  return results.filter((item): item is OcrProviderResult => item !== null);
}
