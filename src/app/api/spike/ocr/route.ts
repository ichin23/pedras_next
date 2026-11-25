import { NextResponse } from 'next/server';
import { getCertCodeLength, normalizeCertificateDigits } from '@/lib/damm/damm';
import { MAX_OCR_PAYLOAD_BYTES } from '@/lib/ocr/crop';
import { runOcrBenchmarkForImage } from '@/lib/ocr/registry';
import type { OcrMimeType } from '@/lib/ocr/types';

export const dynamic = 'force-dynamic';

const ALLOWED_MIME_TYPES = new Set<OcrMimeType>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function isSpikeEnabled(): boolean {
  return process.env.ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production';
}

function isBlobLike(value: unknown): value is Blob {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Blob).arrayBuffer === 'function' &&
    typeof (value as Blob).size === 'number'
  );
}

/**
 * Environment-gated BFF endpoint for Phase 1 empirical OCR benchmarking on 1 cm
 * stone-edge strip crops (<= 300 KB).
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSpikeEnabled()) {
    return NextResponse.json(
      { error: 'Spike OCR desabilitado em produção.' },
      { status: 404 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: 'Corpo multipart/form-data inválido.' },
      { status: 400 },
    );
  }

  const imageEntry = formData.get('image');
  if (!isBlobLike(imageEntry) || imageEntry.size <= 0) {
    return NextResponse.json(
      { error: 'Nenhuma imagem válida enviada no campo "image".' },
      { status: 400 },
    );
  }

  const normalizedMime = (imageEntry.type || '').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime as OcrMimeType)) {
    return NextResponse.json(
      { error: 'Formato de imagem não suportado. Envie JPEG, PNG ou WebP.' },
      { status: 415 },
    );
  }

  if (imageEntry.size > MAX_OCR_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: 'Recorte excede o limite de 300 KB.' },
      { status: 413 },
    );
  }

  const buffer = new Uint8Array(await imageEntry.arrayBuffer());
  if (buffer.byteLength === 0) {
    return NextResponse.json(
      { error: 'Arquivo de imagem vazio.' },
      { status: 400 },
    );
  }
  if (buffer.byteLength > MAX_OCR_PAYLOAD_BYTES) {
    return NextResponse.json(
      { error: 'Recorte excede o limite de 300 KB.' },
      { status: 413 },
    );
  }

  const rawExpected = formData.get('expectedCode');
  const expectedDigits =
    typeof rawExpected === 'string' ? normalizeCertificateDigits(rawExpected) : '';
  const certCodeLength = getCertCodeLength();

  const providers = await runOcrBenchmarkForImage(
    {
      buffer,
      mimeType: normalizedMime as OcrMimeType,
      codeLength: certCodeLength,
      ...(expectedDigits ? { expectedCode: expectedDigits } : {}),
    },
    {
      includeDisabled: true,
      providerIds: ['google-vision', 'gemini'],
    },
  );

  return NextResponse.json(
    {
      payloadBytes: buffer.byteLength,
      certCodeLength,
      providers,
    },
    { status: 200 },
  );
}
