import { GoogleGenAI } from '@google/genai';
import * as z from 'zod';
import {
  buildProviderResult,
  estimateCostBrlPer1k,
  getUsdToBrlRate,
  type OcrProvider,
  type OcrProviderInput,
  type OcrProviderResult,
} from '@/lib/ocr/types';

export const DEFAULT_GEMINI_OCR_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_TIMEOUT_MS = 15_000;

const GeminiOcrOutputSchema = z.object({
  rawText: z.string().describe('Texto bruto exato visível na borda carimbada da pedra.'),
  candidates: z
    .array(z.string())
    .max(10)
    .describe('Lista ordenada dos candidatos numéricos lidos do carimbo.'),
  confidence: z.enum(['high', 'medium', 'low']),
});

const GEMINI_RESPONSE_JSON_SCHEMA = z.toJSONSchema(GeminiOcrOutputSchema);

export interface GeminiProviderOptions {
  apiKey?: string;
  model?: string;
  env?: Record<string, string | undefined>;
  timeoutMs?: number;
  usdToBrlRate?: number;
}

function assertServerRuntime(): void {
  if (typeof window !== 'undefined') {
    throw new Error(
      'O adaptador Gemini só pode ser executado no servidor (browser bloqueado por segurança).',
    );
  }
}

/**
 * Creates the server-only Gemini Flash-Lite @google/genai structured JSON OCR adapter.
 */
export function createGeminiProvider(options?: GeminiProviderOptions): OcrProvider {
  assertServerRuntime();

  const sourceEnv = options?.env ?? process.env;
  const apiKey = (options?.apiKey ?? sourceEnv.GEMINI_API_KEY ?? '').trim();
  const model =
    (options?.model ?? sourceEnv.GEMINI_OCR_MODEL ?? '').trim() || DEFAULT_GEMINI_OCR_MODEL;
  const enabled = apiKey.length > 0;
  const usdToBrlRate = options?.usdToBrlRate ?? getUsdToBrlRate(sourceEnv);
  const estimatedCost = estimateCostBrlPer1k('gemini', usdToBrlRate);
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    id: 'gemini',
    label: `Gemini (${model})`,
    enabled,
    disabledReason: enabled ? undefined : 'GEMINI_API_KEY não configurada.',
    async recognize(input: OcrProviderInput): Promise<OcrProviderResult> {
      assertServerRuntime();

      if (!enabled) {
        return buildProviderResult({
          providerId: 'gemini',
          label: `Gemini (${model})`,
          rawText: '',
          latencyMs: 0,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          enabled: false,
          skippedReason: 'GEMINI_API_KEY não configurada.',
        });
      }

      const startedAt = performance.now();
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { timeout: timeoutMs },
        });

        const base64Data = Buffer.from(input.buffer).toString('base64');
        const prompt =
          'Leia o código numérico carimbado a tinta na borda de 1 cm desta pedra de São Thomé. ' +
          'Transcreva exatamente os dígitos visíveis (com ou sem hífens) sem inventar ou corrigir dígitos faltantes.';

        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: input.mimeType,
                    data: base64Data,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          config: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseJsonSchema: GEMINI_RESPONSE_JSON_SCHEMA,
            abortSignal: AbortSignal.timeout(timeoutMs),
          },
        });

        const latencyMs = performance.now() - startedAt;
        const responseText = response.text?.trim() ?? '';

        if (!responseText) {
          return buildProviderResult({
            providerId: 'gemini',
            label: `Gemini (${model})`,
            rawText: '',
            latencyMs,
            codeLength: input.codeLength,
            expectedCode: input.expectedCode,
            estimatedCostBrlPer1k: estimatedCost,
            error: 'Gemini retornou resposta vazia.',
          });
        }

        try {
          const parsedJson = JSON.parse(responseText) as unknown;
          const validated = GeminiOcrOutputSchema.safeParse(parsedJson);
          if (validated.success) {
            return buildProviderResult({
              providerId: 'gemini',
              label: `Gemini (${model})`,
              rawText: validated.data.rawText || validated.data.candidates.join(' '),
              structuredCandidates: validated.data.candidates,
              latencyMs,
              codeLength: input.codeLength,
              expectedCode: input.expectedCode,
              estimatedCostBrlPer1k: estimatedCost,
              preprocessed: false,
            });
          }
        } catch {
          // Fall back to raw text extraction if model emitted plain text.
        }

        return buildProviderResult({
          providerId: 'gemini',
          label: `Gemini (${model})`,
          rawText: responseText,
          latencyMs,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          preprocessed: false,
        });
      } catch (error) {
        const latencyMs = performance.now() - startedAt;
        return buildProviderResult({
          providerId: 'gemini',
          label: `Gemini (${model})`,
          rawText: '',
          latencyMs,
          codeLength: input.codeLength,
          expectedCode: input.expectedCode,
          estimatedCostBrlPer1k: estimatedCost,
          error: error instanceof Error ? error.message : 'Falha ao consultar Gemini.',
        });
      }
    },
  };
}
