import { NextResponse } from 'next/server';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { checkPublicClaimRateLimit, extractClientIp } from '@/lib/security/rate-limit';
import { TURNSTILE_ACTIONS, verifyTurnstileToken } from '@/lib/security/turnstile';
import { publicClaimRequestSchema } from '@/lib/validation/claim';
import {
  parsePublicLookupCode,
  parsePublicLookupRpcPayload,
} from '@/lib/validation/public-lookup';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store',
} as const;

interface ClaimRpcPayload {
  ok?: boolean;
  reason?: string;
  certificate_id?: string;
  certificate_code?: string;
  claimed_at?: string | null;
  current_status?: string;
}

function mapClaimFailureResponse(payload: ClaimRpcPayload): {
  status: number;
  error: string;
} {
  switch (payload.reason) {
    case 'invalid_code':
      return {
        status: 400,
        error: 'Código do certificado ou dígito verificador Damm inválido.',
      };
    case 'invalid_pin_format':
      return {
        status: 400,
        error: 'O PIN de entrega deve conter exatamente 6 dígitos numéricos.',
      };
    case 'not_found':
      return {
        status: 404,
        error: 'Certificado não encontrado na base oficial de Pedras de São Thomé.',
      };
    case 'already_claimed':
      return {
        status: 409,
        error:
          'Este certificado já foi reivindicado anteriormente e não pode ser reivindicado novamente (alerta de possível clonagem).',
      };
    case 'not_ready_for_claim':
      return {
        status: 409,
        error:
          'Este lote ainda não foi liberado para entrega ao consumidor final pelo fornecedor.',
      };
    case 'invalid_pin':
      return {
        status: 400,
        error:
          'PIN de entrega incorreto. Confira os 6 dígitos informados pelo vendedor ou solicite reemissão.',
      };
    default:
      return {
        status: 503,
        error: 'Não foi possível concluir a reivindicação agora. Tente novamente.',
      };
  }
}

/**
 * Zero-login BFF endpoint for consumer delivery claiming (CLAIM-02). Enforces IP rate
 * limiting, Damm code validation, Cloudflare Turnstile check, and service_role atomic lock.
 */
export async function POST(request: Request): Promise<Response> {
  const clientIp = extractClientIp(request);
  const rateLimit = await checkPublicClaimRateLimit(clientIp);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        reason: 'rate_limited',
        error: 'Muitas tentativas em sequência. Aguarde alguns segundos e tente novamente.',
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
        ok: false,
        reason: 'invalid_request',
        error: 'Corpo JSON inválido para reivindicação de certificado.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const normalizedBody =
    body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    !('turnstileToken' in body) &&
    typeof (body as Record<string, unknown>)['cf-turnstile-response'] === 'string'
      ? {
          ...(body as Record<string, unknown>),
          turnstileToken: (body as Record<string, unknown>)['cf-turnstile-response'],
        }
      : body;

  const parsed = publicClaimRequestSchema.safeParse(normalizedBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        reason: 'validation_error',
        error: parsed.error.issues[0]?.message ?? 'Dados inválidos para reivindicação.',
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const codeCheck = parsePublicLookupCode(parsed.data.code);
  if (!codeCheck.ok) {
    return NextResponse.json(
      {
        ok: false,
        reason: 'invalid_code',
        certificate_code: codeCheck.digits,
        error: codeCheck.error,
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const turnstileResult = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    expectedAction: TURNSTILE_ACTIONS.consumerClaim,
    remoteIp: clientIp,
  });

  if (!turnstileResult.ok) {
    const status =
      turnstileResult.reason === 'not_configured' || turnstileResult.reason === 'unavailable'
        ? 503
        : 403;
    return NextResponse.json(
      {
        ok: false,
        reason: `turnstile_${turnstileResult.reason}`,
        error: turnstileResult.error,
      },
      { status, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase.rpc('claim_certificate_public', {
      p_code: codeCheck.digits,
      p_pin: parsed.data.pin,
    });

    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      return NextResponse.json(
        {
          ok: false,
          reason: 'unavailable',
          error: 'Não foi possível registrar a reivindicação no momento.',
        },
        { status: 503, headers: NO_STORE_HEADERS },
      );
    }

    const payload = data as ClaimRpcPayload;
    if (payload.ok !== true) {
      const mapped = mapClaimFailureResponse(payload);
      return NextResponse.json(
        {
          ok: false,
          reason: payload.reason ?? 'unavailable',
          certificate_code: payload.certificate_code ?? codeCheck.digits,
          claimed_at: payload.claimed_at ?? null,
          error: mapped.error,
        },
        { status: mapped.status, headers: NO_STORE_HEADERS },
      );
    }

    const { data: lookupData } = await supabase.rpc('lookup_certificate_public', {
      p_code: codeCheck.digits,
    });
    const parsedLookup = lookupData ? parsePublicLookupRpcPayload(lookupData) : null;

    return NextResponse.json(
      {
        ok: true,
        reason: 'claimed',
        certificate_code: codeCheck.digits,
        claimed_at: payload.claimed_at ?? null,
        lookup: parsedLookup && parsedLookup.found ? parsedLookup : null,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        reason: 'unavailable',
        error: 'Serviço de reivindicação pública temporariamente indisponível.',
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }
}
