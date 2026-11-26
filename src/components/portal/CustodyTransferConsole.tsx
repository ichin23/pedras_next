'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  History,
  Inbox,
  KeyRound,
  PackageCheck,
  RefreshCw,
  Route,
  Scissors,
  Send,
  XCircle,
} from 'lucide-react';
import {
  cancelTransferAction,
  confirmTransferAction,
  initiateTransferAction,
  rejectTransferAction,
} from '@/app/painel/transferir/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Modal,
  Select,
  Textarea,
  type BadgeVariant,
} from '@/components/ui/primitives';
import { StoneEdgeOcrCapture } from '@/components/ocr/StoneEdgeOcrCapture';
import { formatCertificateCode, normalizeCertificateDigits } from '@/lib/damm/damm';
import { formatCnpj } from '@/lib/validation/cnpj';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';
import {
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
} from '@/lib/validation/mint';
import {
  TRANSFER_STATUS_LABELS,
  canRoleInitiateTransfers,
  canRoleReceiveTransfers,
  describeSkippedStages,
  isCertificateEligibleForOutboundTransfer,
} from '@/lib/validation/transfer';
import type {
  CertificateStatus,
  ChainStage,
  CompanyRole,
  Database,
  TransferStatus,
} from '@/types/database.types';

export type TransferCertificateRow =
  Database['public']['Tables']['certificates']['Row'];
export type TransferRow = Database['public']['Tables']['transfers']['Row'];

export interface CounterpartySummary {
  id: string;
  trade_name: string;
  legal_name: string;
  cnpj: string;
  role: CompanyRole;
  municipality: string;
  state_uf: string;
}

export interface TransferCompanyContext {
  id: string;
  tradeName: string;
  role: CompanyRole;
  municipality: string;
  stateUf: string;
}

export interface CustodyTransferConsoleProps {
  company: TransferCompanyContext;
  certificates: TransferCertificateRow[];
  transfers: TransferRow[];
  outboundCounterparties: CounterpartySummary[];
  companyNamesById: Record<string, CounterpartySummary | undefined>;
}

type TransferOperation = 'cancel' | 'confirm' | 'reject';

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
});

const TRANSFER_STATUS_BADGE_VARIANT: Record<TransferStatus, BadgeVariant> = {
  pending: 'pending',
  accepted: 'approved',
  rejected: 'rejected',
  cancelled: 'neutral',
};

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

function formatWeightKg(value: number | null | undefined): string {
  return formatQuantity(value, 'kg');
}

function computeRemainingBalanceKg(cert: TransferCertificateRow): number {
  const remaining =
    Number(cert.initial_weight_kg) -
    Number(cert.allocated_weight_kg) -
    Number(cert.waste_weight_kg);
  return remaining > 0 ? Math.round(remaining * 1000) / 1000 : 0;
}

function resolveCompanyDisplay(
  companyNamesById: Record<string, CounterpartySummary | undefined>,
  companyId: string,
  stage?: ChainStage,
): { name: string; detail: string | null } {
  const entry = companyNamesById?.[companyId];
  if (!entry) {
    return {
      name: stage
        ? `Contraparte (${CHAIN_STAGE_LABELS[stage]}) indisponível ou suspensa`
        : 'Contraparte indisponível ou suspensa',
      detail: 'Identificação cadastral indisponível na lista de empresas ativas.',
    };
  }
  return {
    name: entry.trade_name,
    detail: `${formatCnpj(entry.cnpj)} • ${entry.municipality}/${entry.state_uf}`,
  };
}

function resolveCertificateDisplay(
  certificatesById: Record<string, TransferCertificateRow | undefined>,
  certificateId: string,
): {
  formattedCode: string;
  stoneVariety: string;
  quarryLotRef: string | null;
  weightLabel: string | null;
  areaLabel: string | null;
  thicknessLabel: string | null;
  pieceCount: number | null;
  depth: number | null;
  hasFullRecord: boolean;
} {
  const cert = certificatesById?.[certificateId];
  if (!cert) {
    return {
      formattedCode: 'Certificado fora da custódia atual',
      stoneVariety: 'Detalhes do bloco protegidos após devolução ou encerramento',
      quarryLotRef: null,
      weightLabel: null,
      areaLabel: null,
      thicknessLabel: null,
      pieceCount: null,
      depth: null,
      hasFullRecord: false,
    };
  }
  return {
    formattedCode: formatCertificateCode(cert.certificate_code),
    stoneVariety: cert.stone_variety,
    quarryLotRef: cert.quarry_lot_ref,
    weightLabel: formatWeightKg(Number(cert.initial_weight_kg)),
    areaLabel: cert.area_m2 !== null ? formatQuantity(Number(cert.area_m2), 'm²') : null,
    thicknessLabel:
      cert.thickness_mm !== null ? `${Number(cert.thickness_mm)} mm` : null,
    pieceCount: cert.piece_count,
    depth: cert.depth,
    hasFullRecord: true,
  };
}

function buildInitialTransferKeys(transfers: TransferRow[]): Record<string, string> {
  const keys: Record<string, string> = {};
  for (const transfer of transfers) {
    if (transfer.status === 'pending') {
      keys[`cancel:${transfer.id}`] = createIdempotencyKey();
      keys[`confirm:${transfer.id}`] = createIdempotencyKey();
      keys[`reject:${transfer.id}`] = createIdempotencyKey();
    }
  }
  return keys;
}

