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
import { StoneEdgeStamp } from '@/components/ui/StoneEdgeStamp';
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
import {
  CERTIFICATE_EVENT_LABELS,
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
} from '@/lib/validation/mint';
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
    <div className="flex flex-col gap-6 text-[var(--foreground)]">
      {/* Formulário manual + OCR opcional */}
      <Card>
        <CardHeader>
          <CardTitle>Consultar origem do certificado</CardTitle>
          <CardDescription>
            Digite os {activeCodeLength} dígitos carimbados na borda de 1 cm da pedra ou use a
            câmera do celular sem necessidade de login.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleManualSubmit} className="space-y-3" noValidate>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="public-verify-code" className="text-sm font-medium text-[var(--foreground)]">
                Código numérico do certificado
              </label>
              <span
                data-testid="manual-lookup-damm-status"
                className={`rounded-[6px] border px-2.5 py-0.5 text-xs font-medium tabular-nums ${
                  dammValid
                    ? 'border-[#14533c]/25 bg-[var(--stone-emerald-tint)] text-[var(--stone-emerald-strong)]'
                    : hasExactLength
                      ? 'border-red-700/25 bg-red-50/80 text-red-900'
                      : 'border-[var(--stone-border)] bg-[var(--stone-elevated)] text-[var(--stone-secondary)]'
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
                className="min-h-12 flex-1 rounded-[10px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-4 font-mono text-xl font-medium tracking-[0.12em] tabular-nums text-[var(--foreground)] placeholder:text-[var(--stone-muted)]/60 transition-colors focus:border-[var(--stone-emerald)] focus:outline-hidden"
              />
              <Button type="submit" size="lg" disabled={isLoading}>
                <Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                {isLoading ? 'Verificando...' : 'Verificar Origem'}
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--stone-border)] pt-4">
            <button
              type="button"
              aria-expanded={isCameraOpen}
              onClick={() => setIsCameraOpen((prev) => !prev)}
              className="inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)] cursor-pointer"
            >
              <Camera className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
              {isCameraOpen ? 'Ocultar leitura por câmera' : 'Ler carimbo 1 cm pela câmera'}
            </button>
            <span className="text-xs text-[var(--stone-muted)]">
              Compatível com Safari, Chrome e navegador do WhatsApp.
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
              className="flex items-start gap-2.5 rounded-[10px] border border-red-700/25 bg-red-50/85 p-4 text-sm font-medium text-red-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {foundData ? (
        <div className="flex flex-col gap-5 animate-fade-rise">
          {/* 0. Confirmação imediata de reivindicação nesta sessão */}
          {justClaimedCode === foundData.certificate.certificate_code ? (
            <section
              data-testid="claim-success-banner"
              className="rounded-[16px] border border-[#14533c]/30 bg-[var(--stone-emerald-tint)] p-5 text-[var(--stone-emerald-strong)] shadow-[0_1px_2px_rgba(31,27,22,0.05)]"
            >
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-base font-medium">
                    Reivindicação confirmada. Certificado travado contra clonagem
                  </h2>
                  <p className="text-sm text-[var(--stone-emerald-strong)]/90">
                    Este código agora exibe alerta permanente de reutilização em qualquer nova
                    consulta pública e consta atualizado no Certificado de Origem em PDF.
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
              className="rounded-[16px] border border-red-700/35 bg-red-50/90 p-5 text-red-950 shadow-[0_1px_2px_rgba(31,27,22,0.05)]"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
                <div className="space-y-1.5">
                  <h2 className="text-base font-medium text-red-950">
                    Certificado já reivindicado em{' '}
                    {formatBrtTimestamp(
                      foundData.claim_info.claimed_at ?? foundData.certificate.updated_at,
                    )}{' '}
                    — possível clonagem
                  </h2>
                  <p className="text-sm leading-relaxed text-red-900">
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
              className="rounded-[16px] border border-red-700/35 bg-red-50/90 p-5 text-red-950 shadow-[0_1px_2px_rgba(31,27,22,0.05)]"
            >
              <div className="flex items-start gap-3">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
                <div className="flex-1 space-y-3">
                  <div>
                    <h2 className="text-base font-medium text-red-950">
                      Alerta de suspensão retroativa
                    </h2>
                    <p className="mt-1 text-sm text-red-900">
                      A Autoridade Certificadora emitiu aviso público para empresa vinculada à
                      cadeia deste lote ainda não entregue:
                    </p>
                  </div>
                  <ul className="space-y-2">
                    {foundData.retroactive_warnings.map((warning) => (
                      <li
                        key={warning.company_id}
                        className="rounded-[10px] border border-red-700/20 bg-[var(--stone-surface)] p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-red-950">
                            {warning.trade_name} ({COMPANY_ROLE_LABELS[warning.role]})
                          </span>
                          <span className="text-xs text-red-800 tabular-nums">
                            {warning.municipality}/{warning.state_uf} · Atualizado em{' '}
                            {formatBrtTimestamp(warning.updated_at)}
                          </span>
                        </div>
                        {warning.warning_note ? (
                          <p className="mt-1.5 text-sm text-red-900">{warning.warning_note}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          ) : null}

          {/* 2. Status de Autenticidade e Carimbo Físico (Momento Principal) */}
          {authBanner ? (
            <section
              data-testid="authenticity-status-card"
              aria-label="Status de autenticidade e custódia"
              className={`rounded-[16px] border p-5 shadow-[0_1px_2px_rgba(31,27,22,0.05)] sm:p-6 ${
                authBanner.tone === 'red'
                  ? 'border-red-700/30 bg-red-50/70 text-red-950'
                  : authBanner.tone === 'amber'
                    ? 'border-amber-700/25 bg-amber-50/70 text-amber-950'
                    : 'border-[#14533c]/25 bg-[var(--stone-surface)] text-[var(--foreground)]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {authBanner.tone === 'emerald' ? (
                      <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                    ) : authBanner.tone === 'amber' ? (
                      <Truck className="h-5 w-5 shrink-0 text-[var(--status-amber)]" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <Badge
                      variant={
                        authBanner.tone === 'emerald'
                          ? 'approved'
                          : authBanner.tone === 'amber'
                            ? 'pending'
                            : 'rejected'
                      }
                    >
                      {CERTIFICATE_STATUS_LABELS[foundData.certificate.status]}
                    </Badge>
                  </div>

                  <a
                    data-testid="download-origin-pdf-link"
                    href={`/api/public/certificate-pdf/${foundData.certificate.certificate_code}`}
                    download={`certificado-origem-${foundData.certificate.certificate_code}.pdf`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                  >
                    <FileDown className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                    Baixar Certificado de Origem (PDF)
                  </a>
                </div>

                <StoneEdgeStamp
                  code={foundData.certificate.certificate_code}
                  label={`Código ${formatCertificateCode(foundData.certificate.certificate_code)}`}
                />

                <div className="space-y-1">
                  <h2 className="text-lg font-medium">{authBanner.title}</h2>
                  <p className="text-sm leading-relaxed text-[var(--stone-secondary)]">
                    {authBanner.description}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* 2b. Reivindicação de Entrega pelo Consumidor Final (CLAIM-02) */}
          {foundData.certificate.status === 'ready_for_claim' ? (
            <Card
              data-testid="consumer-claim-card"
              className="border-[#14533c]/30 bg-[var(--stone-emerald-tint)]/55"
            >
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-[var(--stone-emerald-strong)]">
                  <Lock className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                  Reivindicar entrega e travar certificado
                </CardTitle>
                <CardDescription>
                  Lote liberado pelo fornecedor em{' '}
                  <span className="tabular-nums">
                    {formatBrtTimestamp(foundData.claim_info.claim_ready_at)}
                  </span>
                  . Digite o PIN único de 6 dígitos fornecido na compra para registrar o bloqueio
                  definitivo contra clonagem.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleConsumerClaimSubmit} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="consumer-claim-pin"
                      className="block text-sm font-medium text-[var(--foreground)]"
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
                      className="min-h-12 w-full max-w-xs rounded-[10px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-4 font-mono text-2xl font-medium tracking-[0.25em] tabular-nums text-[var(--foreground)] placeholder:text-[var(--stone-muted)]/60 focus:border-[var(--stone-emerald)] focus:outline-hidden"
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
                    <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-2.5 text-xs font-medium text-[var(--foreground)]">
                      <input
                        type="checkbox"
                        checked={turnstileToken === LOCAL_TURNSTILE_BYPASS_TOKEN}
                        onChange={(e) => {
                          setTurnstileToken(
                            e.target.checked ? LOCAL_TURNSTILE_BYPASS_TOKEN : '',
                          );
                          setClaimError(null);
                        }}
                        className="h-4 w-4 accent-[var(--stone-emerald)]"
                      />
                      <span>Confirmar verificação antibot Turnstile</span>
                    </label>
                  )}

                  {claimError ? (
                    <div
                      role="alert"
                      data-testid="claim-error-alert"
                      className="flex items-start gap-2 rounded-[10px] border border-red-700/25 bg-red-50/85 p-3.5 text-sm font-medium text-red-900"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
                      <span>{claimError}</span>
                    </div>
                  ) : null}

                  <div>
                    <Button type="submit" size="lg" disabled={isClaimSubmitting}>
                      <KeyRound className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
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
                <GitBranch className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                Origem na jazida e linhagem de blocos
              </CardTitle>
              <CardDescription>
                Rastreamento até o bloco bruto certificado na mineradora de São Thomé.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Mineradora de origem
                  </p>
                  <p className="mt-1 text-base font-medium text-[var(--foreground)]">
                    {foundData.origin_company.trade_name}
                  </p>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-[var(--stone-secondary)]">
                    <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    {foundData.origin_company.municipality}/{foundData.origin_company.state_uf}
                  </p>
                </div>

                <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Custodiante atual
                  </p>
                  <p className="mt-1 text-base font-medium text-[var(--foreground)]">
                    {foundData.current_custodian.trade_name}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--stone-secondary)]">
                    Etapa: {CHAIN_STAGE_LABELS[foundData.certificate.current_stage]} ·{' '}
                    {foundData.current_custodian.municipality}/
                    {foundData.current_custodian.state_uf}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-[12px] border border-[var(--stone-border)] bg-[var(--stone-surface)] p-4 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-[var(--stone-muted)]">Variedade</dt>
                  <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                    {foundData.certificate.stone_variety}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--stone-muted)]">Peso do lote</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-[var(--foreground)]">
                    {foundData.certificate.initial_weight_kg.toLocaleString('pt-BR')} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--stone-muted)]">Área / espessura</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-[var(--foreground)]">
                    {foundData.certificate.area_m2 !== null
                      ? `${foundData.certificate.area_m2.toLocaleString('pt-BR')} m²`
                      : 'Irregular / Caco'}
                    {foundData.certificate.thickness_mm !== null
                      ? ` · ${foundData.certificate.thickness_mm} mm`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--stone-muted)]">Lote na jazida</dt>
                  <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                    {foundData.certificate.quarry_lot_ref ?? '—'}
                  </dd>
                </div>
              </dl>

              {foundData.ancestors.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Cadeia de desdobramento (bloco de origem até este lote)
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {foundData.ancestors.map((ancestor) => (
                      <Link
                        key={ancestor.id}
                        href={`/verificar/${ancestor.certificate_code}`}
                        className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--background)] px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <span>
                          {ancestor.depth === 0 ? 'Bloco de origem' : `Nível ${ancestor.depth}`}:{' '}
                          {formatCertificateCode(ancestor.certificate_code)}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--stone-muted)]" strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    ))}
                    <span className="rounded-[8px] border border-[#14533c]/25 bg-[var(--stone-emerald-tint)] px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-[var(--stone-emerald-strong)]">
                      Lote atual (Nível {foundData.certificate.depth}):{' '}
                      {formatCertificateCode(foundData.certificate.certificate_code)}
                    </span>
                  </div>
                </div>
              ) : null}

              {foundData.direct_children.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Lotes filhos gerados ({foundData.direct_children_count})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {foundData.direct_children.map((child) => (
                      <Link
                        key={child.id}
                        href={`/verificar/${child.certificate_code}`}
                        className="rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        {formatCertificateCode(child.certificate_code)} · {child.stone_variety} (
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
                <Clock className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                Linha do tempo custodial verificada
              </CardTitle>
              <CardDescription>
                Histórico imutável em horário de Brasília (America/Sao_Paulo).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {skippedSummary ? (
                <div className="rounded-[12px] border border-[#14533c]/25 bg-[var(--stone-emerald-tint)] p-3.5 text-sm text-[var(--stone-emerald-strong)]">
                  <p className="inline-flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                    {skippedSummary.badge}
                  </p>
                  <p className="mt-1 text-xs text-[var(--stone-emerald-strong)]/85">
                    {skippedSummary.detail}
                  </p>
                </div>
              ) : null}

              {foundData.timeline.length === 0 ? (
                <p className="text-sm text-[var(--stone-muted)]">
                  Nenhum evento custodial adicional registrado para este lote.
                </p>
              ) : (
                <ol className="space-y-2.5">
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
                        className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[var(--foreground)]">{eventLabel}</span>
                          <span className="font-mono text-xs tabular-nums text-[var(--stone-muted)]">
                            {formatBrtTimestamp(event.created_at)}
                          </span>
                        </div>

                        <p className="mt-1 text-xs text-[var(--stone-secondary)]">
                          Certificado{' '}
                          <span className="font-mono font-medium text-[var(--foreground)]">
                            {formatCertificateCode(event.certificate_code)}
                          </span>
                          {event.actor_company
                            ? ` · Empresa: ${event.actor_company.trade_name} (${COMPANY_ROLE_LABELS[event.actor_company.role]})`
                            : ''}
                        </p>

                        {event.from_company && event.to_company ? (
                          <p className="mt-1 text-xs font-medium text-[var(--foreground)]">
                            {event.from_company.trade_name} ({CHAIN_STAGE_LABELS[event.from_stage ?? 'beneficiamento']})
                            {' → '}
                            {event.to_company.trade_name} ({CHAIN_STAGE_LABELS[event.to_stage ?? 'loja']})
                          </p>
                        ) : null}

                        {stepSkipSummary ? (
                          <p className="mt-2 inline-flex items-center gap-1.5 rounded-[6px] border border-[#14533c]/20 bg-[var(--stone-emerald-tint)] px-2.5 py-1 text-xs font-medium text-[var(--stone-emerald-strong)]">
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
