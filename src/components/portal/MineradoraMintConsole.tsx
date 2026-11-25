'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Hammer,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { mintOriginBlockAction } from '@/app/painel/emitir/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Select,
  Textarea,
  type BadgeVariant,
} from '@/components/ui/primitives';
import { formatCertificateCode } from '@/lib/damm/damm';
import {
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
  STONE_VARIETY_PRESETS,
  mintOriginBlockSchema,
} from '@/lib/validation/mint';
import type { CertificateStatus, Database } from '@/types/database.types';

export type MintedCertificateRow = Database['public']['Tables']['certificates']['Row'];

export interface MineradoraCompanySummary {
  id: string;
  tradeName: string;
  municipality: string;
  stateUf: string;
}

export interface MineradoraMintConsoleProps {
  company: MineradoraCompanySummary;
  certificates: MintedCertificateRow[];
}

interface StampSlipData {
  certificateCode: string;
  formattedCode: string;
  stoneVariety: string;
  quarryLotRef: string;
  initialWeightKg: number;
  areaM2: number | null;
  dimensionsCm: string | null;
  createdAt: string;
}

interface LastMintedResult extends StampSlipData {
  certificateId: string;
  idempotentReplay: boolean;
}

const CUSTOM_VARIETY_VALUE = '__custom__';

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
});

const CERTIFICATE_STATUS_BADGE_VARIANT: Record<CertificateStatus, BadgeVariant> = {
  active: 'approved',
  in_transit: 'pending',
  partially_split: 'pending',
  split_exhausted: 'neutral',
  ready_for_claim: 'approved',
  claimed: 'neutral',
  revoked: 'rejected',
};

function createIdempotencyKey(): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  throw new Error('Web Crypto API indisponível para gerar chave de idempotência.');
}

function formatSaoPauloDateTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return DATE_TIME_FORMATTER.format(parsed);
}

function formatQuantity(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—';
  }
  return `${NUMBER_FORMATTER.format(Number(value))} ${unit}`;
}

function computeRemainingBalanceKg(cert: MintedCertificateRow): number {
  const remaining =
    Number(cert.initial_weight_kg) -
    Number(cert.allocated_weight_kg) -
    Number(cert.waste_weight_kg);
  return remaining > 0 ? remaining : 0;
}

function buildSlipDataFromRow(cert: MintedCertificateRow): StampSlipData {
  return {
    certificateCode: cert.certificate_code,
    formattedCode: formatCertificateCode(cert.certificate_code),
    stoneVariety: cert.stone_variety,
    quarryLotRef: cert.quarry_lot_ref ?? 'Lote não informado',
    initialWeightKg: Number(cert.initial_weight_kg),
    areaM2: cert.area_m2 !== null ? Number(cert.area_m2) : null,
    dimensionsCm: cert.dimensions_cm,
    createdAt: cert.created_at,
  };
}