function getOutboundCardCopy(role: CompanyRole): {
  title: string;
  description: string;
  stageBadge: string;
  counterpartyLabel: string;
  counterpartyHint: string;
  footerNote: string;
} {
  switch (role) {
    case 'mineradora':
      return {
        title: 'Iniciar Transferência ao Beneficiamento',
        description:
          'Primeira etapa obrigatória: transferência permitida exclusivamente para empresas de Beneficiamento aprovadas.',
        stageBadge: 'Etapa 1: Mineradora → Beneficiamento',
        counterpartyLabel: 'Beneficiamento destinatário (aprovado)',
        counterpartyHint: 'Lista restrita a empresas aprovadas com papel Beneficiamento.',
        footerNote:
          'A custódia só muda de titular após confirmação física do Beneficiamento.',
      };
    case 'beneficiamento':
      return {
        title: 'Iniciar Transferência de Lote Filho',
        description:
          'Transfira lotes filhos ativos (profundidade ≥ 1) diretamente para Importadora, Distribuidora ou Loja, pulando etapas não aplicáveis.',
        stageBadge: 'Beneficiamento → Importadora | Distribuidora | Loja',
        counterpartyLabel: 'Empresa destinatária aprovada',
        counterpartyHint:
          'Empresas aprovadas como Importadora, Distribuidora ou Loja.',
        footerNote:
          'A custódia só muda de titular após confirmação física da empresa destinatária.',
      };
    case 'importadora':
      return {
        title: 'Iniciar Transferência de Saída',
        description:
          'Encaminhe lotes certificados para uma Distribuidora ou diretamente para Loja.',
        stageBadge: 'Importadora → Distribuidora | Loja',
        counterpartyLabel: 'Empresa destinatária aprovada',
        counterpartyHint: 'Empresas aprovadas como Distribuidora ou Loja.',
        footerNote:
          'A custódia só muda de titular após confirmação física do destinatário.',
      };
    case 'distribuidora':
      return {
        title: 'Iniciar Transferência para Loja',
        description:
          'Encaminhe lotes em custódia para Lojas credenciadas na etapa de varejo.',
        stageBadge: 'Distribuidora → Loja',
        counterpartyLabel: 'Loja destinatária (aprovada)',
        counterpartyHint: 'Lista restrita a empresas aprovadas com papel Loja.',
        footerNote:
          'A custódia só muda de titular após confirmação física da Loja.',
      };
    case 'loja':
      return {
        title: 'Transferências de Saída',
        description: 'A etapa final de varejo recebe lotes em custódia para comercialização.',
        stageBadge: 'Etapa final B2B: Loja',
        counterpartyLabel: 'Empresa destinatária',
        counterpartyHint: '',
        footerNote: '',
      };
  }
}

