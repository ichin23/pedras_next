'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { Turnstile } from '@marsidev/react-turnstile';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  GitBranch,
  KeyRound,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { StoneEdgeOcrCapture } from '@/components/ocr/StoneEdgeOcrCapture';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';
import {
  formatCertificateCode,
  getCertCodeLength,
  isValidDamm,
  normalizeCertificateDigits,
} from '@/lib/damm/damm';
import { normalizeDeliveryPin } from '@/lib/validation/claim';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';
import { CERTIFICATE_EVENT_LABELS, CERTIFICATE_STATUS_LABELS, CHAIN_STAGE_LABELS } from '@/lib/validation/mint';
import {
  formatSkippedStagesSummary,
  parsePublicLookupCode,
  parsePublicLookupRpcPayload,
  type PublicLookupFoundData,
  type PublicLookupResult,
} from '@/lib/validation/public-lookup';

export interface PublicVerificationConsoleProps {
  initialCode?: string;
  initialResult?: PublicLookupResult | null;
  certCodeLength?: number;
  turnstileSiteKey?: string;
}

const LOCAL_TURNSTILE_BYPASS_TOKEN = 'dev-turnstile-ok';

const BRT_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatBrtTimestamp(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return BRT_FORMATTER.format(date);
}

function getStageAuthenticityBanner(data: PublicLookupFoundData): {
  tone: 'emerald' | 'amber' | 'red';
  title: string;
  description: string;
} {
  const { certificate, current_custodian, pending_transfer } = data;

  if (certificate.status === 'revoked') {
    return {
      tone: 'red',
      title: 'Certificado revogado',
      description:
        'Este certificado foi revogado e não comprova entrega regular ao consumidor final.',
    };
  }

  if (certificate.status === 'in_transit') {
    const targetName = pending_transfer?.to_company.trade_name ?? 'empresa destinatária';
    const targetStage = pending_transfer
      ? CHAIN_STAGE_LABELS[pending_transfer.to_stage]
      : 'próxima etapa';
    return {
      tone: 'amber',
      title: `Lote em trânsito — aguardando confirmação de recebimento (${targetStage})`,
      description: `Este certificado saiu de ${current_custodian.trade_name} e aguarda confirmação física de ${targetName}. A entrega final ainda não ocorreu.`,
    };
  }

  if (certificate.current_stage === 'mineradora') {
    return {
      tone: 'amber',
      title: 'Bloco autêntico — ainda registrado na Mineradora de origem',
      description:
        'Este código corresponde a um bloco bruto na jazida. O material ainda não passou por Beneficiamento nem por etapas comerciais de venda.',
    };
  }

  if (certificate.current_stage === 'beneficiamento' && certificate.depth === 0) {
    return {
      tone: 'amber',
      title: 'Bloco bruto em Beneficiamento — aguardando desdobramento',
      description: `Custodiado por ${current_custodian.trade_name}. Blocos brutos na serraria precisam ser desdobrados em lotes filhos antes de seguirem para venda.`,
    };
  }

  if (certificate.status === 'claimed') {
    return {
      tone: 'emerald',
      title: 'Certificado reivindicado / entregue ao consumidor final',
      description:
        'Entrega final já registrada neste código. Caso esteja adquirindo pedra nova com este mesmo número, verifique imediatamente possível reutilização de carimbo.',
    };
  }

  const stageLabel = CHAIN_STAGE_LABELS[certificate.current_stage];
  return {
    tone: 'emerald',
    title: `Origem e custódia verificadas — Etapa atual: ${stageLabel}`,
    description: `Custodiado atualmente por ${current_custodian.trade_name} (${current_custodian.municipality}/${current_custodian.state_uf}), com origem rastreada até ${data.origin_company.trade_name}.`,
  };
}

