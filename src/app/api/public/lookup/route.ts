import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { checkPublicLookupRateLimit, extractClientIp } from '@/lib/security/rate-limit';
import {
  parsePublicLookupCode,
  parsePublicLookupRpcPayload,
  publicLookupRequestSchema,
} from '@/lib/validation/public-lookup';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

/**
 * Zero-login BFF endpoint for public provenance lookup. Enforces sliding-window IP rate
 * limiting and in-memory Damm syntax validation before calling service_role lookup RPC.
 */
export async function POST(request: Request): Promise<Response> {
  const clientIp = extractClientIp(request);
  const rateLimit = await checkPublicLookupRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        found: false,
        reason: 'rate_limited',
        error: 'Muitas consultas em sequência. Aguarde alguns segundos e tente novamente.',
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        found: false,
        reason: 'invalid_code',
        error: 'Corpo JSON inválido para consulta pública.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = publicLookupRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        found: false,
        reason: 'invalid_code',
        error: parsed.error.issues[0]?.message ?? 'Código do certificado inválido.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const codeCheck = parsePublicLookupCode(parsed.data.code);
  if (!codeCheck.ok) {
    return NextResponse.json(
      {
        found: false,
        reason: 'invalid_code',
        certificate_code: codeCheck.digits,
        error: codeCheck.error,
      },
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
        {
          found: false,
          reason: 'unavailable',
          certificate_code: codeCheck.digits,
          error: 'Não foi possível consultar o registro público no momento.',
        },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const payload = parsePublicLookupRpcPayload(data);
    if (!payload.found) {
      const status =
        payload.reason === 'invalid_code' ? 400 : payload.reason === 'not_found' ? 404 : 503;
      return NextResponse.json(
        {
          ...payload,
          error: payload.message,
        },
        { status, headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch {
    return NextResponse.json(
      {
        found: false,
        reason: 'unavailable',
        certificate_code: codeCheck.digits,
        error: 'Serviço de consulta pública temporariamente indisponível.',
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