export function MineradoraMintConsole({
  company,
  certificates,
}: MineradoraMintConsoleProps) {
  const router = useRouter();
  const slipTitleId = useId();
  const slipDescId = useId();

  const [stoneVarietyChoice, setStoneVarietyChoice] = useState<string>(
    STONE_VARIETY_PRESETS[0],
  );
  const [customStoneVariety, setCustomStoneVariety] = useState('');
  const [quarryLotRef, setQuarryLotRef] = useState('');
  const [initialWeightKg, setInitialWeightKg] = useState('');
  const [showOptionalFields, setShowOptionalFields] = useState(false);
  const [areaM2, setAreaM2] = useState('');
  const [dimensionsCm, setDimensionsCm] = useState('');
  const [notes, setNotes] = useState('');

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey(),
  );
  const [retryArmed, setRetryArmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [lastMinted, setLastMinted] = useState<LastMintedResult | null>(null);
  const [stampSlip, setStampSlip] = useState<StampSlipData | null>(null);

  useEffect(() => {
    if (!stampSlip) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setStampSlip(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stampSlip]);

  async function handleCopyCode(formattedCode: string) {
    try {
      if (!navigator?.clipboard?.writeText) {
        toast.error('Área de transferência indisponível neste navegador.');
        return;
      }
      await navigator.clipboard.writeText(formattedCode);
      toast.success(`Código ${formattedCode} copiado.`);
    } catch {
      toast.error('Não foi possível copiar o código automaticamente.');
    }
  }

  function clearFieldError(field: string) {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  async function handleMintSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const resolvedVariety =
      stoneVarietyChoice === CUSTOM_VARIETY_VALUE
        ? customStoneVariety.trim()
        : stoneVarietyChoice;

    const payload = {
      stoneVariety: resolvedVariety,
      quarryLotRef: quarryLotRef.trim(),
      initialWeightKg,
      areaM2: areaM2.trim() ? areaM2 : null,
      dimensionsCm: dimensionsCm.trim() ? dimensionsCm.trim() : null,
      notes: notes.trim() ? notes.trim() : null,
      idempotencyKey,
    };

    const parsed = mintOriginBlockSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSubmitError(
        parsed.error.issues[0]?.message ?? 'Revise os campos do bloco antes de emitir.',
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const result = await mintOriginBlockAction(payload);

      if (!result.ok || !result.certificate) {
        if (result.fieldErrors) {
          const serverErrors: Record<string, string> = {};
          for (const [key, messages] of Object.entries(result.fieldErrors)) {
            if (messages && messages.length > 0) {
              serverErrors[key] = messages[0];
            }
          }
          setFieldErrors(serverErrors);
        }
        const message =
          result.error ??
          'Não foi possível emitir o certificado. Reenvie para reutilizar a mesma chave.';
        setSubmitError(message);
        setRetryArmed(true);
        toast.error(message);
        return;
      }

      const mintedSlip: LastMintedResult = {
        certificateId: result.certificate.certificateId,
        certificateCode: result.certificate.certificateCode,
        formattedCode: result.certificate.formattedCode,
        idempotentReplay: result.certificate.idempotentReplay,
        stoneVariety: parsed.data.stoneVariety,
        quarryLotRef: parsed.data.quarryLotRef,
        initialWeightKg: parsed.data.initialWeightKg,
        areaM2: parsed.data.areaM2,
        dimensionsCm: parsed.data.dimensionsCm,
        createdAt: new Date().toISOString(),
      };

      setLastMinted(mintedSlip);
      setIdempotencyKey(createIdempotencyKey());
      setRetryArmed(false);
      setSubmitError(null);
      setFieldErrors({});
      setQuarryLotRef('');
      setInitialWeightKg('');
      setAreaM2('');
      setDimensionsCm('');
      setNotes('');

      if (result.certificate.idempotentReplay) {
        toast.success(
          `Reenvio seguro confirmado: código ${result.certificate.formattedCode} preservado sem duplicação.`,
        );
      } else {
        toast.success(
          `Certificado ${result.certificate.formattedCode} emitido na jazida.`,
        );
      }

      router.refresh();
    } catch {
      const networkMsg =
        'Falha de conexão ao emitir na jazida. Toque novamente em Emitir para reenviar sem duplicação.';
      setSubmitError(networkMsg);
      setRetryArmed(true);
      toast.error(networkMsg);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div className={stampSlip ? 'print-hidden space-y-6' : 'space-y-6'}>
        {lastMinted ? (
          <section
            aria-label="Último certificado emitido"
            className="rounded-2xl border-2 border-emerald-700/45 bg-emerald-50 p-5 text-[#064e3b] shadow-sm sm:p-6"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="approved">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {lastMinted.idempotentReplay
                      ? 'Reenvio Seguro Confirmado'
                      : 'Certificado Emitido na Jazida'}
                  </Badge>
                  <span className="text-xs font-semibold text-[#064e3b]/80">
                    Dígito verificador Damm ativo
                  </span>
                </div>
                <p className="font-mono text-2xl font-extrabold tracking-wider text-[#064e3b] sm:text-3xl">
                  {lastMinted.formattedCode}
                </p>
                <p className="text-sm font-medium text-[#064e3b]/90">
                  {lastMinted.stoneVariety} • Lote {lastMinted.quarryLotRef} •{' '}
                  {formatQuantity(lastMinted.initialWeightKg, 'kg')}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void handleCopyCode(lastMinted.formattedCode)}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copiar código
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setStampSlip(lastMinted)}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Imprimir Ficha 1 cm
                </Button>
                <Link
                  href="/painel/transferir"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--stone-emerald)] bg-white px-4 py-2 text-sm font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-100/70"
                >
                  Transferir bloco
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </section>
        ) : null}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-1.5 flex items-center gap-2">
                  <Hammer
                    className="h-5 w-5 text-[var(--stone-emerald)]"
                    aria-hidden="true"
                  />
                  <CardTitle>Registrar Novo Bloco Bruto na Jazida</CardTitle>
                </div>
                <CardDescription>
                  Formulário enxuto para operação em campo (3G): informe variedade, setor/lote
                  e peso inicial para gerar um número Damm não sequencial.
                </CardDescription>
              </div>
              <Badge variant="neutral">
                {company.tradeName} • {company.municipality}/{company.stateUf}
              </Badge>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleMintSubmit} noValidate className="space-y-5">
              {submitError ? (
                <div
                  role="alert"
                  className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-950"
                >
                  <p>{submitError}</p>
                </div>
              ) : null}

              {retryArmed ? (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950"
                >
                  <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]" aria-hidden="true" />
                  <div>
                    <p>
                      Chave de idempotência preservada para reenvio seguro sem duplicação.
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] opacity-80">
                      ID da tentativa: {idempotencyKey}
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Variedade da pedra"
                  htmlFor="mint-stone-variety"
                  required
                  error={
                    stoneVarietyChoice !== CUSTOM_VARIETY_VALUE
                      ? fieldErrors.stoneVariety
                      : undefined
                  }
                >
                  <Select
                    id="mint-stone-variety"
                    value={stoneVarietyChoice}
                    disabled={isSubmitting}
                    hasError={
                      stoneVarietyChoice !== CUSTOM_VARIETY_VALUE &&
                      Boolean(fieldErrors.stoneVariety)
                    }
                    onChange={(event) => {
                      setStoneVarietyChoice(event.target.value);
                      clearFieldError('stoneVariety');
                    }}
                  >
                    {STONE_VARIETY_PRESETS.map((preset) => (
                      <option key={preset} value={preset}>
                        {preset}
                      </option>
                    ))}
                    <option value={CUSTOM_VARIETY_VALUE}>Outra (personalizada)</option>
                  </Select>
                </Field>

                {stoneVarietyChoice === CUSTOM_VARIETY_VALUE ? (
                  <Field
                    label="Variedade personalizada"
                    htmlFor="mint-custom-variety"
                    required
                    error={fieldErrors.stoneVariety}
                  >
                    <Input
                      id="mint-custom-variety"
                      type="text"
                      value={customStoneVariety}
                      disabled={isSubmitting}
                      hasError={Boolean(fieldErrors.stoneVariety)}
                      placeholder="Ex.: Quartzito São Thomé Verde"
                      onChange={(event) => {
                        setCustomStoneVariety(event.target.value);
                        clearFieldError('stoneVariety');
                      }}
                    />
                  </Field>
                ) : null}

                <Field
                  label="Setor / Referência do Lote na Jazida"
                  htmlFor="mint-quarry-lot-ref"
                  required
                  error={fieldErrors.quarryLotRef}
                >
                  <Input
                    id="mint-quarry-lot-ref"
                    type="text"
                    value={quarryLotRef}
                    disabled={isSubmitting}
                    hasError={Boolean(fieldErrors.quarryLotRef)}
                    placeholder="Ex.: Frente Sul — Bancada 03"
                    onChange={(event) => {
                      setQuarryLotRef(event.target.value);
                      clearFieldError('quarryLotRef');
                    }}
                  />
                </Field>

                <Field
                  label="Peso inicial do bloco (kg)"
                  htmlFor="mint-initial-weight-kg"
                  required
                  hint="Base oficial para conservação de massa nos desdobramentos futuros."
                  error={fieldErrors.initialWeightKg}
                >
                  <Input
                    id="mint-initial-weight-kg"
                    type="number"
                    step="0.001"
                    min="0.001"
                    inputMode="decimal"
                    value={initialWeightKg}
                    disabled={isSubmitting}
                    hasError={Boolean(fieldErrors.initialWeightKg)}
                    placeholder="Ex.: 2450"
                    onChange={(event) => {
                      setInitialWeightKg(event.target.value);
                      clearFieldError('initialWeightKg');
                    }}
                  />
                </Field>
              </div>

              <div className="rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-4">
                <button
                  type="button"
                  aria-expanded={showOptionalFields}
                  onClick={() => setShowOptionalFields((prev) => !prev)}
                  className="flex w-full items-center justify-between gap-2 text-left text-sm font-bold text-[var(--foreground)] cursor-pointer"
                >
                  <span>Dados opcionais do bloco (área m², dimensões e observações)</span>
                  {showOptionalFields ? (
                    <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </button>

                {showOptionalFields ? (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Área estimada (m²)"
                      htmlFor="mint-area-m2"
                      error={fieldErrors.areaM2}
                    >
                      <Input
                        id="mint-area-m2"
                        type="number"
                        step="0.001"
                        min="0.001"
                        inputMode="decimal"
                        value={areaM2}
                        disabled={isSubmitting}
                        hasError={Boolean(fieldErrors.areaM2)}
                        placeholder="Ex.: 44.5"
                        onChange={(event) => {
                          setAreaM2(event.target.value);
                          clearFieldError('areaM2');
                        }}
                      />
                    </Field>

                    <Field
                      label="Dimensões (cm)"
                      htmlFor="mint-dimensions-cm"
                      error={fieldErrors.dimensionsCm}
                    >
                      <Input
                        id="mint-dimensions-cm"
                        type="text"
                        value={dimensionsCm}
                        disabled={isSubmitting}
                        hasError={Boolean(fieldErrors.dimensionsCm)}
                        placeholder="Ex.: 220 x 110 x 45"
                        onChange={(event) => {
                          setDimensionsCm(event.target.value);
                          clearFieldError('dimensionsCm');
                        }}
                      />
                    </Field>

                    <Field
                      label="Observações da jazida"
                      htmlFor="mint-notes"
                      className="sm:col-span-2"
                      error={fieldErrors.notes}
                    >
                      <Textarea
                        id="mint-notes"
                        rows={3}
                        value={notes}
                        disabled={isSubmitting}
                        hasError={Boolean(fieldErrors.notes)}
                        placeholder="Anotações sobre extração, veios ou condições do lote."
                        onChange={(event) => {
                          setNotes(event.target.value);
                          clearFieldError('notes');
                        }}
                      />
                    </Field>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[var(--stone-muted)]">
                  Emissão protegida contra duplo toque e instabilidade 3G via chave UUID única.
                </p>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto"
                >
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  {isSubmitting
                    ? 'Emitindo certificado...'
                    : 'Emitir Certificado de Origem'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Blocos Emitidos pela Jazida</CardTitle>
                <CardDescription>
                  Copie o código formatado em 1 toque ou imprima a Ficha de Carimbo 1 cm para
                  marcação com tinta solvente antes do transporte.
                </CardDescription>
              </div>
              <Badge variant="neutral">
                {certificates.length}{' '}
                {certificates.length === 1 ? 'bloco registrado' : 'blocos registrados'}
              </Badge>
            </div>
          </CardHeader>

          <CardContent>
            {certificates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-6 text-center text-sm text-[var(--stone-muted)]">
                Nenhum bloco bruto emitido ainda. Preencha o formulário acima para registrar o
                primeiro certificado de origem.
              </div>
            ) : (
              <ul className="space-y-4">
                {certificates.map((cert) => {
                  const formattedCode = formatCertificateCode(cert.certificate_code);
                  const remainingBalance = computeRemainingBalanceKg(cert);

                  return (
                    <li
                      key={cert.id}
                      data-testid={`minted-cert-${cert.id}`}
                      className="rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-4 shadow-xs sm:p-5"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-xl font-extrabold tracking-wider text-[var(--foreground)]">
                              {formattedCode}
                            </span>
                            <Badge variant={CERTIFICATE_STATUS_BADGE_VARIANT[cert.status]}>
                              {CERTIFICATE_STATUS_LABELS[cert.status]}
                            </Badge>
                            <Badge variant="neutral">
                              Etapa: {CHAIN_STAGE_LABELS[cert.current_stage]}
                            </Badge>
                          </div>

                          <p className="text-sm font-bold text-[var(--foreground)]">
                            {cert.stone_variety}
                          </p>

                          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-[var(--stone-muted)]">
                            <span>
                              <strong>Lote/Setor:</strong>{' '}
                              {cert.quarry_lot_ref ?? 'Não informado'}
                            </span>
                            <span>
                              <strong>Peso inicial:</strong>{' '}
                              {formatQuantity(Number(cert.initial_weight_kg), 'kg')}
                            </span>
                            <span>
                              <strong>Saldo disponível:</strong>{' '}
                              {formatQuantity(remainingBalance, 'kg')}
                            </span>
                            {cert.area_m2 !== null ? (
                              <span>
                                <strong>Área estimada:</strong>{' '}
                                {formatQuantity(Number(cert.area_m2), 'm²')}
                              </span>
                            ) : null}
                            {cert.dimensions_cm ? (
                              <span>
                                <strong>Dimensões:</strong> {cert.dimensions_cm}
                              </span>
                            ) : null}
                            <span>
                              <strong>Emitido em:</strong>{' '}
                              <time dateTime={cert.created_at}>
                                {formatSaoPauloDateTime(cert.created_at)}
                              </time>
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 lg:shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleCopyCode(formattedCode)}
                          >
                            <Copy className="h-4 w-4" aria-hidden="true" />
                            Copiar código
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setStampSlip(buildSlipDataFromRow(cert))}
                          >
                            <Printer className="h-4 w-4" aria-hidden="true" />
                            Imprimir Ficha 1 cm
                          </Button>
                          {cert.status === 'active' ? (
                            <Link
                              href="/painel/transferir"
                              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--stone-emerald)] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
                            >
                              Enviar ao Beneficiamento
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {stampSlip ? (
        <div
          className="stamp-slip-overlay fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setStampSlip(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={slipTitleId}
            aria-describedby={slipDescId}
            className="stamp-slip-sheet w-full max-w-xl rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--stone-border)] pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-emerald-strong)]">
                  Selo Pedras de São Thomé • Controle de Origem
                </p>
                <h2
                  id={slipTitleId}
                  className="mt-1 text-xl font-extrabold tracking-tight text-[var(--foreground)]"
                >
                  Ficha de Carimbo 1 cm
                </h2>
                <p id={slipDescId} className="mt-0.5 text-xs text-[var(--stone-muted)]">
                  Guia operacional de marcação física na borda da pedra antes do envio ao
                  Beneficiamento.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar ficha de carimbo"
                onClick={() => setStampSlip(null)}
                className="print-hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] text-[var(--foreground)] hover:bg-[var(--stone-elevated)] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border-2 border-stone-900 bg-white p-5 text-center text-stone-950">
              <p className="text-xs font-bold uppercase tracking-widest text-stone-600">
                Código Formatado para Carimbo (Damm)
              </p>
              <p className="mt-2 font-mono text-4xl font-black tracking-widest sm:text-5xl">
                {stampSlip.formattedCode}
              </p>
              <p className="mt-2 font-mono text-base font-bold tracking-wider text-stone-700">
                Dígitos contínuos: {stampSlip.certificateCode}
              </p>
              <p className="mt-2 text-xs font-semibold text-stone-700">
                O último algarismo é o dígito verificador Damm. Somente dígitos numéricos
                0–9 (sem letras nem QR code).
              </p>
            </div>

            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Mineradora Emissora
                </dt>
                <dd className="mt-1 font-bold text-[var(--foreground)]">
                  {company.tradeName} ({company.municipality}/{company.stateUf})
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Variedade
                </dt>
                <dd className="mt-1 font-bold text-[var(--foreground)]">
                  {stampSlip.stoneVariety}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Setor / Lote na Jazida
                </dt>
                <dd className="mt-1 font-semibold text-[var(--foreground)]">
                  {stampSlip.quarryLotRef}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Peso Inicial / Emissão (Brasília)
                </dt>
                <dd className="mt-1 font-semibold text-[var(--foreground)]">
                  {formatQuantity(stampSlip.initialWeightKg, 'kg')} •{' '}
                  {formatSaoPauloDateTime(stampSlip.createdAt)}
                </dd>
              </div>
              {stampSlip.areaM2 !== null || stampSlip.dimensionsCm ? (
                <div className="rounded-xl border border-[var(--stone-border)] p-3 sm:col-span-2">
                  <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                    Especificações Adicionais
                  </dt>
                  <dd className="mt-1 font-semibold text-[var(--foreground)]">
                    {[
                      stampSlip.areaM2 !== null
                        ? `Área estimada: ${formatQuantity(stampSlip.areaM2, 'm²')}`
                        : null,
                      stampSlip.dimensionsCm
                        ? `Dimensões: ${stampSlip.dimensionsCm}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-4 rounded-xl border border-stone-300 bg-stone-50 p-3.5 text-xs leading-relaxed text-stone-800">
              <p className="font-bold uppercase tracking-wider text-stone-900">
                Padrão Físico de Carimbo 1 cm
              </p>
              <p className="mt-1">
                Utilize tipografia de abertura ampla <strong>OCR-B</strong> ou{' '}
                <strong>DIN 1451</strong> (altura de 6,0 a 7,5 mm em borda ≥ 10 mm) com{' '}
                <strong>tinta solvente preta ou pigmento opaco resistente à água</strong> e
                espaçamento mínimo de +10% entre dígitos.
              </p>
            </div>

            <div className="print-hidden mt-5 flex flex-wrap justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStampSlip(null)}
              >
                Fechar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Imprimir Ficha
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
