import { NextResponse } from 'next/server';
import { getCertCodeLength, normalizeCertificateDigits } from '@/lib/damm/damm';
import { MAX_OCR_PAYLOAD_BYTES } from '@/lib/ocr/crop';
import { runProductionOcr } from '@/lib/ocr/production';
import type { OcrMimeType } from '@/lib/ocr/types';
import { checkPublicOcrRateLimit, extractClientIp } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

const ALLOWED_MIME_TYPES = new Set<OcrMimeType>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function isBlobLike(value: unknown): value is Blob {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Blob).arrayBuffer === 'function' &&
    typeof (value as Blob).size === 'number'
  );
}

/**
 * Rate-limited BFF endpoint for 1 cm stone-edge strip OCR (<= 300 KB).
 * Always returns requiresUserConfirmation: true so digits are never auto-submitted.
 */
export async function POST(request: Request): Promise<Response> {
  const clientIp = extractClientIp(request);
  const rateLimit = await checkPublicOcrRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: 'Limite temporário de leituras por câmera atingido. Aguarde antes de tentar novamente.',
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Corpo multipart/form-data inválido.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const imageEntry = formData.get('image');
  if (!isBlobLike(imageEntry) || imageEntry.size <= 0) {
    return NextResponse.json(
      { ok: false, error: 'Nenhuma imagem válida enviada no campo "image".' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const normalizedMime = (imageEntry.type || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime as OcrMimeType)) {
    return NextResponse.json(
      { ok: false, error: 'Formato de imagem não suportado. Envie JPEG, PNG ou WebP.' },
      { status: 415, headers: NO_STORE_HEADERS },
    );
  }

  if (imageEntry.size > MAX_OCR_PAYLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Recorte excede o limite de 300 KB.' },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }

  const buffer = new Uint8Array(await imageEntry.arrayBuffer());
  if (buffer.byteLength === 0) {
    return NextResponse.json(
      { ok: false, error: 'Arquivo de imagem vazio.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  if (buffer.byteLength > MAX_OCR_PAYLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Recorte excede o limite de 300 KB.' },
      { status: 413, headers: NO_STORE_HEADERS },
    );
  }

  const rawExpected = formData.get('expectedCode');
  const expectedDigits =
    typeof rawExpected === 'string' ? normalizeCertificateDigits(rawExpected) : '';
  const certCodeLength = getCertCodeLength();

  const ocrResponse = await runProductionOcr({
    buffer,
    mimeType: normalizedMime as OcrMimeType,
    codeLength: certCodeLength,
    ...(expectedDigits ? { expectedCode: expectedDigits } : {}),
  });

  if (!ocrResponse.ok || !ocrResponse.result) {
    return NextResponse.json(
      {
        ok: false,
        error:
          ocrResponse.error ??
          'Não foi possível ler o carimbo automaticamente. Digite os dígitos manualmente.',
        attemptedProviders: ocrResponse.attemptedProviders,
        requiresUserConfirmation: true,
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      payloadBytes: buffer.byteLength,
      certCodeLength,
      providerUsed: ocrResponse.providerUsed,
      attemptedProviders: ocrResponse.attemptedProviders,
      requiresUserConfirmation: true,
      result: ocrResponse.result,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
