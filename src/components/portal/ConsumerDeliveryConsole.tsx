'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  KeyRound,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  cancelReadyForClaimAction,
  markReadyForClaimAction,
} from '@/app/painel/entregas/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';
import { formatCertificateCode } from '@/lib/damm/damm';
import {
  buildWhatsappDeliveryMessage,
  buildWhatsappShareUrl,
} from '@/lib/validation/claim';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';
import { CERTIFICATE_STATUS_LABELS, CHAIN_STAGE_LABELS } from '@/lib/validation/mint';
import type { CertificateStatus, ChainStage, CompanyRole } from '@/types/database.types';

export interface DeliveryCertificateRow {
  id: string;
  certificate_code: string;
  depth: number;
  parent_id: string | null;
  current_custodian_company_id: string;
  status: CertificateStatus;
  stone_variety: string;
  initial_weight_kg: number;
  area_m2: number | null;
  thickness_mm: number | null;
  piece_count: number | null;
  quarry_lot_ref: string | null;
  claim_ready_at: string | null;
  updated_at: string;
}

export interface ConsumerClaimSummaryRow {
  id: string;
  certificate_id: string;
  claimed_at: string;
  seller_stage: ChainStage;
}

export interface ConsumerDeliveryConsoleProps {
  company: {
    id: string;
    tradeName: string;
    role: CompanyRole;
    municipality: string;
    stateUf: string;
  };
  certificates: DeliveryCertificateRow[];
  claims: ConsumerClaimSummaryRow[];
}

const BRT_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatSaoPauloDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return BRT_FORMATTER.format(date);
}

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
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  throw new Error('Web Crypto API indisponível para gerar chave de idempotência.');
}

