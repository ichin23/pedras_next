import { NextResponse } from 'next/server';
import { generateOriginCertificatePdf } from '@/lib/pdf/origin-certificate-pdf';
import { checkPublicPdfRateLimit, extractClientIp } from '@/lib/security/rate-limit';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import {
  parsePublicLookupCode,
  parsePublicLookupRpcPayload,
} from '@/lib/validation/public-lookup';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

interface CertificatePdfRouteContext {
  params: Promise<{ code: string }>;
}

/**
 * Rate-limited printable pt-BR Origin Certificate PDF generator backed by the sanitized
 * service_role public provenance lookup RPC (CLAIM-04).
 */
export async function GET(
  request: Request,
  context: CertificatePdfRouteContext,
): Promise<Response> {
  const clientIp = extractClientIp(request);
  const rateLimit = await checkPublicPdfRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: 'Muitos downloads de PDF em sequência. Aguarde alguns segundos e tente novamente.',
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

  const { code } = await context.params;
  const decoded = decodeURIComponent(code);
  const codeCheck = parsePublicLookupCode(decoded);

  if (!codeCheck.ok) {
    return NextResponse.json(
      { error: codeCheck.error },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase.rpc('lookup_certificate_public', {
      p_code: codeCheck.digits,
    });

    if (error) {
      return NextResponse.json(
        { error: 'Não foi possível consultar o certificado para gerar o PDF.' },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const parsed = parsePublicLookupRpcPayload(data);
    if (!parsed.found) {
      const status =
        parsed.reason === 'invalid_code' ? 400 : parsed.reason === 'not_found' ? 404 : 503;
      return NextResponse.json(
        { error: parsed.message },
        { status, headers: NO_STORE_HEADERS },
      );
    }

    const requestUrl = new URL(request.url);
    const verifyBaseUrl = `${requestUrl.protocol}//${requestUrl.host}`;
    const pdfBytes = await generateOriginCertificatePdf(parsed, { verifyBaseUrl });

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="certificado-origem-${codeCheck.digits}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        ...NO_STORE_HEADERS,
      },
    });
  } catch {
    return NextResponse.json(
      { error: 'Serviço de geração de Certificado PDF temporariamente indisponível.' },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
