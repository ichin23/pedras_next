'use client';

import { useEffect, useRef } from 'react';
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';

export const LOCAL_TURNSTILE_BYPASS_TOKEN = 'dev-turnstile-ok';

export type TurnstileWidgetAction = 'consumer_claim' | 'company_signup' | 'portal_login';

export interface TurnstileWidgetProps {
  action: TurnstileWidgetAction;
  siteKey?: string;
  token: string;
  onTokenChange: (token: string) => void;
  resetSignal?: number;
  fieldName?: string;
}

/**
 * Browser-safe Cloudflare Turnstile widget wrapper supporting action binding, single-use
 * token reset via `resetSignal`, hidden form field sync, and local dev/test bypass.
 */
export function TurnstileWidget({
  action,
  siteKey,
  token,
  onTokenChange,
  resetSignal = 0,
  fieldName = 'cf-turnstile-response',
}: TurnstileWidgetProps) {
  const effectiveSiteKey = (siteKey ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '').trim();
  const widgetRef = useRef<TurnstileInstance | undefined>(undefined);
  const onTokenChangeRef = useRef(onTokenChange);
  const lastResetSignalRef = useRef(resetSignal);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (resetSignal === lastResetSignalRef.current) {
      return;
    }
    lastResetSignalRef.current = resetSignal;
    if (resetSignal > 0) {
      widgetRef.current?.reset();
      onTokenChangeRef.current('');
    }
  }, [resetSignal]);

  return (
    <div className="space-y-1.5">
      <input type="hidden" name={fieldName} value={token} />
      {effectiveSiteKey ? (
        <div className="pt-1">
          <Turnstile
            ref={widgetRef}
            siteKey={effectiveSiteKey}
            options={{
              action,
              language: 'pt-BR',
              responseField: false,
            }}
            onSuccess={(verifiedToken) => onTokenChange(verifiedToken)}
            onExpire={() => onTokenChange('')}
            onError={() => onTokenChange('')}
            onTimeout={() => onTokenChange('')}
          />
        </div>
      ) : (
        <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={token === LOCAL_TURNSTILE_BYPASS_TOKEN}
            onChange={(event) =>
              onTokenChange(event.target.checked ? LOCAL_TURNSTILE_BYPASS_TOKEN : '')
            }
            className="h-4 w-4 accent-[var(--stone-emerald)]"
          />
          <span>Confirmar verificação antibot Turnstile</span>
        </label>
      )}
    </div>
  );
}
