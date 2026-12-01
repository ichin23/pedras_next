import 'server-only';

export const DEV_TURNSTILE_BYPASS_TOKEN = 'dev-turnstile-ok';
export const MAX_TURNSTILE_TOKEN_LENGTH = 2048;

export const TURNSTILE_ACTIONS = {
  consumerClaim: 'consumer_claim',
  companySignup: 'company_signup',
  portalLogin: 'portal_login',
} as const;

export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[keyof typeof TURNSTILE_ACTIONS];

const TEST_DUMMY_TURNSTILE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const SITEVERIFY_ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 10_000;
const LOCAL_ONLY_HOSTNAMES = new Set(['localhost', '127.0.0.1']);

export type TurnstileVerifyResult =
  | {
      ok: true;
      mode: 'cloudflare' | 'dev_bypass';
    }
  | {
      ok: false;
      reason: 'missing_token' | 'not_configured' | 'rejected' | 'unavailable';
      error: string;
    };

type TurnstileEnv = Record<string, string | undefined>;

/**
 * Parses `TURNSTILE_HOSTNAMES` into normalized lowercase hostnames, stripping optional
 * schemes/paths/ports and excluding local-only hostnames in production.
 */
export function resolveExpectedHostnames(env: TurnstileEnv = process.env): Set<string> {
  const raw = env.TURNSTILE_HOSTNAMES ?? '';
  const hostnames = new Set<string>();

  for (const part of raw.split(',')) {
    let candidate = part.trim().toLowerCase();
    if (!candidate) {
      continue;
    }

    candidate = candidate.replace(/^https?:\/\//, '');
    candidate = candidate.split('/')[0] ?? '';
    candidate = candidate.split(':')[0] ?? '';
    candidate = candidate.trim();

    if (!candidate) {
      continue;
    }

    if (env.NODE_ENV === 'production' && LOCAL_ONLY_HOSTNAMES.has(candidate)) {
      continue;
    }

    hostnames.add(candidate);
  }

  return hostnames;
}

/**
 * Verifies a Cloudflare Turnstile challenge response on the server.
 * Requires `success === true`, matching `action`, and an allowlisted `hostname` from
 * `TURNSTILE_HOSTNAMES`. Fails closed in production if secret or hostnames are unset;
 * allows deterministic dev/test bypass tokens only outside production without a secret.
 */
export async function verifyTurnstileToken(params: {
  token: string;
  expectedAction: TurnstileAction;
  remoteIp?: string;
  env?: TurnstileEnv;
  fetchImpl?: typeof fetch;
}): Promise<TurnstileVerifyResult> {
  const token = typeof params.token === 'string' ? params.token.trim() : '';
  if (!token) {
    return {
      ok: false,
      reason: 'missing_token',
      error: 'Confirme a verificação de segurança Turnstile antes de continuar.',
    };
  }

  if (token.length > MAX_TURNSTILE_TOKEN_LENGTH) {
    return {
      ok: false,
      reason: 'rejected',
      error: 'Token de verificação de segurança inválido.',
    };
  }

  const env = params.env ?? process.env;
  const secretKey = (env.TURNSTILE_SECRET_KEY ?? env.TURNSTILE_SECRET)?.trim();

  if (!secretKey) {
    if (env.NODE_ENV === 'production') {
      return {
        ok: false,
        reason: 'not_configured',
        error:
          'Verificação antibot Turnstile indisponível no momento. Tente novamente mais tarde.',
      };
    }

    if (token === DEV_TURNSTILE_BYPASS_TOKEN || token === TEST_DUMMY_TURNSTILE_TOKEN) {
      return { ok: true, mode: 'dev_bypass' };
    }

    return {
      ok: false,
      reason: 'rejected',
      error: 'Token de verificação de segurança inválido.',
    };
  }

  const expectedHostnames = resolveExpectedHostnames(env);
  if (expectedHostnames.size === 0) {
    return {
      ok: false,
      reason: 'not_configured',
      error:
        'Verificação antibot Turnstile indisponível no momento. Tente novamente mais tarde.',
    };
  }

  const form = new URLSearchParams();
  form.set('secret', secretKey);
  form.set('response', token);
  if (params.remoteIp && params.remoteIp !== 'anonymous') {
    form.set('remoteip', params.remoteIp);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  try {
    const fetcher = params.fetchImpl ?? fetch;
    const response = await fetcher(SITEVERIFY_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => null)) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      'error-codes'?: string[];
    } | null;

    const errorCodes = Array.isArray(payload?.['error-codes']) ? payload['error-codes'] : [];

    if (!response.ok) {
      console.error('[turnstile] siteverify HTTP error', {
        status: response.status,
        errorCodes,
        expectedAction: params.expectedAction,
      });

      if (
        errorCodes.includes('invalid-input-secret') ||
        errorCodes.includes('missing-input-secret')
      ) {
        return {
          ok: false,
          reason: 'not_configured',
          error: 'Chave secreta Turnstile inválida ou mal configurada no servidor.',
        };
      }

      return {
        ok: false,
        reason: 'unavailable',
        error: 'Não foi possível validar o desafio Turnstile agora. Tente novamente.',
      };
    }

    const hostname =
      typeof payload?.hostname === 'string' ? payload.hostname.trim().toLowerCase() : '';
    const hostnameMatched = expectedHostnames.has(hostname);

    if (
      !payload ||
      payload.success !== true ||
      payload.action !== params.expectedAction ||
      !hostnameMatched
    ) {
      console.warn('[turnstile] siteverify rejected', {
        success: payload?.success ?? false,
        errorCodes,
        expectedAction: params.expectedAction,
        actualAction: payload?.action ?? null,
        hostnameMatched,
      });

      return {
        ok: false,
        reason: 'rejected',
        error: 'Verificação de segurança Turnstile recusada ou expirada. Tente novamente.',
      };
    }

    return { ok: true, mode: 'cloudflare' };
  } catch {
    return {
      ok: false,
      reason: 'unavailable',
      error: 'Serviço de verificação Turnstile temporariamente indisponível.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
