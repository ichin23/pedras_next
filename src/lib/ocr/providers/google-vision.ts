import {
  buildProviderResult,
  estimateCostBrlPer1k,
  getUsdToBrlRate,
  type OcrProvider,
  type OcrProviderInput,
  type OcrProviderResult,
} from '@/lib/ocr/types';

const VISION_ANNOTATE_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';
const DEFAULT_TIMEOUT_MS = 15_000;

export interface GoogleVisionProviderOptions {
  apiKey?: string;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  usdToBrlRate?: number;
}

interface VisionAnnotateResponse {
  responses?: Array<{
    fullTextAnnotation?: { text?: string };
    textAnnotations?: Array<{ description?: string }>;
    error?: { code?: number; message?: string };
  }>;
}

function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new Error(
      'O adaptador Google Cloud Vision só pode ser executado no servidor (browser bloqueado por segurança).',
    );
  }
}

/**
 * Creates the server-only Google Cloud Vision TEXT_DETECTION REST adapter.
 */
export function createGoogleVisionProvider(
  options?: GoogleVisionProviderOptions,
): OcrProvider {
  assertServerRuntime();

  const sourceEnv = options?.env ?? process.env;
  const apiKey = (options?.apiKey ?? sourceEnv.GOOGLE_CLOUD_VISION_API_KEY ?? '').trim();
  const enabled = apiKey.length > 0;
  const usdToBrlRate = options?.usdToBrlRate ?? getUsdToBrlRate(sourceEnv);
  const estimatedCost = estimateCostBrlPer1k('google-vision', usdToBrlRate);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options?.fetchFn ?? globalThis.fetch;

  return {
    id: 'google-vision',
    label: 'Google Cloud Vision (TEXT_DETECTION)',
    enabled,
    disabledReason: enabled ? undefined : 'GOOGLE_CLOUD_VISION_API_KEY não configurada.',
    async recognize(input: OcrProviderInput): Promise<OcrProviderResult> {
      assertServerRuntime();

      if (!enabled) {
        return buildProviderResult({
          providerId: 'google-vision',
          label: 'Google Cloud Vision (TEXT_DETECTION)',
          rawText: '',
          latencyMs: 0,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          enabled: false,
          skippedReason: 'GOOGLE_CLOUD_VISION_API_KEY não configurada.',
        });
      }

      const startedAt = performance.now();
      try {
        const base64Content = Buffer.from(input.buffer).toString('base64');
        const response = await fetchImpl(
          `${VISION_ANNOTATE_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              requests: [
                {
                  image: { content: base64Content },
                  features: [{ type: 'TEXT_DETECTION', maxResults: 10 }],
                },
              ],
            }),
            signal: AbortSignal.timeout(timeoutMs),
          },
        );

        const latencyMs = performance.now() - startedAt;

        if (!response.ok) {
          const errorDetail = await response.text().catch(() => '');
          return buildProviderResult({
            providerId: 'google-vision',
            label: 'Google Cloud Vision (TEXT_DETECTION)',
            rawText: '',
            latencyMs,
            codeLength: input.codeLength,
            expectedCode: input.expectedCode,
            estimatedCostBrlPer1k: estimatedCost,
            error: `Google Cloud Vision HTTP ${response.status}${errorDetail ? `: ${errorDetail.slice(0, 160)}` : ''}`,
          });
        }

        const payload = (await response.json()) as VisionAnnotateResponse;
        const firstResponse = payload.responses?.[0];

        if (firstResponse?.error?.message) {
          return buildProviderResult({
            providerId: 'google-vision',
            label: 'Google Cloud Vision (TEXT_DETECTION)',
            rawText: '',
            latencyMs,
            codeLength: input.codeLength,
            expectedCode: input.expectedCode,
            estimatedCostBrlPer1k: estimatedCost,
            error: firstResponse.error.message,
          });
        }

        const rawText =
          firstResponse?.fullTextAnnotation?.text ||
          firstResponse?.textAnnotations?.[0]?.description ||
          '';

        return buildProviderResult({
          providerId: 'google-vision',
          label: 'Google Cloud Vision (TEXT_DETECTION)',
          rawText,
          latencyMs,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          preprocessed: false,
        });
      } catch (error) {
        const latencyMs = performance.now() - startedAt;
        return buildProviderResult({
          providerId: 'google-vision',
          label: 'Google Cloud Vision (TEXT_DETECTION)',
          rawText: '',
          latencyMs,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          error: error instanceof Error ? error.message : 'Falha ao consultar Google Cloud Vision.',
        });
      }
    },
  };
}