export function ConsumerDeliveryConsole({
  company,
  certificates,
  claims,
}: ConsumerDeliveryConsoleProps) {
  const router = useRouter();
  const [prevPropsCerts, setPrevPropsCerts] = useState(certificates);
  const [localCerts, setLocalCerts] = useState(certificates);
  const [busyCertId, setBusyCertId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [issuedPinByCertId, setIssuedPinByCertId] = useState<Record<string, string>>({});
  const [actionKeys, setActionKeys] = useState<Record<string, string>>({});

  if (certificates !== prevPropsCerts) {
    setPrevPropsCerts(certificates);
    setLocalCerts(certificates);
  }

  const claimsByCertId = useMemo(() => {
    const map: Record<string, ConsumerClaimSummaryRow> = {};
    for (const claim of claims) {
      map[claim.certificate_id] = claim;
    }
    return map;
  }, [claims]);

  const readyCertificates = useMemo(
    () =>
      localCerts.filter(
        (c) =>
          c.current_custodian_company_id === company.id &&
          c.depth >= 1 &&
          c.status === 'ready_for_claim',
      ),
    [localCerts, company.id],
  );

  const activeEligibleCertificates = useMemo(
    () =>
      localCerts.filter(
        (c) =>
          c.current_custodian_company_id === company.id &&
          c.depth >= 1 &&
          c.status === 'active',
      ),
    [localCerts, company.id],
  );

  const claimedCertificates = useMemo(
    () =>
      localCerts.filter(
        (c) => c.depth >= 1 && (c.status === 'claimed' || Boolean(claimsByCertId[c.id])),
      ),
    [localCerts, claimsByCertId],
  );

  function getActionKey(prefix: 'mark' | 'cancel', certId: string): string {
    const keyName = `${prefix}:${certId}`;
    const existing = actionKeys[keyName];
    if (existing) {
      return existing;
    }
    const created = createIdempotencyKey();
    setActionKeys((prev) => ({ ...prev, [keyName]: created }));
    return created;
  }

  async function handleMarkReady(cert: DeliveryCertificateRow): Promise<void> {
    setBusyCertId(cert.id);
    setErrorMessage(null);
    const idempotencyKey = getActionKey('mark', cert.id);

    try {
      const result = await markReadyForClaimAction({
        certificateId: cert.id,
        idempotencyKey,
      });

      if (!result.ok) {
        const msg = result.error ?? 'Não foi possível gerar o PIN de entrega.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setActionKeys((prev) => ({ ...prev, [`mark:${cert.id}`]: createIdempotencyKey() }));

      if (result.deliveryPin) {
        const issuedPin = result.deliveryPin;
        setIssuedPinByCertId((prev) => ({ ...prev, [cert.id]: issuedPin }));
      }

      setLocalCerts((prev) =>
        prev.map((item) =>
          item.id === cert.id
            ? {
                ...item,
                status: 'ready_for_claim',
                claim_ready_at: result.claimReadyAt ?? new Date().toISOString(),
              }
            : item,
        ),
      );

      toast.success(result.message ?? 'PIN de entrega gerado com sucesso.');
      router.refresh();
    } catch {
      const msg = 'Falha ao comunicar com o servidor para gerar o PIN.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setBusyCertId(null);
    }
  }

  async function handleCancelReady(cert: DeliveryCertificateRow): Promise<void> {
    setBusyCertId(cert.id);
    setErrorMessage(null);
    const idempotencyKey = getActionKey('cancel', cert.id);

    try {
      const result = await cancelReadyForClaimAction({
        certificateId: cert.id,
        idempotencyKey,
      });

      if (!result.ok) {
        const msg = result.error ?? 'Não foi possível cancelar a liberação de entrega.';
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      setActionKeys((prev) => ({ ...prev, [`cancel:${cert.id}`]: createIdempotencyKey() }));
      setIssuedPinByCertId((prev) => {
        const next = { ...prev };
        delete next[cert.id];
        return next;
      });
      setLocalCerts((prev) =>
        prev.map((item) =>
          item.id === cert.id ? { ...item, status: 'active', claim_ready_at: null } : item,
        ),
      );

      toast.success(result.message ?? 'Liberação cancelada.');
      router.refresh();
    } catch {
      const msg = 'Falha ao comunicar com o servidor para cancelar a entrega.';
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setBusyCertId(null);
    }
  }

  async function handleCopyShareMessage(cert: DeliveryCertificateRow, pin?: string): Promise<void> {
    const origin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const message = buildWhatsappDeliveryMessage({
      certificateCode: cert.certificate_code,
      stoneVariety: cert.stone_variety,
      sellerTradeName: company.tradeName,
      deliveryPin: pin ?? null,
      verifyBaseUrl: origin,
    });

    try {
      await navigator.clipboard.writeText(message);
      toast.success(
        pin
          ? 'Mensagem com código e PIN copiada para a área de transferência.'
          : 'Link de verificação do certificado copiado.',
      );
    } catch {
      toast.error('Não foi possível copiar automaticamente neste navegador.');
    }
  }

  function resolveWhatsappHref(cert: DeliveryCertificateRow, pin?: string): string {
    const origin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    return buildWhatsappShareUrl(
      buildWhatsappDeliveryMessage({
        certificateCode: cert.certificate_code,
        stoneVariety: cert.stone_variety,
        sellerTradeName: company.tradeName,
        deliveryPin: pin ?? null,
        verifyBaseUrl: origin,
      }),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMessage ? (
        <div
          role="alert"
          className="rounded-[10px] border border-red-700/25 bg-red-50/85 p-4 text-sm font-medium text-red-900"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* 1. Lotes aguardando reivindicação do consumidor */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
              <CardTitle>Aguardando reivindicação do consumidor final</CardTitle>
            </div>
            <Badge variant="pending">{readyCertificates.length} com PIN ativo</Badge>
          </div>
          <CardDescription>
            Envie o código do certificado e o PIN de 6 dígitos no recibo ou pelo WhatsApp. O PIN
            é armazenado apenas como hash bcrypt; caso precise, reemita ou cancele antes do
            consumidor reivindicar.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {readyCertificates.length === 0 ? (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhum lote aguardando reivindicação no momento.
            </p>
          ) : (
            <ul className="space-y-4">
              {readyCertificates.map((cert) => {
                const issuedPin = issuedPinByCertId[cert.id];
                const isBusy = busyCertId === cert.id;

                return (
                  <li
                    key={cert.id}
                    data-testid={`ready-delivery-${cert.id}`}
                    className="space-y-3 rounded-[14px] border border-[#14533c]/25 bg-[var(--stone-emerald-tint)]/55 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-lg font-medium tabular-nums text-[var(--foreground)]">
                          {formatCertificateCode(cert.certificate_code)}
                        </span>
                        <Badge variant="approved">{CERTIFICATE_STATUS_LABELS.ready_for_claim}</Badge>
                      </div>
                      <span className="text-xs font-medium tabular-nums text-[var(--stone-muted)]">
                        Liberado em {formatSaoPauloDateTime(cert.claim_ready_at)}
                      </span>
                    </div>

                    <p className="text-sm font-medium tabular-nums text-[var(--foreground)]">
                      {cert.stone_variety} · {cert.initial_weight_kg.toLocaleString('pt-BR')} kg
                      {cert.area_m2 !== null ? ` · ${cert.area_m2.toLocaleString('pt-BR')} m²` : ''}
                    </p>

                    {issuedPin ? (
                      <div
                        data-testid={`issued-pin-${cert.id}`}
                        className="space-y-1.5 rounded-[10px] border border-[#14533c]/30 bg-[var(--stone-surface)] p-4"
                      >
                        <p className="text-xs font-medium text-[var(--stone-emerald-strong)]">
                          PIN de entrega (uso único — exiba ou envie agora ao comprador)
                        </p>
                        <p className="font-mono text-3xl font-medium tracking-[0.25em] tabular-nums text-[var(--foreground)]">
                          {issuedPin}
                        </p>
                        <p className="text-xs text-[var(--stone-secondary)]">
                          Por segurança, este PIN não fica salvo em texto claro após sair desta tela.
                        </p>
                      </div>
                    ) : (
                      <p className="rounded-[10px] border border-amber-700/20 bg-amber-50/75 p-3 text-xs text-amber-950">
                        PIN já emitido anteriormente. Caso o comprador tenha perdido o número, clique
                        em <strong className="font-medium">Reemitir novo PIN</strong>.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyShareMessage(cert, issuedPin)}
                      >
                        <Copy className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        {issuedPin ? 'Copiar PIN e Link' : 'Copiar Link /verificar'}
                      </Button>

                      <a
                        href={resolveWhatsappHref(cert, issuedPin)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] bg-[var(--stone-emerald)] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
                      >
                        <MessageCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        Compartilhar no WhatsApp
                      </a>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyCertId !== null}
                        onClick={() => void handleMarkReady(cert)}
                      >
                        <RefreshCw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        {isBusy ? 'Gerando...' : 'Reemitir novo PIN'}
                      </Button>

                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={busyCertId !== null}
                        onClick={() => void handleCancelReady(cert)}
                      >
                        <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        Cancelar liberação
                      </Button>

                      <a
                        href={`/api/public/certificate-pdf/${cert.certificate_code}`}
                        download={`certificado-origem-${cert.certificate_code}.pdf`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <FileDown className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                        Baixar PDF
                      </a>

                      <Link
                        href={`/verificar/${cert.certificate_code}`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-2 text-xs font-medium text-[var(--stone-emerald-strong)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <ExternalLink className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        Abrir /verificar
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 2. Lotes filhos em custódia elegíveis para gerar PIN */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
              <CardTitle>
                Lotes em estoque elegíveis ({COMPANY_ROLE_LABELS[company.role]})
              </CardTitle>
            </div>
            <Badge variant="neutral">{activeEligibleCertificates.length} disponíveis</Badge>
          </div>
          <CardDescription>
            Certificados filhos (profundidade ≥ 1) confirmados em sua custódia. Libere o lote no
            momento da venda ao consumidor final para gerar o PIN de 6 dígitos.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {activeEligibleCertificates.length === 0 ? (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhum lote filho ativo disponível para entrega direta agora.
            </p>
          ) : (
            <ul className="space-y-3">
              {activeEligibleCertificates.map((cert) => {
                const isBusy = busyCertId === cert.id;
                return (
                  <li
                    key={cert.id}
                    data-testid={`eligible-delivery-${cert.id}`}
                    className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-lg font-medium tabular-nums text-[var(--foreground)]">
                          {formatCertificateCode(cert.certificate_code)}
                        </span>
                        <Badge variant="neutral">Prof. {cert.depth}</Badge>
                      </div>
                      <p className="text-sm font-medium tabular-nums text-[var(--foreground)]">
                        {cert.stone_variety} · {cert.initial_weight_kg.toLocaleString('pt-BR')} kg
                        {cert.area_m2 !== null ? ` · ${cert.area_m2.toLocaleString('pt-BR')} m²` : ''}
                      </p>
                      <p className="text-xs text-[var(--stone-secondary)]">
                        {cert.quarry_lot_ref ? `Jazida: ${cert.quarry_lot_ref} · ` : ''}
                        Etapa: {CHAIN_STAGE_LABELS[company.role]}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/api/public/certificate-pdf/${cert.certificate_code}`}
                        download={`certificado-origem-${cert.certificate_code}.pdf`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3.5 py-2 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <FileDown className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                        Baixar PDF
                      </a>

                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyCertId !== null}
                        onClick={() => void handleMarkReady(cert)}
                      >
                        <KeyRound className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        {isBusy ? 'Gerando PIN...' : 'Liberar para Entrega (Gerar PIN)'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 3. Entregas já reivindicadas / travadas */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
              <CardTitle>Entregas reivindicadas pelo consumidor</CardTitle>
            </div>
            <Badge variant="approved">{claimedCertificates.length} travadas</Badge>
          </div>
          <CardDescription>
            Lotes bloqueados de forma permanente na base oficial contra reutilização ou clonagem
            de código.
          </CardDescription>
        </CardHeader>

        <CardContent>
          {claimedCertificates.length === 0 ? (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhuma entrega final reivindicada até o momento.
            </p>
          ) : (
            <ul className="space-y-3">
              {claimedCertificates.map((cert) => {
                const claim = claimsByCertId[cert.id];
                return (
                  <li
                    key={cert.id}
                    data-testid={`claimed-delivery-${cert.id}`}
                    className="flex flex-col justify-between gap-3 rounded-[14px] border border-[var(--stone-border)] bg-[var(--background)]/65 p-4 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-base font-medium tabular-nums text-[var(--foreground)]">
                          {formatCertificateCode(cert.certificate_code)}
                        </span>
                        <Badge variant="approved">
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          {CERTIFICATE_STATUS_LABELS.claimed}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium tabular-nums text-[var(--foreground)]">
                        {cert.stone_variety} · {cert.initial_weight_kg.toLocaleString('pt-BR')} kg
                      </p>
                      <p className="text-xs tabular-nums text-[var(--stone-muted)]">
                        Reivindicado em{' '}
                        {formatSaoPauloDateTime(claim?.claimed_at ?? cert.updated_at)}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/api/public/certificate-pdf/${cert.certificate_code}`}
                        download={`certificado-origem-${cert.certificate_code}.pdf`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <FileDown className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
                        Baixar PDF
                      </a>
                      <Link
                        href={`/verificar/${cert.certificate_code}`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-3 py-1.5 text-xs font-medium text-[var(--stone-emerald-strong)] transition-colors hover:bg-[var(--stone-elevated)]"
                      >
                        <ExternalLink className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        Ver Registro Público
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
