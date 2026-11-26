import 'server-only';

export const DEV_TURNSTILE_BYPASS_TOKEN = 'dev-turnstile-ok';
const TEST_DUMMY_TURNSTILE_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const SITEVERIFY_ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5_000;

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
 * Verifies a Cloudflare Turnstile challenge response on the server. Fails closed in
 * production if TURNSTILE_SECRET_KEY is unset; allows deterministic dev/test bypass tokens
 * only outside production when TURNSTILE_SECRET_KEY is not configured.
 */
export async function verifyTurnstileToken(params: {
  token: string;
  remoteIp?: string;
  env?: TurnstileEnv;
  fetchImpl?: typeof fetch;
}): Promise<TurnstileVerifyResult> {
  const token = params.token.trim();
  if (!token) {
    return {
      ok: false,
      reason: 'missing_token',
      error: 'Confirme a verificação de segurança Turnstile antes de reivindicar.',
    };
  }

  const env = params.env ?? process.env;
  const secretKey = env.TURNSTILE_SECRET_KEY?.trim();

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

    if (!response.ok) {
      return {
        ok: false,
        reason: 'unavailable',
        error: 'Não foi possível validar o desafio Turnstile agora. Tente novamente.',
      };
    }

    const payload = (await response.json().catch(() => null)) as
      | { success?: boolean }
      | null;

    if (!payload || payload.success !== true) {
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