export function PublicVerificationConsole({
  initialCode = '',
  initialResult = null,
  certCodeLength,
  turnstileSiteKey,
}: PublicVerificationConsoleProps) {
  const activeCodeLength = certCodeLength ?? getCertCodeLength();
  const effectiveSiteKey =
    (turnstileSiteKey ?? process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '').trim();

  const normalizedInitial = normalizeCertificateDigits(initialCode).slice(0, activeCodeLength);
  const [codeInput, setCodeInput] = useState(
    normalizedInitial ? formatCertificateCode(normalizedInitial) : '',
  );
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialResult && !initialResult.found ? initialResult.message : null,
  );
  const [prevInitialCode, setPrevInitialCode] = useState(initialCode);
  const [prevInitialResult, setPrevInitialResult] = useState(initialResult);
  const [lookupResult, setLookupResult] = useState<PublicLookupResult | null>(initialResult);
  const [claimPin, setClaimPin] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [isClaimSubmitting, setIsClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [justClaimedCode, setJustClaimedCode] = useState<string | null>(null);

  if (initialCode !== prevInitialCode) {
    setPrevInitialCode(initialCode);
    const clean = normalizeCertificateDigits(initialCode).slice(0, activeCodeLength);
    setCodeInput(clean ? formatCertificateCode(clean) : '');
    setClaimPin('');
    setTurnstileToken('');
    setClaimError(null);
    setJustClaimedCode(null);
  }

  if (initialResult !== prevInitialResult) {
    setPrevInitialResult(initialResult);
    setLookupResult(initialResult);
    setErrorMessage(initialResult && !initialResult.found ? initialResult.message : null);
    setClaimPin('');
    setTurnstileToken('');
    setClaimError(null);
  }

  const digits = normalizeCertificateDigits(codeInput).slice(0, activeCodeLength);
  const hasExactLength = digits.length === activeCodeLength;
  const dammValid = isValidDamm(digits, activeCodeLength);

  function handleCodeChange(event: ChangeEvent<HTMLInputElement>): void {
    const clean = normalizeCertificateDigits(event.target.value).slice(0, activeCodeLength);
    setCodeInput(clean ? formatCertificateCode(clean) : '');
    setErrorMessage(null);
  }

  async function executeLookup(rawCode: string): Promise<void> {
    const parsed = parsePublicLookupCode(rawCode, activeCodeLength);
    if (!parsed.ok) {
      setErrorMessage(parsed.error);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        window.history.replaceState(null, '', `/verificar/${parsed.digits}`);
      }
    } catch {
      // Ignore history errors inside sandboxed WebViews.
    }

    try {
      const response = await fetch('/api/public/lookup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: parsed.digits }),
      });

      const body = (await response.json().catch(() => null)) as
        | (Record<string, unknown> & { error?: string })
        | null;

      if (response.status === 429) {
        setLookupResult(null);
        setErrorMessage(
          body?.error ??
            'Muitas consultas em sequência. Aguarde alguns segundos e tente novamente.',
        );
        return;
      }

      if (!response.ok || !body) {
        const parsedError = body ? parsePublicLookupRpcPayload(body) : null;
        const msg =
          (typeof body?.error === 'string' && body.error) ||
          (parsedError && !parsedError.found ? parsedError.message : null) ||
          'Não foi possível consultar este certificado no momento.';
        setLookupResult(parsedError && !parsedError.found ? parsedError : null);
        setErrorMessage(msg);
        return;
      }

      const normalized = parsePublicLookupRpcPayload(body);
      setLookupResult(normalized);
      if (!normalized.found) {
        setErrorMessage(normalized.message);
      }
    } catch {
      setErrorMessage(
        'Falha de conexão ao consultar a origem da pedra. Verifique sua internet e tente novamente.',
      );
    } finally {
      setIsLoading(false);
    }
  }

  function handleManualSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void executeLookup(digits);
  }

  async function handleOcrConfirmed(confirmedDigits: string): Promise<void> {
    setCodeInput(formatCertificateCode(confirmedDigits));
    setIsCameraOpen(false);
    await executeLookup(confirmedDigits);
  }

  async function handleConsumerClaimSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    if (!foundData) {
      return;
    }
    event.preventDefault();
    const cleanPin = normalizeDeliveryPin(claimPin);
    if (cleanPin.length !== 6) {
      setClaimError('Informe o PIN de entrega com exatamente 6 dígitos numéricos.');
      return;
    }
    if (!turnstileToken.trim()) {
      setClaimError('Confirme a verificação de segurança Turnstile antes de reivindicar.');
      return;
    }

    setIsClaimSubmitting(true);
    setClaimError(null);

    try {
      const response = await fetch('/api/public/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: foundData.certificate.certificate_code,
          pin: cleanPin,
          turnstileToken,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            error?: string;
            claimed_at?: string | null;
            lookup?: unknown;
          }
        | null;

      if (!response.ok || !body?.ok) {
        setClaimError(
          body?.error ?? 'Não foi possível concluir a reivindicação do certificado.',
        );
        return;
      }

      setJustClaimedCode(foundData.certificate.certificate_code);
      setClaimPin('');
      setTurnstileToken('');

      if (body.lookup) {
        const refreshed = parsePublicLookupRpcPayload(body.lookup);
        if (refreshed.found) {
          setLookupResult(refreshed);
          return;
        }
      }

      setLookupResult({
        ...foundData,
        certificate: {
          ...foundData.certificate,
          status: 'claimed',
          current_stage: 'consumidor_final',
        },
        retroactive_warnings: [],
        claim_info: {
          ...foundData.claim_info,
          is_claimed: true,
          is_ready_for_claim: false,
          claimed_at: body.claimed_at ?? new Date().toISOString(),
        },
      });
    } catch {
      setClaimError('Falha de conexão ao registrar a reivindicação. Tente novamente.');
    } finally {
      setIsClaimSubmitting(false);
    }
  }

  const foundData = lookupResult && lookupResult.found ? lookupResult : null;
  const skippedSummary = foundData
    ? formatSkippedStagesSummary(foundData.skipped_stages, foundData.is_direct_domestic_sale)
    : null;
  const authBanner = foundData ? getStageAuthenticityBanner(foundData) : null;

  return (
    <div className="flex flex-col gap-6 text-stone-900">
      {/* Formulário manual + OCR opcional */}
      <Card className="bg-stone-50/90">
        <CardHeader>
          <CardTitle>Consultar Origem do Certificado</CardTitle>
          <CardDescription>
            Digite os {activeCodeLength} dígitos carimbados na borda de 1 cm da pedra ou utilize a
            câmera do celular sem necessidade de login.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleManualSubmit} className="space-y-3" noValidate>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="public-verify-code" className="text-sm font-bold text-stone-900">
                Código numérico do certificado
              </label>
              <span
                data-testid="manual-lookup-damm-status"
                className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                  dammValid
                    ? 'border-emerald-400 bg-emerald-100 text-emerald-950'
                    : hasExactLength
                      ? 'border-red-400 bg-red-100 text-red-950'
                      : 'border-stone-300 bg-white text-stone-700'
                }`}
              >
                {dammValid
                  ? 'Damm Válido'
                  : hasExactLength
                    ? 'Damm Inválido'
                    : `${digits.length}/${activeCodeLength} dígitos`}
              </span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                id="public-verify-code"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="000-000-0000"
                value={codeInput}
                onChange={handleCodeChange}
                className="min-h-12 flex-1 rounded-xl border-2 border-stone-300 bg-white px-4 font-mono text-xl font-extrabold tracking-wider text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-hidden"
              />
              <Button type="submit" size="lg" disabled={isLoading}>
                <Search className="h-4 w-4" aria-hidden="true" />
                {isLoading ? 'Verificando...' : 'Verificar Origem'}
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-3">
            <button
              type="button"
              aria-expanded={isCameraOpen}
              onClick={() => setIsCameraOpen((prev) => !prev)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-stone-300 bg-white px-4 py-2 text-sm font-bold text-stone-900 transition hover:bg-stone-100 cursor-pointer"
            >
              <Camera className="h-4 w-4 text-emerald-800" aria-hidden="true" />
              {isCameraOpen ? 'Ocultar leitura por câmera' : 'Ler carimbo 1 cm pela câmera'}
            </button>
            <span className="text-xs text-stone-600">
              Funciona no Safari, Chrome e navegador interno do WhatsApp.
            </span>
          </div>

          {isCameraOpen ? (
            <StoneEdgeOcrCapture
              mode="lookup"
              certCodeLength={activeCodeLength}
              onConfirmCode={handleOcrConfirmed}
              onCancel={() => setIsCameraOpen(false)}
            />
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {foundData ? (
        <div className="flex flex-col gap-5">
          {/* 0. Aviso de sucesso imediato após reivindicação nesta sessão */}
          {justClaimedCode === foundData.certificate.certificate_code ? (
            <section
              data-testid="claim-success-banner"
              className="rounded-2xl border-2 border-emerald-700 bg-emerald-50 p-5 text-emerald-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-800" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold">
                    Reivindicação confirmada com sucesso! Certificado travado contra clonagem.
                  </h2>
                  <p className="text-sm text-emerald-900">
                    Este código agora exibe alerta permanente de reutilização em qualquer nova
                    consulta pública e já consta no Certificado de Origem em PDF.
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* 0b. Alerta Anti-Clonagem CLAIM-03 quando já reivindicado */}
          {foundData.certificate.status === 'claimed' || foundData.claim_info.is_claimed ? (
            <section
              role="alert"
              data-testid="already-claimed-warning-banner"
              aria-label="Alerta de certificado já reivindicado e possível clonagem"
              className="rounded-2xl border-2 border-red-600 bg-red-50 p-5 text-red-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
                <div className="space-y-1.5">
                  <h2 className="text-lg font-extrabold text-red-950">
                    Certificado já reivindicado em{' '}
                    {formatBrtTimestamp(
                      foundData.claim_info.claimed_at ?? foundData.certificate.updated_at,
                    )}{' '}
                    — possível clonagem
                  </h2>
                  <p className="text-sm font-medium text-red-900">
                    Este código já teve a entrega final travada por um comprador anterior. Caso você
                    esteja adquirindo um lote novo com este mesmo número carimbado, recuse o
                    material e exija nova verificação de procedência.
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* 1. Alerta GOV-05 de Suspensão Retroativa */}
          {foundData.retroactive_warnings.length > 0 ? (
            <section
              data-testid="retroactive-warnings-banner"
              aria-label="Alerta de Suspensão Retroativa"
              className="rounded-2xl border-2 border-red-600 bg-red-50 p-5 text-red-950 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
                <div className="space-y-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-red-950">
                      Alerta de Suspensão Retroativa
                    </h2>
                    <p className="mt-1 text-sm font-medium text-red-900">
                      A Autoridade Certificadora emitiu aviso público para empresa vinculada à
                      cadeia deste lote não entregue:
                    </p>
                  </div>
                  <ul className="space-y-2">
                    {foundData.retroactive_warnings.map((warning) => (
                      <li
                        key={warning.company_id}
                        className="rounded-xl border border-red-300 bg-white p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-red-950">
                            {warning.trade_name} ({COMPANY_ROLE_LABELS[warning.role]})
                          </span>
                          <span className="text-xs font-medium text-red-800">
                            {warning.municipality}/{warning.state_uf} • Atualizado em{' '}
                            {formatBrtTimestamp(warning.updated_at)}
                          </span>
                        </div>
                        {warning.warning_note ? (
                          <p className="mt-1.5 font-semibold text-red-900">
                            {warning.warning_note}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          ) : null}

          {/* 2. Status de Autenticidade e Custódia Atual */}
          {authBanner ? (
            <section
              data-testid="authenticity-status-card"
              aria-label="Status de autenticidade e custódia"
              className={`rounded-2xl border-2 p-5 shadow-sm ${
                authBanner.tone === 'red'
                  ? 'border-red-500 bg-red-50 text-red-950'
                  : authBanner.tone === 'amber'
                    ? 'border-amber-400 bg-amber-50 text-amber-950'
                    : 'border-emerald-700/40 bg-emerald-50 text-emerald-950'
              }`}
            >
              <div className="flex items-start gap-3">
                {authBanner.tone === 'emerald' ? (
                  <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-800" aria-hidden="true" />
                ) : authBanner.tone === 'amber' ? (
                  <Truck className="mt-0.5 h-6 w-6 shrink-0 text-amber-800" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
                )}
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={authBanner.tone === 'emerald' ? 'approved' : authBanner.tone === 'amber' ? 'pending' : 'rejected'}>
                      {CERTIFICATE_STATUS_LABELS[foundData.certificate.status]}
                    </Badge>
                    <span className="font-mono text-sm font-extrabold">
                      Código {formatCertificateCode(foundData.certificate.certificate_code)}
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold">{authBanner.title}</h2>
                  <p className="text-sm leading-relaxed">{authBanner.description}</p>
                  <div className="pt-2">
                    <a
                      data-testid="download-origin-pdf-link"
                      href={`/api/public/certificate-pdf/${foundData.certificate.certificate_code}`}
                      download={`certificado-origem-${foundData.certificate.certificate_code}.pdf`}
                      className="inline-flex min-h-10 items-center gap-2 rounded-xl border-2 border-stone-900/15 bg-white px-4 py-2 text-xs font-extrabold text-stone-900 shadow-xs transition hover:bg-stone-100"
                    >
                      <FileDown className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                      Baixar Certificado de Origem (PDF)
                    </a>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* 2b. Reivindicação de Entrega pelo Consumidor Final (CLAIM-02) */}
          {foundData.certificate.status === 'ready_for_claim' ? (
            <Card data-testid="consumer-claim-card" className="border-emerald-700/40 bg-emerald-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-emerald-950">
                  <Lock className="h-5 w-5 text-emerald-800" aria-hidden="true" />
                  Reivindicar Entrega e Travar Certificado (Consumidor Final)
                </CardTitle>
                <CardDescription>
                  Lote liberado pelo fornecedor em{' '}
                  {formatBrtTimestamp(foundData.claim_info.claim_ready_at)}. Digite o PIN único de
                  6 dígitos fornecido na compra para registrar o bloqueio definitivo contra clonagem.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleConsumerClaimSubmit} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="consumer-claim-pin"
                      className="block text-sm font-bold text-stone-900"
                    >
                      PIN de Entrega (6 dígitos)
                    </label>
                    <input
                      id="consumer-claim-pin"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="000000"
                      value={claimPin}
                      onChange={(e) => {
                        setClaimPin(normalizeDeliveryPin(e.target.value));
                        setClaimError(null);
                      }}
                      className="min-h-12 w-full max-w-xs rounded-xl border-2 border-stone-300 bg-white px-4 font-mono text-2xl font-extrabold tracking-[0.25em] text-stone-900 placeholder:text-stone-400 focus:border-emerald-700 focus:outline-hidden"
                    />
                  </div>

                  {effectiveSiteKey ? (
                    <div className="pt-1">
                      <Turnstile
                        siteKey={effectiveSiteKey}
                        onSuccess={(token) => {
                          setTurnstileToken(token);
                          setClaimError(null);
                        }}
                        onExpire={() => setTurnstileToken('')}
                        onError={() => setTurnstileToken('')}
                      />
                    </div>
                  ) : (
                    <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs font-bold text-stone-800">
                      <input
                        type="checkbox"
                        checked={turnstileToken === LOCAL_TURNSTILE_BYPASS_TOKEN}
                        onChange={(e) => {
                          setTurnstileToken(
                            e.target.checked ? LOCAL_TURNSTILE_BYPASS_TOKEN : '',
                          );
                          setClaimError(null);
                        }}
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span>Confirmar verificação antibot Turnstile</span>
                    </label>
                  )}

                  {claimError ? (
                    <div
                      role="alert"
                      data-testid="claim-error-alert"
                      className="flex items-start gap-2 rounded-xl border-2 border-red-300 bg-red-50 p-3.5 text-sm font-semibold text-red-900"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{claimError}</span>
                    </div>
                  ) : null}

                  <div>
                    <Button type="submit" size="lg" disabled={isClaimSubmitting}>
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      {isClaimSubmitting
                        ? 'Registrando reivindicação...'
                        : 'Confirmar Entrega e Travar Certificado'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {/* 3. Origem na Jazida e Linhagem de Blocos */}
          <Card data-testid="lineage-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <GitBranch className="h-5 w-5 text-emerald-800" aria-hidden="true" />
                Origem na Jazida e Linhagem de Blocos
              </CardTitle>
              <CardDescription>
                Rastreamento até o bloco bruto certificado na Mineradora de São Thomé.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Mineradora de Origem
                  </p>
                  <p className="mt-1 text-base font-extrabold text-stone-900">
                    {foundData.origin_company.trade_name}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-stone-700">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {foundData.origin_company.municipality}/{foundData.origin_company.state_uf}
                  </p>
                </div>

                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Custodiante Atual
                  </p>
                  <p className="mt-1 text-base font-extrabold text-stone-900">
                    {foundData.current_custodian.trade_name}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-700">
                    Etapa: {CHAIN_STAGE_LABELS[foundData.certificate.current_stage]} •{' '}
                    {foundData.current_custodian.municipality}/
                    {foundData.current_custodian.state_uf}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-white p-3.5 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs font-semibold text-stone-500">Variedade</dt>
                  <dd className="font-bold text-stone-900">
                    {foundData.certificate.stone_variety}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-stone-500">Peso do lote</dt>
                  <dd className="font-bold text-stone-900">
                    {foundData.certificate.initial_weight_kg.toLocaleString('pt-BR')} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-stone-500">Área / Espessura</dt>
                  <dd className="font-bold text-stone-900">
                    {foundData.certificate.area_m2 !== null
                      ? `${foundData.certificate.area_m2.toLocaleString('pt-BR')} m²`
                      : 'Irregular / Caco'}
                    {foundData.certificate.thickness_mm !== null
                      ? ` • ${foundData.certificate.thickness_mm} mm`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-stone-500">Lote na jazida</dt>
                  <dd className="font-bold text-stone-900">
                    {foundData.certificate.quarry_lot_ref ?? '—'}
                  </dd>
                </div>
              </dl>

              {foundData.ancestors.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Cadeia de desdobramento (Bloco de origem até este lote)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {foundData.ancestors.map((ancestor) => (
                      <Link
                        key={ancestor.id}
                        href={`/verificar/${ancestor.certificate_code}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-stone-50 px-3 py-1.5 font-mono text-xs font-bold text-stone-900 hover:bg-stone-100"
                      >
                        <span>
                          {ancestor.depth === 0 ? 'Bloco de origem' : `Nível ${ancestor.depth}`}:{' '}
                          {formatCertificateCode(ancestor.certificate_code)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ))}
                    <span className="rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-950">
                      Lote atual (Nível {foundData.certificate.depth}):{' '}
                      {formatCertificateCode(foundData.certificate.certificate_code)}
                    </span>
                  </div>
                </div>
              ) : null}

              {foundData.direct_children.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    Lotes filhos gerados ({foundData.direct_children_count})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {foundData.direct_children.map((child) => (
                      <Link
                        key={child.id}
                        href={`/verificar/${child.certificate_code}`}
                        className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-mono text-xs font-bold text-stone-900 hover:bg-stone-100"
                      >
                        {formatCertificateCode(child.certificate_code)} • {child.stone_variety} (
                        {child.initial_weight_kg} kg)
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* 4. Linha do Tempo Custodial Verificada + VERIF-03 */}
          <Card data-testid="custody-timeline">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-emerald-800" aria-hidden="true" />
                Linha do Tempo Custodial Verificada
              </CardTitle>
              <CardDescription>
                Histórico imutável em horário de Brasília (America/Sao_Paulo).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {skippedSummary ? (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-sm text-emerald-950">
                  <p className="inline-flex items-center gap-1.5 font-extrabold">
                    <CheckCircle2 className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                    {skippedSummary.badge}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-emerald-900">
                    {skippedSummary.detail}
                  </p>
                </div>
              ) : null}

              {foundData.timeline.length === 0 ? (
                <p className="text-sm text-stone-600">
                  Nenhum evento custodial adicional registrado para este lote.
                </p>
              ) : (
                <ol className="space-y-3">
                  {foundData.timeline.map((event) => {
                    const eventLabel =
                      CERTIFICATE_EVENT_LABELS[event.event_type] ?? event.event_type;
                    const stepSkipSummary = formatSkippedStagesSummary(
                      event.skipped_stages,
                      event.skipped_stages.includes('importadora'),
                    );

                    return (
                      <li
                        key={event.id}
                        className="rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-stone-900">{eventLabel}</span>
                          <span className="text-xs font-semibold text-stone-600">
                            {formatBrtTimestamp(event.created_at)}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-stone-700">
                          Certificado{' '}
                          <span className="font-mono font-bold">
                            {formatCertificateCode(event.certificate_code)}
                          </span>
                          {event.actor_company
                            ? ` • Empresa: ${event.actor_company.trade_name} (${COMPANY_ROLE_LABELS[event.actor_company.role]})`
                            : ''}
                        </p>

                        {event.from_company && event.to_company ? (
                          <p className="mt-1 text-xs font-medium text-stone-800">
                            {event.from_company.trade_name} ({CHAIN_STAGE_LABELS[event.from_stage ?? 'beneficiamento']})
                            {' → '}
                            {event.to_company.trade_name} ({CHAIN_STAGE_LABELS[event.to_stage ?? 'loja']})
                          </p>
                        ) : null}

                        {stepSkipSummary ? (
                          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-950">
                            {stepSkipSummary.badge}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