export function CustodyTransferConsole({
  company,
  certificates,
  transfers,
  outboundCounterparties,
  companyNamesById,
}: CustodyTransferConsoleProps) {
  const router = useRouter();
  const canInitiate = canRoleInitiateTransfers(company.role);
  const canReceive = canRoleReceiveTransfers(company.role);
  const outboundCopy = getOutboundCardCopy(company.role);

  const certificatesById = useMemo(() => {
    const map: Record<string, TransferCertificateRow | undefined> = {};
    for (const cert of certificates) {
      map[cert.id] = cert;
    }
    return map;
  }, [certificates]);

  const eligibleOutboundCertificates = useMemo(
    () =>
      certificates.filter((cert) =>
        isCertificateEligibleForOutboundTransfer(cert, company.id),
      ),
    [certificates, company.id],
  );

  const beneficiamentoBlocksNeedingSplit = useMemo(() => {
    if (company.role !== 'beneficiamento') {
      return [];
    }
    return certificates.filter(
      (cert) =>
        cert.current_custodian_company_id === company.id &&
        cert.current_stage === 'beneficiamento' &&
        ((cert.depth === 0 &&
          (cert.status === 'active' || cert.status === 'partially_split')) ||
          cert.status === 'partially_split'),
    );
  }, [certificates, company.id, company.role]);

  const heldInventory = useMemo(
    () =>
      certificates.filter(
        (cert) =>
          cert.current_custodian_company_id === company.id &&
          (cert.status === 'active' || cert.status === 'partially_split'),
      ),
    [certificates, company.id],
  );

  const pendingOutboundTransfers = useMemo(
    () =>
      transfers.filter(
        (transfer) =>
          transfer.status === 'pending' && transfer.from_company_id === company.id,
      ),
    [transfers, company.id],
  );

  const pendingInboundTransfers = useMemo(
    () =>
      transfers.filter(
        (transfer) =>
          transfer.status === 'pending' && transfer.to_company_id === company.id,
      ),
    [transfers, company.id],
  );

  const resolvedTransferHistory = useMemo(
    () => transfers.filter((transfer) => transfer.status !== 'pending'),
    [transfers],
  );

  const [selectedCertificateId, setSelectedCertificateId] = useState<string>(
    () => eligibleOutboundCertificates[0]?.id ?? '',
  );
  const [selectedCounterpartyId, setSelectedCounterpartyId] = useState<string>(
    () => outboundCounterparties[0]?.id ?? '',
  );
  const [dispatchNote, setDispatchNote] = useState('');

  const [initiateIdempotencyKey, setInitiateIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey(),
  );
  const [initiateRetryArmed, setInitiateRetryArmed] = useState(false);
  const [initiateError, setInitiateError] = useState<string | null>(null);
  const [isInitiating, setIsInitiating] = useState(false);

  const [transferActionKeys, setTransferActionKeys] = useState<Record<string, string>>(
    () => buildInitialTransferKeys(transfers),
  );
  const [retryArmedKeys, setRetryArmedKeys] = useState<Record<string, boolean>>({});
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  const [rejectModalTransfer, setRejectModalTransfer] = useState<TransferRow | null>(
    null,
  );
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [openOcrTransferId, setOpenOcrTransferId] = useState<string | null>(null);
  const [ocrCheckByTransferId, setOcrCheckByTransferId] = useState<
    Record<string, { confirmedDigits: string; matched: boolean; validDamm: boolean }>
  >({});

  const effectiveCertificateId = eligibleOutboundCertificates.some(
    (cert) => cert.id === selectedCertificateId,
  )
    ? selectedCertificateId
    : (eligibleOutboundCertificates[0]?.id ?? '');

  const effectiveCounterpartyId = outboundCounterparties.some(
    (cp) => cp.id === selectedCounterpartyId,
  )
    ? selectedCounterpartyId
    : (outboundCounterparties[0]?.id ?? '');

  const selectedOutboundCert = eligibleOutboundCertificates.find(
    (cert) => cert.id === effectiveCertificateId,
  );
  const selectedCounterparty = outboundCounterparties.find(
    (cp) => cp.id === effectiveCounterpartyId,
  );
  const selectedSkippedStages =
    selectedOutboundCert && selectedCounterparty
      ? describeSkippedStages(
          selectedOutboundCert.current_stage,
          selectedCounterparty.role as ChainStage,
        )
      : { skippedStages: [], label: null };

  function getOrAssignActionKey(
    operation: TransferOperation,
    transferId: string,
  ): { entryKey: string; idempotencyKey: string } {
    const entryKey = `${operation}:${transferId}`;
    const existing = transferActionKeys[entryKey];
    if (existing) {
      return { entryKey, idempotencyKey: existing };
    }
    const created = createIdempotencyKey();
    setTransferActionKeys((prev) =>
      prev[entryKey] ? prev : { ...prev, [entryKey]: created },
    );
    return { entryKey, idempotencyKey: created };
  }

  function rotateActionKey(entryKey: string) {
    setTransferActionKeys((prev) => ({
      ...prev,
      [entryKey]: createIdempotencyKey(),
    }));
    setRetryArmedKeys((prev) => {
      if (!prev[entryKey]) {
        return prev;
      }
      const next = { ...prev };
      delete next[entryKey];
      return next;
    });
  }

  function armActionRetry(entryKey: string) {
    setRetryArmedKeys((prev) => ({
      ...prev,
      [entryKey]: true,
    }));
  }

  async function handleInitiateTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInitiateError(null);

    if (!effectiveCertificateId) {
      setInitiateError('Selecione um certificado ativo em custódia para transferir.');
      return;
    }
    if (!effectiveCounterpartyId) {
      setInitiateError('Selecione uma empresa destinatária aprovada.');
      return;
    }

    setIsInitiating(true);
    try {
      const result = await initiateTransferAction({
        certificateId: effectiveCertificateId,
        toCompanyId: effectiveCounterpartyId,
        idempotencyKey: initiateIdempotencyKey,
        notes: dispatchNote.trim() ? dispatchNote.trim() : null,
      });

      if (!result.ok) {
        const message =
          result.error ?? 'Não foi possível iniciar a transferência agora.';
        setInitiateError(message);
        setInitiateRetryArmed(true);
        toast.error(message);
        return;
      }

      setInitiateIdempotencyKey(createIdempotencyKey());
      setInitiateRetryArmed(false);
      setInitiateError(null);
      setDispatchNote('');
      toast.success(result.message ?? 'Transferência iniciada com sucesso.');
      router.refresh();
    } catch {
      const networkMsg =
        'Falha de conexão ao iniciar transferência. Reenvie para reutilizar a mesma chave.';
      setInitiateError(networkMsg);
      setInitiateRetryArmed(true);
      toast.error(networkMsg);
    } finally {
      setIsInitiating(false);
    }
  }

  async function handleCancelTransfer(transferId: string) {
    const { entryKey, idempotencyKey } = getOrAssignActionKey('cancel', transferId);
    setBusyActionKey(entryKey);

    try {
      const result = await cancelTransferAction({
        transferId,
        idempotencyKey,
      });

      if (!result.ok) {
        armActionRetry(entryKey);
        toast.error(
          result.error ?? 'Não foi possível cancelar a transferência pendente.',
        );
        return;
      }

      rotateActionKey(entryKey);
      toast.success(result.message ?? 'Transferência pendente cancelada.');
      router.refresh();
    } catch {
      armActionRetry(entryKey);
      toast.error(
        'Falha de conexão ao cancelar transferência. Reenvie usando a chave preservada.',
      );
    } finally {
      setBusyActionKey(null);
    }
  }

  async function handleConfirmTransfer(transferId: string) {
    const { entryKey, idempotencyKey } = getOrAssignActionKey('confirm', transferId);
    setBusyActionKey(entryKey);

    try {
      const result = await confirmTransferAction({
        transferId,
        idempotencyKey,
      });

      if (!result.ok) {
        armActionRetry(entryKey);
        toast.error(
          result.error ?? 'Não foi possível confirmar o recebimento físico.',
        );
        return;
      }

      rotateActionKey(entryKey);
      toast.success(result.message ?? 'Recebimento físico confirmado.');
      router.refresh();
    } catch {
      armActionRetry(entryKey);
      toast.error(
        'Falha de conexão ao confirmar recebimento. Reenvie usando a chave preservada.',
      );
    } finally {
      setBusyActionKey(null);
    }
  }

  function openRejectModal(transfer: TransferRow, initialReason = '') {
    getOrAssignActionKey('reject', transfer.id);
    setRejectModalTransfer(transfer);
    setRejectReason(initialReason);
    setRejectError(null);
  }

  async function handleRejectSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectModalTransfer) {
      return;
    }

    const trimmed = rejectReason.trim();
    if (trimmed.length < 5) {
      setRejectError(
        'Informe uma justificativa com pelo menos 5 caracteres para recusar a transferência.',
      );
      return;
    }

    const { entryKey, idempotencyKey } = getOrAssignActionKey(
      'reject',
      rejectModalTransfer.id,
    );
    setRejectError(null);
    setBusyActionKey(entryKey);

    try {
      const result = await rejectTransferAction({
        transferId: rejectModalTransfer.id,
        reason: trimmed,
        idempotencyKey,
      });

      if (!result.ok) {
        const message =
          result.error ?? 'Não foi possível registrar a recusa da transferência.';
        setRejectError(message);
        armActionRetry(entryKey);
        toast.error(message);
        return;
      }

      rotateActionKey(entryKey);
      setRejectModalTransfer(null);
      setRejectReason('');
      setRejectError(null);
      toast.success(result.message ?? 'Transferência recusada com justificativa.');
      router.refresh();
    } catch {
      const networkMsg =
        'Falha de conexão ao recusar transferência. Reenvie para manter a mesma chave.';
      setRejectError(networkMsg);
      armActionRetry(entryKey);
      toast.error(networkMsg);
    } finally {
      setBusyActionKey(null);
    }
  }

  const modalCertDisplay = rejectModalTransfer
    ? resolveCertificateDisplay(certificatesById, rejectModalTransfer.certificate_id)
    : null;
  const modalOriginDisplay = rejectModalTransfer
    ? resolveCompanyDisplay(
        companyNamesById,
        rejectModalTransfer.from_company_id,
        rejectModalTransfer.from_stage,
      )
    : null;
  const modalRejectEntryKey = rejectModalTransfer
    ? `reject:${rejectModalTransfer.id}`
    : null;

  return (
    <div className="space-y-6">
      {canInitiate ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-1.5 flex items-center gap-2">
                  <Send
                    className="h-5 w-5 text-[var(--stone-emerald)]"
                    aria-hidden="true"
                  />
                  <CardTitle>{outboundCopy.title}</CardTitle>
                </div>
                <CardDescription>{outboundCopy.description}</CardDescription>
              </div>
              <Badge variant="approved">{outboundCopy.stageBadge}</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {beneficiamentoBlocksNeedingSplit.length > 0 ? (
              <div
                role="note"
                data-testid="beneficiamento-raw-block-callout"
                className="flex flex-col gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-amber)]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-bold">
                      {beneficiamentoBlocksNeedingSplit.length} bloco(s) aguardando
                      desdobramento
                    </p>
                    <p className="mt-0.5 text-xs">
                      Blocos brutos da jazida ou parcialmente desdobrados precisam ser
                      divididos em lotes filhos antes da transferência para Importadora,
                      Distribuidora ou Loja.
                    </p>
                  </div>
                </div>
                <Link
                  href="/painel/desdobrar"
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[var(--stone-emerald)] bg-white px-4 py-2 text-xs font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-50"
                >
                  <Scissors className="h-4 w-4" aria-hidden="true" />
                  Ir para Desdobramento
                </Link>
              </div>
            ) : null}

            {eligibleOutboundCertificates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-5 text-sm text-[var(--stone-muted)]">
                <p>
                  {company.role === 'beneficiamento'
                    ? 'Nenhum lote filho com status Ativo em custódia disponível para transferência no momento. Desdobre um bloco recebido para gerar lotes filhos transferíveis.'
                    : 'Nenhum certificado com status Ativo em custódia disponível para envio no momento.'}
                </p>
                {company.role === 'mineradora' ? (
                  <Link
                    href="/painel/emitir"
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--stone-emerald-strong)]"
                  >
                    Emitir novo bloco na jazida
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : company.role === 'beneficiamento' ? (
                  <Link
                    href="/painel/desdobrar"
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--stone-emerald-strong)]"
                  >
                    Desdobrar bloco no Beneficiamento
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ) : outboundCounterparties.length === 0 ? (
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-amber)]"
                  aria-hidden="true"
                />
                <p>
                  Nenhuma empresa destinatária elegível aprovada foi encontrada no momento
                  para receber lotes desta etapa.
                </p>
              </div>
            ) : (
              <form onSubmit={handleInitiateTransfer} noValidate className="space-y-4">
                {initiateError ? (
                  <div
                    role="alert"
                    className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-950"
                  >
                    <p>{initiateError}</p>
                  </div>
                ) : null}

                {initiateRetryArmed ? (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950"
                  >
                    <RefreshCw
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]"
                      aria-hidden="true"
                    />
                    <p>
                      Chave de idempotência preservada para reenvio seguro sem duplicação (
                      <span className="font-mono">{initiateIdempotencyKey}</span>).
                    </p>
                  </div>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label={
                      company.role === 'mineradora'
                        ? 'Bloco ativo em custódia'
                        : 'Certificado / Lote filho ativo em custódia'
                    }
                    htmlFor="transfer-certificate-select"
                    required
                  >
                    <Select
                      id="transfer-certificate-select"
                      value={effectiveCertificateId}
                      disabled={isInitiating}
                      onChange={(event) => {
                        setSelectedCertificateId(event.target.value);
                        setInitiateError(null);
                      }}
                    >
                      {eligibleOutboundCertificates.map((cert) => (
                        <option key={cert.id} value={cert.id}>
                          {formatCertificateCode(cert.certificate_code)} —{' '}
                          {cert.stone_variety} ({formatWeightKg(Number(cert.initial_weight_kg))}
                          {cert.depth >= 1 ? ` • Prof. ${cert.depth}` : ''}
                          {cert.quarry_lot_ref ? ` • Lote ${cert.quarry_lot_ref}` : ''})
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field
                    label={outboundCopy.counterpartyLabel}
                    htmlFor="transfer-counterparty-select"
                    required
                    hint={outboundCopy.counterpartyHint}
                  >
                    <Select
                      id="transfer-counterparty-select"
                      value={effectiveCounterpartyId}
                      disabled={isInitiating}
                      onChange={(event) => {
                        setSelectedCounterpartyId(event.target.value);
                        setInitiateError(null);
                      }}
                    >
                      {outboundCounterparties.map((cp) => (
                        <option key={cp.id} value={cp.id}>
                          {COMPANY_ROLE_LABELS[cp.role]} — {cp.trade_name} •{' '}
                          {formatCnpj(cp.cnpj)} • {cp.municipality}/{cp.state_uf}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                {selectedSkippedStages.skippedStages.length > 0 &&
                selectedSkippedStages.label ? (
                  <div
                    role="note"
                    data-testid="outbound-skipped-stages-notice"
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-700/35 bg-emerald-50 p-3.5 text-xs text-[#064e3b]"
                  >
                    <Route
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--stone-emerald)]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-bold">
                        Etapas intermediárias opcionais — envio direto autorizado
                      </p>
                      <p className="mt-0.5">{selectedSkippedStages.label}</p>
                    </div>
                  </div>
                ) : null}

                <Field
                  label="Observação de despacho (opcional)"
                  htmlFor="transfer-dispatch-note"
                  hint="Ex.: placa do caminhão, romaneio ou conferência da carga."
                >
                  <Textarea
                    id="transfer-dispatch-note"
                    rows={3}
                    value={dispatchNote}
                    disabled={isInitiating}
                    placeholder="Ex.: Transporte rodoviário — Prancha 02, romaneio conferido."
                    onChange={(event) => setDispatchNote(event.target.value)}
                  />
                </Field>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-[var(--stone-muted)]">
                    {outboundCopy.footerNote}
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={isInitiating}
                    className="w-full sm:w-auto"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {isInitiating ? 'Enviando transferência...' : 'Iniciar Transferência'}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canInitiate || pendingOutboundTransfers.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock
                  className="h-5 w-5 text-[var(--status-amber)]"
                  aria-hidden="true"
                />
                <CardTitle>Transferências de Saída Pendentes</CardTitle>
              </div>
              <Badge variant="pending">
                {pendingOutboundTransfers.length} pendente(s)
              </Badge>
            </div>
            <CardDescription>
              Enquanto o destinatário não confirmar o recebimento, o envio pode ser
              cancelado com segurança para devolver o certificado ao estoque ativo.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {pendingOutboundTransfers.length === 0 ? (
              <p className="text-sm text-[var(--stone-muted)]">
                Nenhuma transferência de saída aguardando confirmação.
              </p>
            ) : (
              <ul className="space-y-3">
                {pendingOutboundTransfers.map((transfer) => {
                  const certDisplay = resolveCertificateDisplay(
                    certificatesById,
                    transfer.certificate_id,
                  );
                  const destDisplay = resolveCompanyDisplay(
                    companyNamesById,
                    transfer.to_company_id,
                    transfer.to_stage,
                  );
                  const skipped = describeSkippedStages(
                    transfer.from_stage,
                    transfer.to_stage,
                  );
                  const cancelEntryKey = `cancel:${transfer.id}`;
                  const isBusy = busyActionKey === cancelEntryKey;
                  const cancelRetryArmed = Boolean(retryArmedKeys[cancelEntryKey]);

                  return (
                    <li
                      key={transfer.id}
                      data-testid={`pending-outbound-${transfer.id}`}
                      className="rounded-2xl border-2 border-amber-300 bg-amber-50/45 p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-lg font-extrabold text-[var(--foreground)]">
                              {certDisplay.formattedCode}
                            </span>
                            <Badge variant="pending">
                              {TRANSFER_STATUS_LABELS[transfer.status]}
                            </Badge>
                            <Badge variant="neutral">
                              {CHAIN_STAGE_LABELS[transfer.from_stage]} →{' '}
                              {CHAIN_STAGE_LABELS[transfer.to_stage]}
                            </Badge>
                            {skipped.label ? (
                              <Badge variant="approved">Envio direto</Badge>
                            ) : null}
                          </div>
                          <p className="text-sm font-bold text-[var(--foreground)]">
                            Destino ({CHAIN_STAGE_LABELS[transfer.to_stage]}):{' '}
                            {destDisplay.name}
                          </p>
                          {destDisplay.detail ? (
                            <p className="text-xs text-[var(--stone-muted)]">
                              {destDisplay.detail}
                            </p>
                          ) : null}
                          {skipped.label ? (
                            <p className="text-xs font-semibold text-[#064e3b]">
                              {skipped.label}
                            </p>
                          ) : null}
                          <p className="text-xs text-[var(--stone-muted)]">
                            {certDisplay.stoneVariety}
                            {certDisplay.weightLabel ? ` • ${certDisplay.weightLabel}` : ''}
                            {' • '}Iniciada em{' '}
                            <time dateTime={transfer.initiated_at}>
                              {formatSaoPauloDateTime(transfer.initiated_at)}
                            </time>
                          </p>
                          {transfer.dispatch_note ? (
                            <p className="text-xs text-[var(--foreground)]">
                              <strong>Despacho:</strong> {transfer.dispatch_note}
                            </p>
                          ) : null}
                          {cancelRetryArmed ? (
                            <p className="text-xs font-semibold text-amber-950">
                              Chave de idempotência preservada para reenvio do cancelamento.
                            </p>
                          ) : null}
                        </div>

                        <Button
                          type="button"
                          variant="danger"
                          disabled={Boolean(busyActionKey)}
                          onClick={() => void handleCancelTransfer(transfer.id)}
                        >
                          <Ban className="h-4 w-4" aria-hidden="true" />
                          {isBusy ? 'Cancelando...' : 'Cancelar Transferência'}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canReceive ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Inbox
                    className="h-5 w-5 text-[var(--stone-emerald)]"
                    aria-hidden="true"
                  />
                  <CardTitle>Recebimentos Pendentes</CardTitle>
                </div>
                <Badge
                  variant={pendingInboundTransfers.length > 0 ? 'pending' : 'neutral'}
                >
                  {pendingInboundTransfers.length} pendente(s)
                </Badge>
              </div>
              <CardDescription>
                Confira os dados físicos do bloco ou lote recebido antes de confirmar a
                custódia ou recuse informando uma justificativa obrigatória.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {pendingInboundTransfers.length === 0 ? (
                <p className="text-sm text-[var(--stone-muted)]">
                  Nenhum certificado aguardando confirmação de recebimento no momento.
                </p>
              ) : (
                <ul className="space-y-4">
                  {pendingInboundTransfers.map((transfer) => {
                    const certDisplay = resolveCertificateDisplay(
                      certificatesById,
                      transfer.certificate_id,
                    );
                    const originDisplay = resolveCompanyDisplay(
                      companyNamesById,
                      transfer.from_company_id,
                      transfer.from_stage,
                    );
                    const skipped = describeSkippedStages(
                      transfer.from_stage,
                      transfer.to_stage,
                    );
                    const confirmEntryKey = `confirm:${transfer.id}`;
                    const rejectEntryKey = `reject:${transfer.id}`;
                    const isConfirmBusy = busyActionKey === confirmEntryKey;
                    const anyActionBusy = Boolean(busyActionKey);
                    const retryArmed =
                      Boolean(retryArmedKeys[confirmEntryKey]) ||
                      Boolean(retryArmedKeys[rejectEntryKey]);

                    const certRecord = certificatesById[transfer.certificate_id];
                    const isOcrOpen = openOcrTransferId === transfer.id;
                    const ocrCheck = ocrCheckByTransferId[transfer.id];

                    return (
                      <li
                        key={transfer.id}
                        data-testid={`pending-inbound-${transfer.id}`}
                        className="rounded-2xl border-2 border-emerald-700/35 bg-emerald-50/45 p-4 shadow-xs sm:p-5"
                      >
                        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-xl font-extrabold tracking-wider text-[var(--foreground)]">
                                {certDisplay.formattedCode}
                              </span>
                              <Badge variant="pending">
                                {TRANSFER_STATUS_LABELS[transfer.status]}
                              </Badge>
                              <Badge variant="neutral">
                                {CHAIN_STAGE_LABELS[transfer.from_stage]} →{' '}
                                {CHAIN_STAGE_LABELS[transfer.to_stage]}
                              </Badge>
                              {skipped.label ? (
                                <Badge variant="approved">Rota direta</Badge>
                              ) : null}
                            </div>

                            <p className="text-sm font-bold text-[var(--foreground)]">
                              Origem ({CHAIN_STAGE_LABELS[transfer.from_stage]}):{' '}
                              {originDisplay.name}
                            </p>
                            {originDisplay.detail ? (
                              <p className="text-xs text-[var(--stone-muted)]">
                                {originDisplay.detail}
                              </p>
                            ) : null}
                            {skipped.label ? (
                              <p className="text-xs font-semibold text-[#064e3b]">
                                {skipped.label}
                              </p>
                            ) : null}

                            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-[var(--stone-muted)]">
                              <span>
                                <strong>Variedade:</strong> {certDisplay.stoneVariety}
                              </span>
                              {certDisplay.quarryLotRef ? (
                                <span>
                                  <strong>Lote na jazida:</strong>{' '}
                                  {certDisplay.quarryLotRef}
                                </span>
                              ) : null}
                              {certDisplay.weightLabel ? (
                                <span>
                                  <strong>Peso:</strong> {certDisplay.weightLabel}
                                </span>
                              ) : null}
                              {certDisplay.areaLabel ? (
                                <span>
                                  <strong>Área:</strong> {certDisplay.areaLabel}
                                </span>
                              ) : null}
                              {certDisplay.thicknessLabel ? (
                                <span>
                                  <strong>Espessura:</strong> {certDisplay.thicknessLabel}
                                </span>
                              ) : null}
                              {certDisplay.pieceCount !== null ? (
                                <span>
                                  <strong>Peças:</strong> {certDisplay.pieceCount}
                                </span>
                              ) : null}
                              <span>
                                <strong>Enviado em:</strong>{' '}
                                <time dateTime={transfer.initiated_at}>
                                  {formatSaoPauloDateTime(transfer.initiated_at)}
                                </time>
                              </span>
                            </div>

                            {transfer.dispatch_note ? (
                              <div className="rounded-xl border border-[var(--stone-border)] bg-white p-3 text-xs text-[var(--foreground)]">
                                <strong>Observação do remetente:</strong>{' '}
                                {transfer.dispatch_note}
                              </div>
                            ) : null}

                            {retryArmed ? (
                              <p className="text-xs font-semibold text-amber-950">
                                Chave de idempotência preservada para reenvio seguro desta
                                ação.
                              </p>
                            ) : null}

                            {certDisplay.hasFullRecord && certRecord ? (
                              <div className="pt-1 space-y-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-expanded={isOcrOpen}
                                  disabled={anyActionBusy}
                                  onClick={() =>
                                    setOpenOcrTransferId((prev) =>
                                      prev === transfer.id ? null : transfer.id,
                                    )
                                  }
                                >
                                  <Camera className="h-4 w-4" aria-hidden="true" />
                                  Conferir carimbo 1 cm por foto (OCR)
                                </Button>

                                {ocrCheck ? (
                                  ocrCheck.matched ? (
                                    <div
                                      data-testid={`inbound-ocr-match-${transfer.id}`}
                                      className="rounded-xl border border-emerald-400 bg-emerald-100 p-3 text-xs font-bold text-emerald-950"
                                    >
                                      Código confere com a transferência recebida (
                                      <span className="font-mono">
                                        {formatCertificateCode(ocrCheck.confirmedDigits)}
                                      </span>
                                      ).
                                    </div>
                                  ) : (
                                    <div
                                      role="alert"
                                      data-testid={`inbound-ocr-mismatch-${transfer.id}`}
                                      className="flex flex-col gap-2 rounded-xl border-2 border-red-400 bg-red-50 p-3 text-xs text-red-950"
                                    >
                                      <p className="font-bold">
                                        Divergência detectada entre o carimbo lido e o
                                        certificado:{' '}
                                        <span className="font-mono">
                                          {formatCertificateCode(ocrCheck.confirmedDigits)}
                                        </span>{' '}
                                        ≠{' '}
                                        <span className="font-mono">
                                          {formatCertificateCode(certRecord.certificate_code)}
                                        </span>
                                      </p>
                                      <div>
                                        <Button
                                          type="button"
                                          variant="danger"
                                          size="sm"
                                          disabled={anyActionBusy}
                                          onClick={() =>
                                            openRejectModal(
                                              transfer,
                                              `Código carimbado lido na peça (${formatCertificateCode(ocrCheck.confirmedDigits)}) diverge do certificado (${formatCertificateCode(certRecord.certificate_code)}).`,
                                            )
                                          }
                                        >
                                          Recusar com este motivo
                                        </Button>
                                      </div>
                                    </div>
                                  )
                                ) : null}

                                {isOcrOpen ? (
                                  <StoneEdgeOcrCapture
                                    mode="receive_match"
                                    expectedCode={certRecord.certificate_code}
                                    onConfirmCode={(confirmedDigits, meta) => {
                                      const matched =
                                        normalizeCertificateDigits(confirmedDigits) ===
                                        normalizeCertificateDigits(certRecord.certificate_code);
                                      setOcrCheckByTransferId((prev) => ({
                                        ...prev,
                                        [transfer.id]: {
                                          confirmedDigits,
                                          matched,
                                          validDamm: meta.validDamm,
                                        },
                                      }));
                                      setOpenOcrTransferId(null);
                                    }}
                                    onCancel={() => setOpenOcrTransferId(null)}
                                  />
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          <div className="flex flex-col gap-2 sm:flex-row lg:min-w-60 lg:flex-col">
                            <Button
                              type="button"
                              variant="primary"
                              size="lg"
                              disabled={anyActionBusy}
                              onClick={() => void handleConfirmTransfer(transfer.id)}
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              {isConfirmBusy
                                ? 'Confirmando...'
                                : 'Confirmar Recebimento'}
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              disabled={anyActionBusy}
                              onClick={() => openRejectModal(transfer)}
                            >
                              <XCircle className="h-4 w-4" aria-hidden="true" />
                              Recusar com Justificativa
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PackageCheck
                    className="h-5 w-5 text-[var(--stone-emerald)]"
                    aria-hidden="true"
                  />
                  <CardTitle>
                    {company.role === 'beneficiamento'
                      ? 'Blocos e Lotes em Custódia no Beneficiamento'
                      : company.role === 'loja'
                        ? 'Estoque em Custódia na Loja'
                        : `Certificados em Custódia (${CHAIN_STAGE_LABELS[company.role]})`}
                  </CardTitle>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="approved">{heldInventory.length} em custódia</Badge>
                  {company.role === 'beneficiamento' ? (
                    <Link
                      href="/painel/desdobrar"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--stone-emerald)]/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[var(--stone-emerald-strong)] hover:bg-emerald-100"
                    >
                      <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                      Desdobrar Blocos
                    </Link>
                  ) : null}
                </div>
              </div>
              <CardDescription>
                {company.role === 'beneficiamento'
                  ? 'Blocos recebidos da jazida aguardando desdobramento e lotes filhos disponíveis para encaminhamento.'
                  : company.role === 'loja'
                    ? 'Lotes confirmados em estoque nesta loja e rastreados desde a jazida de origem.'
                    : 'Lotes com recebimento físico confirmado e disponíveis para transferência na cadeia.'}
              </CardDescription>
            </CardHeader>

            <CardContent>
              {heldInventory.length === 0 ? (
                <p className="text-sm text-[var(--stone-muted)]">
                  Nenhum certificado confirmado em custódia ainda.
                </p>
              ) : (
                <ul className="space-y-3">
                  {heldInventory.map((cert) => {
                    const originDisplay = resolveCompanyDisplay(
                      companyNamesById,
                      cert.origin_company_id,
                      'mineradora',
                    );
                    const remainingKg = computeRemainingBalanceKg(cert);
                    const needsSplitAtBeneficiamento =
                      company.role === 'beneficiamento' &&
                      (cert.depth === 0 || cert.status === 'partially_split');

                    return (
                      <li
                        key={cert.id}
                        data-testid={`custody-cert-${cert.id}`}
                        className="rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-lg font-extrabold text-[var(--foreground)]">
                              {formatCertificateCode(cert.certificate_code)}
                            </span>
                            <Badge variant={CERTIFICATE_STATUS_BADGE_VARIANT[cert.status]}>
                              {CERTIFICATE_STATUS_LABELS[cert.status]}
                            </Badge>
                            <Badge variant="neutral">
                              {cert.depth === 0
                                ? 'Bloco bruto (Prof. 0)'
                                : `Lote filho (Prof. ${cert.depth})`}
                            </Badge>
                          </div>

                          {needsSplitAtBeneficiamento ? (
                            <Link
                              href="/painel/desdobrar"
                              className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--stone-emerald-strong)] underline-offset-2 hover:underline"
                            >
                              Desdobrar no Beneficiamento
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="text-xs font-bold text-[var(--stone-emerald-strong)]">
                              {company.role === 'loja'
                                ? 'Confirmado no estoque da loja'
                                : 'Pronto para transferência'}
                            </span>
                          )}
                        </div>
                        <p className="mt-1.5 text-sm font-semibold text-[var(--foreground)]">
                          {cert.stone_variety} •{' '}
                          {formatWeightKg(Number(cert.initial_weight_kg))}
                          {cert.status === 'partially_split'
                            ? ` (Saldo livre: ${formatWeightKg(remainingKg)})`
                            : ''}
                          {cert.area_m2 !== null
                            ? ` • ${formatQuantity(Number(cert.area_m2), 'm²')}`
                            : ''}
                          {cert.thickness_mm !== null ? ` • ${cert.thickness_mm} mm` : ''}
                        </p>
                        <p className="mt-1 text-xs text-[var(--stone-muted)]">
                          Origem: {originDisplay.name}
                          {cert.quarry_lot_ref ? ` • Lote ${cert.quarry_lot_ref}` : ''}
                        </p>
                        {cert.depth >= 1 ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <a
                              href={`/api/public/certificate-pdf/${cert.certificate_code}`}
                              download={`certificado-origem-${cert.certificate_code}.pdf`}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--stone-border)] bg-white px-3 py-1.5 text-xs font-bold text-[var(--foreground)] hover:bg-[var(--stone-elevated)]"
                            >
                              <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                              Baixar Certificado PDF
                            </a>
                            {company.role === 'beneficiamento' ||
                            company.role === 'distribuidora' ||
                            company.role === 'loja' ? (
                              <Link
                                href="/painel/entregas"
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--stone-emerald)]/40 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-[var(--stone-emerald-strong)] hover:bg-emerald-100"
                              >
                                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                Entregar ao Consumidor (PIN)
                              </Link>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[var(--stone-emerald)]" aria-hidden="true" />
            <CardTitle>Histórico de Transferências</CardTitle>
          </div>
          <CardDescription>
            Registro completo de handoffs confirmados, cancelados e recusados (horário
            America/Sao_Paulo).
          </CardDescription>
        </CardHeader>

        <CardContent>
          {resolvedTransferHistory.length === 0 ? (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhuma transferência concluída, cancelada ou recusada até o momento.
            </p>
          ) : (
            <ul className="space-y-3">
              {resolvedTransferHistory.map((transfer) => {
                const certDisplay = resolveCertificateDisplay(
                  certificatesById,
                  transfer.certificate_id,
                );
                const fromDisplay = resolveCompanyDisplay(
                  companyNamesById,
                  transfer.from_company_id,
                  transfer.from_stage,
                );
                const toDisplay = resolveCompanyDisplay(
                  companyNamesById,
                  transfer.to_company_id,
                  transfer.to_stage,
                );
                const skipped = describeSkippedStages(
                  transfer.from_stage,
                  transfer.to_stage,
                );

                return (
                  <li
                    key={transfer.id}
                    data-testid={`history-transfer-${transfer.id}`}
                    className="rounded-2xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-4"
                  >
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-base font-extrabold text-[var(--foreground)]">
                            {certDisplay.formattedCode}
                          </span>
                          <Badge variant={TRANSFER_STATUS_BADGE_VARIANT[transfer.status]}>
                            {TRANSFER_STATUS_LABELS[transfer.status]}
                          </Badge>
                          <Badge variant="neutral">
                            {CHAIN_STAGE_LABELS[transfer.from_stage]} →{' '}
                            {CHAIN_STAGE_LABELS[transfer.to_stage]}
                          </Badge>
                          {skipped.label ? (
                            <Badge variant="approved">Rota direta</Badge>
                          ) : null}
                        </div>

                        <p className="text-xs font-semibold text-[var(--foreground)]">
                          {fromDisplay.name} ({CHAIN_STAGE_LABELS[transfer.from_stage]}) →{' '}
                          {toDisplay.name} ({CHAIN_STAGE_LABELS[transfer.to_stage]})
                        </p>

                        {skipped.label ? (
                          <p className="text-xs font-medium text-[#064e3b]">
                            {skipped.label}
                          </p>
                        ) : null}

                        <p className="text-xs text-[var(--stone-muted)]">
                          {certDisplay.stoneVariety}
                          {certDisplay.weightLabel ? ` • ${certDisplay.weightLabel}` : ''}
                        </p>

                        {transfer.dispatch_note ? (
                          <p className="text-xs text-[var(--stone-muted)]">
                            <strong>Despacho:</strong> {transfer.dispatch_note}
                          </p>
                        ) : null}

                        {transfer.status === 'rejected' && transfer.rejection_reason ? (
                          <div
                            role="note"
                            className="mt-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-950"
                          >
                            <strong>Justificativa da recusa:</strong>{' '}
                            {transfer.rejection_reason}
                          </div>
                        ) : null}
                      </div>

                      <div className="shrink-0 space-y-0.5 text-left font-mono text-xs text-[var(--stone-muted)] sm:text-right">
                        <p>
                          Início:{' '}
                          <time dateTime={transfer.initiated_at}>
                            {formatSaoPauloDateTime(transfer.initiated_at)}
                          </time>
                        </p>
                        {transfer.resolved_at ? (
                          <p>
                            Resolvida:{' '}
                            <time dateTime={transfer.resolved_at}>
                              {formatSaoPauloDateTime(transfer.resolved_at)}
                            </time>
                          </p>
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

      <Modal
        open={Boolean(rejectModalTransfer)}
        onClose={() => {
          if (!busyActionKey) {
            setRejectModalTransfer(null);
            setRejectError(null);
          }
        }}
        title={
          modalCertDisplay
            ? `Recusar Recebimento — ${modalCertDisplay.formattedCode}`
            : 'Recusar Recebimento'
        }
        description={
          modalOriginDisplay
            ? `A recusa devolve a custódia imediatamente para ${modalOriginDisplay.name} e exige justificativa auditável.`
            : 'A recusa devolve a custódia ao remetente e exige justificativa auditável.'
        }
      >
        <form onSubmit={handleRejectSubmit} noValidate className="space-y-4">
          {modalRejectEntryKey && retryArmedKeys[modalRejectEntryKey] ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-amber-950"
            >
              <RefreshCw
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]"
                aria-hidden="true"
              />
              <p>
                Chave de idempotência preservada para reenvio seguro desta recusa.
              </p>
            </div>
          ) : null}

          <Field
            label="Justificativa obrigatória da recusa"
            htmlFor="transfer-reject-reason"
            required
            hint="Mínimo de 5 caracteres."
            error={rejectError ?? undefined}
          >
            <Textarea
              id="transfer-reject-reason"
              value={rejectReason}
              disabled={Boolean(busyActionKey)}
              hasError={Boolean(rejectError)}
              placeholder="Ex.: Número carimbado no bloco diverge do certificado informado."
              onChange={(event) => {
                setRejectReason(event.target.value);
                if (rejectError) {
                  setRejectError(null);
                }
              }}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(busyActionKey)}
              onClick={() => {
                setRejectModalTransfer(null);
                setRejectError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={Boolean(busyActionKey)}>
              {busyActionKey === modalRejectEntryKey
                ? 'Registrando recusa...'
                : 'Confirmar Recusa'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
