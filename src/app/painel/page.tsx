import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  Hammer,
  History,
  KeyRound,
  LogOut,
  Scissors,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { signOutAction } from '@/app/(auth)/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';
import { requireAuthenticatedContext } from '@/lib/auth/session';
import { formatCertificateCode } from '@/lib/damm/damm';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { formatCnpj } from '@/lib/validation/cnpj';
import {
  CHAIN_EVENT_LABELS,
  COMPANY_ROLE_LABELS,
  COMPANY_STATUS_LABELS,
} from '@/lib/validation/governance';
import { CERTIFICATE_EVENT_LABELS } from '@/lib/validation/mint';
import type { ChainEventScope, CompanyRole, Json } from '@/types/database.types';

export const dynamic = 'force-dynamic';

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatSaoPauloDateTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return DATE_TIME_FORMATTER.format(date);
}

function summarizeEventMetadata(metadata: Json): string {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return 'Registro institucional';
  }
  const record = metadata as Record<string, Json | undefined>;
  const parts: string[] = [];

  if (
    typeof record.certificate_code === 'string' &&
    record.certificate_code.trim().length > 0
  ) {
    parts.push(`Certificado ${formatCertificateCode(record.certificate_code)}`);
  }

  if (
    typeof record.parent_certificate_code === 'string' &&
    record.parent_certificate_code.trim().length > 0
  ) {
    parts.push(`Bloco pai ${formatCertificateCode(record.parent_certificate_code)}`);
  }

  if (typeof record.child_count === 'number' && Number.isFinite(record.child_count)) {
    parts.push(`${record.child_count} lote(s) filho(s)`);
  }

  if (typeof record.stone_variety === 'string' && record.stone_variety.trim().length > 0) {
    parts.push(record.stone_variety);
  }

  if (typeof record.quarry_lot_ref === 'string' && record.quarry_lot_ref.trim().length > 0) {
    parts.push(`Lote ${record.quarry_lot_ref}`);
  }

  if (typeof record.initial_weight_kg === 'number' && Number.isFinite(record.initial_weight_kg)) {
    parts.push(`${record.initial_weight_kg} kg`);
  }

  if (
    typeof record.batch_allocated_kg === 'number' &&
    Number.isFinite(record.batch_allocated_kg)
  ) {
    parts.push(`Alocado: ${record.batch_allocated_kg} kg`);
  }

  if (
    typeof record.declared_waste_kg === 'number' &&
    Number.isFinite(record.declared_waste_kg)
  ) {
    parts.push(`Perda: ${record.declared_waste_kg} kg`);
  }

  if (typeof record.closed_weight_kg === 'number' && Number.isFinite(record.closed_weight_kg)) {
    parts.push(`Saldo encerrado: ${record.closed_weight_kg} kg`);
  }

  if (
    typeof record.remaining_weight_kg === 'number' &&
    Number.isFinite(record.remaining_weight_kg)
  ) {
    parts.push(`Saldo restante: ${record.remaining_weight_kg} kg`);
  }

  if (typeof record.assigned_role === 'string' && record.assigned_role in COMPANY_ROLE_LABELS) {
    parts.push(`Papel oficial: ${COMPANY_ROLE_LABELS[record.assigned_role as CompanyRole]}`);
  } else if (typeof record.desired_role === 'string' && record.desired_role in COMPANY_ROLE_LABELS) {
    parts.push(`Papel: ${COMPANY_ROLE_LABELS[record.desired_role as CompanyRole]}`);
  } else if (typeof record.role === 'string' && record.role in COMPANY_ROLE_LABELS) {
    parts.push(`Papel: ${COMPANY_ROLE_LABELS[record.role as CompanyRole]}`);
  }

  if (typeof record.dispatch_note === 'string' && record.dispatch_note.trim().length > 0) {
    parts.push(`Despacho: ${record.dispatch_note}`);
  }

  if (typeof record.reason === 'string' && record.reason.trim().length > 0) {
    parts.push(`Justificativa: ${record.reason}`);
  }

  return parts.length > 0 ? parts.join(' • ') : 'Registro institucional';
}

function getRoleCapabilities(role: CompanyRole): Array<{ title: string; detail: string }> {
  switch (role) {
    case 'mineradora':
      return [
        {
          title: 'Emissão de blocos na jazida',
          detail:
            'Registro de blocos brutos com identificador Damm exclusivo para carimbo na borda de 1 cm.',
        },
        {
          title: 'Transferência obrigatória ao Beneficiamento',
          detail:
            'Envio em duas etapas exclusivamente para empresas aprovadas com papel de Beneficiamento.',
        },
      ];
    case 'beneficiamento':
      return [
        {
          title: 'Recebimento e encaminhamento de lotes',
          detail:
            'Confirmação física de entrada de blocos da Mineradora e transferência de lotes filhos para Importadora, Distribuidora ou Loja.',
        },
        {
          title: 'Desdobramento com balanço de massa',
          detail:
            'Geração de certificados filhos rastreáveis à jazida sob conservação de peso, densidade do quartzito e encerramento auditado de sobras.',
        },
      ];
    case 'importadora':
      return [
        {
          title: 'Recebimento custodial de lotes beneficiados',
          detail:
            'Confirmação de entrada de lotes serrados ou calibrados na rota de comércio exterior.',
        },
        {
          title: 'Encaminhamento progressivo',
          detail:
            'Transferência direta para Distribuidora ou Loja com etapas intermediárias opcionais.',
        },
      ];
    case 'distribuidora':
      return [
        {
          title: 'Custódia regional de lotes certificados',
          detail:
            'Recebimento de lotes vindos de Beneficiamento ou Importadora com histórico íntegro.',
        },
        {
          title: 'Distribuição para pontos de venda',
          detail:
            'Transferência em duas etapas para Lojas ou preparação para entrega ao consumidor final.',
        },
      ];
    case 'loja':
      return [
        {
          title: 'Recebimento para comercialização',
          detail:
            'Recebimento direto de Beneficiamento, Importadora ou Distribuidora sem etapas rígidas.',
        },
        {
          title: 'Entrega final e PIN de reivindicação',
          detail:
            'Liberação do lote com PIN único para o Consumidor final registrar a reivindicação contra clonagem.',
        },
      ];
  }
}

export default async function PainelPage() {
  const ctx = await requireAuthenticatedContext();

  const headerBar = (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--stone-border)] bg-[var(--stone-surface)] px-5 py-4 shadow-[0_1px_2px_rgba(31,27,22,0.04)]">
      <div>
        <p className="text-xs font-medium text-[var(--stone-muted)]">
          Sessão autenticada
        </p>
        <p className="text-sm font-medium text-[var(--foreground)]">
          {ctx.user.email ?? 'Operador autenticado'}
        </p>
      </div>
      <form action={signOutAction}>
        <Button type="submit" variant="outline" size="sm">
          <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          Sair
        </Button>
      </form>
    </div>
  );

  if (ctx.isPlatformAdmin && !ctx.company) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
        {headerBar}
        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="approved">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Autoridade Certificadora Central
              </Badge>
            </div>
            <CardTitle className="text-2xl">Console Administrativo Disponível</CardTitle>
            <CardDescription>
              Esta conta está habilitada como Autoridade Certificadora Central e não opera como
              empresa da cadeia.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/admin/empresas"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
            >
              Abrir Console de Empresas (/admin/empresas)
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!ctx.company) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
        {headerBar}
        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="pending">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Cadastro Incompleto
              </Badge>
            </div>
            <CardTitle className="text-2xl">Nenhuma empresa vinculada à conta</CardTitle>
            <CardDescription>
              Sua conta de usuário está autenticada, mas ainda não enviou os dados da empresa para
              análise da Autoridade Certificadora.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/cadastro-empresa"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
            >
              Concluir cadastro da empresa
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const company = ctx.company;
  const supabase = await createServerSupabaseClient();

  interface PainelEventItem {
    id: number;
    event_scope: ChainEventScope;
    event_type: string;
    metadata: Json;
    created_at: string;
  }

  let recentEvents: PainelEventItem[] = [];
  let mintedBlocksCount = 0;
  let activeCustodyCount = 0;
  let pendingOutboundCount = 0;
  let pendingInboundCount = 0;
  let readyForClaimCount = 0;

  if (company.status === 'approved') {
    const [
      companyEventsResult,
      mintedCountResult,
      custodyCountResult,
      pendingOutboundResult,
      pendingInboundResult,
      readyClaimResult,
      certificateEventsResult,
    ] = await Promise.all([
      supabase
        .from('chain_events')
        .select('id, event_scope, event_type, metadata, created_at')
        .eq('event_scope', 'company')
        .eq('target_company_id', company.id)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('certificates')
        .select('*', { count: 'exact', head: true })
        .eq('issuer_company_id', company.id)
        .eq('depth', 0),
      supabase
        .from('certificates')
        .select('*', { count: 'exact', head: true })
        .eq('current_custodian_company_id', company.id)
        .in('status', ['active', 'partially_split']),
      supabase
        .from('transfers')
        .select('*', { count: 'exact', head: true })
        .eq('from_company_id', company.id)
        .eq('status', 'pending'),
      supabase
        .from('transfers')
        .select('*', { count: 'exact', head: true })
        .eq('to_company_id', company.id)
        .eq('status', 'pending'),
      supabase
        .from('certificates')
        .select('*', { count: 'exact', head: true })
        .eq('current_custodian_company_id', company.id)
        .eq('status', 'ready_for_claim'),
      supabase
        .from('chain_events')
        .select('id, event_scope, event_type, metadata, created_at')
        .eq('event_scope', 'certificate')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    mintedBlocksCount = mintedCountResult.count ?? 0;
    activeCustodyCount = custodyCountResult.count ?? 0;
    pendingOutboundCount = pendingOutboundResult.count ?? 0;
    pendingInboundCount = pendingInboundResult.count ?? 0;
    readyForClaimCount = readyClaimResult.count ?? 0;

    recentEvents = [
      ...(companyEventsResult.data ?? []),
      ...(certificateEventsResult.data ?? []),
    ]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, 15);
  } else {
    const { data: companyEvents } = await supabase
      .from('chain_events')
      .select('id, event_scope, event_type, metadata, created_at')
      .eq('event_scope', 'company')
      .eq('target_company_id', company.id)
      .order('created_at', { ascending: false })
      .limit(10);

    recentEvents = companyEvents ?? [];
  }

  const capabilities = getRoleCapabilities(company.role);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      {headerBar}

      {company.status === 'pending' ? (
        <section
          aria-label="Status do credenciamento"
          className="rounded-[16px] border border-amber-700/25 bg-amber-50/75 p-6 text-amber-950 shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Clock className="mt-1 h-5 w-5 shrink-0 text-[var(--status-amber)]" strokeWidth={1.5} aria-hidden="true" />
              <div>
                <h1 className="text-2xl font-medium tracking-tight">Aguardando aprovação</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-amber-950/90">
                  Sua solicitação foi registrada na base oficial. Todas as operações da cadeia e
                  chamadas de emissão, desdobramento ou transferência permanecem bloqueadas até a
                  aprovação pela Autoridade Certificadora Central.
                </p>
              </div>
            </div>
            <Badge variant="pending">{COMPANY_STATUS_LABELS.pending}</Badge>
          </div>
        </section>
      ) : null}

      {company.status === 'rejected' ? (
        <section
          aria-label="Status do credenciamento"
          className="rounded-[16px] border border-red-700/25 bg-red-50/75 p-6 text-red-950 shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <XCircle className="mt-1 h-5 w-5 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
              <div>
                <h1 className="text-2xl font-medium tracking-tight">Cadastro recusado</h1>
                <p className="mt-1.5 text-sm leading-relaxed">
                  A solicitação desta empresa foi recusada pela Autoridade Certificadora Central.
                </p>
                <div className="mt-4 rounded-[10px] border border-red-700/20 bg-[var(--stone-surface)] p-4">
                  <p className="text-xs font-medium text-red-800">
                    Justificativa registrada
                  </p>
                  <p className="mt-1 text-sm font-medium text-red-950">
                    {company.rejectionReason ?? 'Motivo não registrado.'}
                  </p>
                </div>
              </div>
            </div>
            <Badge variant="rejected">{COMPANY_STATUS_LABELS.rejected}</Badge>
          </div>
        </section>
      ) : null}

      {company.status === 'suspended' ? (
        <section
          aria-label="Status do credenciamento"
          className="rounded-[16px] border border-red-700/30 bg-red-50/85 p-6 text-red-950 shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Ban className="mt-1 h-5 w-5 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
              <div>
                <h1 className="text-2xl font-medium tracking-tight">Empresa suspensa</h1>
                <p className="mt-1.5 text-sm leading-relaxed">
                  Esta empresa está suspensa administrativamente. Novas emissões de blocos,
                  desdobramentos e transferências de saída permanecem bloqueados até reativação pela
                  Autoridade Certificadora.
                </p>
                <div className="mt-4 rounded-[10px] border border-red-700/20 bg-[var(--stone-surface)] p-4">
                  <p className="text-xs font-medium text-red-800">
                    Motivo da suspensão
                  </p>
                  <p className="mt-1 text-sm font-medium text-red-950">
                    {company.suspensionReason ?? 'Motivo não registrado.'}
                  </p>
                </div>
              </div>
            </div>
            <Badge variant="suspended">{COMPANY_STATUS_LABELS.suspended}</Badge>
          </div>
        </section>
      ) : null}

      {company.status === 'approved' ? (
        <section
          aria-label="Status do credenciamento"
          className="rounded-[16px] border border-[#14533c]/25 bg-[var(--stone-emerald-tint)] p-6 text-[var(--stone-emerald-strong)] shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-1 h-5 w-5 shrink-0 text-[var(--stone-emerald)]"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <div>
                <h1 className="text-2xl font-medium tracking-tight">Empresa aprovada</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--stone-emerald-strong)]/90">
                  Credenciamento ativo na cadeia das Pedras de São Thomé com papel oficial imutável{' '}
                  <strong className="font-medium">{COMPANY_ROLE_LABELS[company.role]}</strong>.
                </p>
              </div>
            </div>
            <Badge variant="approved">
              {COMPANY_STATUS_LABELS.approved} · {COMPANY_ROLE_LABELS[company.role]}
            </Badge>
          </div>
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Dossiê da empresa</CardTitle>
          <CardDescription>
            Dados cadastrais homologados pela Autoridade Certificadora.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                Nome fantasia
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                {company.tradeName}
              </dd>
            </div>

            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                Razão social
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                {company.legalName}
              </dd>
            </div>

            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                CNPJ
              </dt>
              <dd className="mt-1 font-mono text-sm font-medium tabular-nums text-[var(--foreground)]">
                {formatCnpj(company.cnpj)}
              </dd>
            </div>

            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                Localização
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                {company.municipality} / {company.stateUf}
              </dd>
            </div>

            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                {company.status === 'approved' || company.status === 'suspended'
                  ? 'Papel oficial (imutável)'
                  : 'Papel solicitado'}
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--stone-emerald-strong)]">
                {COMPANY_ROLE_LABELS[
                  company.status === 'approved' || company.status === 'suspended'
                    ? company.role
                    : company.desiredRole
                ]}
              </dd>
            </div>

            <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
              <dt className="text-xs font-medium text-[var(--stone-muted)]">
                Registro ANM / Jazida
              </dt>
              <dd className="mt-1 text-sm font-medium text-[var(--foreground)]">
                {company.quarryRegistry ?? 'Não informado'}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {company.status === 'approved' ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Resumo operacional e custódia</CardTitle>
              <CardDescription>
                Indicadores em tempo real para{' '}
                <strong className="font-medium text-[var(--foreground)]">
                  {COMPANY_ROLE_LABELS[company.role]}
                </strong>
                .
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4">
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Blocos emitidos
                  </p>
                  <p className="mt-2 font-mono text-[28px] leading-none font-medium tabular-nums text-[var(--foreground)]">
                    {mintedBlocksCount}
                  </p>
                </div>

                <div className="rounded-[12px] border border-[#14533c]/20 bg-[var(--stone-emerald-tint)] p-4">
                  <p className="text-xs font-medium text-[var(--stone-emerald-strong)]">
                    Em custódia
                  </p>
                  <p className="mt-2 font-mono text-[28px] leading-none font-medium tabular-nums text-[var(--stone-emerald-strong)]">
                    {activeCustodyCount}
                  </p>
                </div>

                <div className="rounded-[12px] border border-amber-700/20 bg-amber-50/75 p-4">
                  <p className="text-xs font-medium text-amber-900">
                    Envios pendentes
                  </p>
                  <p className="mt-2 font-mono text-[28px] leading-none font-medium tabular-nums text-[var(--status-amber)]">
                    {pendingOutboundCount}
                  </p>
                </div>

                <div className="rounded-[12px] border border-amber-700/20 bg-amber-50/75 p-4">
                  <p className="text-xs font-medium text-amber-900">
                    Recebimentos pendentes
                  </p>
                  <p className="mt-2 font-mono text-[28px] leading-none font-medium tabular-nums text-[var(--status-amber)]">
                    {pendingInboundCount}
                  </p>
                </div>
              </div>

              {company.role === 'mineradora' ? (
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/painel/emitir"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[var(--stone-emerald-strong)]"
                  >
                    <Hammer className="h-5 w-5" aria-hidden="true" />
                    Emitir Bloco na Jazida
                  </Link>
                  <Link
                    href="/painel/transferir"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-[var(--stone-emerald)] bg-[var(--stone-surface)] px-5 py-3 text-base font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-50"
                  >
                    <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
                    Transferir para Beneficiamento
                  </Link>
                </div>
              ) : null}

              {company.role === 'beneficiamento' ? (
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/painel/desdobrar"
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[var(--stone-emerald-strong)]"
                  >
                    <Scissors className="h-5 w-5" aria-hidden="true" />
                    Desdobrar Blocos e Balanço de Massa
                  </Link>
                  <Link
                    href="/painel/transferir"
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-xl border-2 border-[var(--stone-emerald)] bg-[var(--stone-surface)] px-5 py-3 text-base font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-50"
                  >
                    <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
                    <span>Transferências e Recebimentos</span>
                    {pendingInboundCount > 0 ? (
                      <span className="rounded-full bg-[var(--stone-emerald)] px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                        {pendingInboundCount}
                      </span>
                    ) : null}
                  </Link>
                  <Link
                    href="/painel/entregas"
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-xl border-2 border-[var(--stone-emerald)] bg-[var(--stone-surface)] px-5 py-3 text-base font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-50"
                  >
                    <KeyRound className="h-5 w-5" aria-hidden="true" />
                    <span>Entregas ao Consumidor (PIN)</span>
                    {readyForClaimCount > 0 ? (
                      <span className="rounded-full bg-[var(--stone-emerald)] px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                        {readyForClaimCount}
                      </span>
                    ) : null}
                  </Link>
                </div>
              ) : null}

              {company.role === 'importadora' ||
              company.role === 'distribuidora' ||
              company.role === 'loja' ? (
                <div className="flex flex-wrap gap-3">
                  <Link
                    href="/painel/transferir"
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[var(--stone-emerald-strong)]"
                  >
                    <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
                    <span>
                      {company.role === 'loja'
                        ? 'Recebimentos e Estoque'
                        : 'Transferências e Recebimentos'}
                    </span>
                    {pendingInboundCount > 0 ? (
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 font-mono text-xs font-extrabold">
                        {pendingInboundCount}
                      </span>
                    ) : null}
                  </Link>
                  {company.role === 'distribuidora' || company.role === 'loja' ? (
                    <Link
                      href="/painel/entregas"
                      className="inline-flex min-h-12 items-center gap-2.5 rounded-xl border-2 border-[var(--stone-emerald)] bg-[var(--stone-surface)] px-5 py-3 text-base font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-50"
                    >
                      <KeyRound className="h-5 w-5" aria-hidden="true" />
                      <span>Entregas ao Consumidor (PIN)</span>
                      {readyForClaimCount > 0 ? (
                        <span className="rounded-full bg-[var(--stone-emerald)] px-2.5 py-0.5 font-mono text-xs font-extrabold text-white">
                          {readyForClaimCount}
                        </span>
                      ) : null}
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Escopo Operacional Credenciado</CardTitle>
              <CardDescription>
                Módulos habilitados e roteiro evolutivo para o papel oficial{' '}
                <strong>{COMPANY_ROLE_LABELS[company.role]}</strong>.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              {capabilities.map((capability) => (
                <div
                  key={capability.title}
                  className="rounded-xl border border-emerald-700/25 bg-emerald-50/60 p-4"
                >
                  <p className="text-sm font-bold text-[#064e3b]">{capability.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--stone-muted)]">
                    {capability.detail}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] p-4 text-sm text-[var(--stone-muted)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-amber)]" aria-hidden="true" />
          <p>
            Controles operacionais de emissão, desdobramento e custódia ficam visíveis e ativos
            somente quando o status da empresa no PostgreSQL está como <strong>Aprovada</strong>.
          </p>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
            <CardTitle>Histórico auditável de eventos</CardTitle>
          </div>
          <CardDescription>
            Registro imutável de governança e movimentação de certificados (horário
            America/Sao_Paulo).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {recentEvents.length > 0 ? (
            <ul className="space-y-3">
              {recentEvents.map((event) => {
                const eventLabel =
                  CERTIFICATE_EVENT_LABELS[event.event_type] ??
                  CHAIN_EVENT_LABELS[event.event_type] ??
                  event.event_type;

                return (
                  <li
                    key={event.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/45 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[var(--foreground)]">
                          {eventLabel}
                        </p>
                        <Badge
                          variant={
                            event.event_scope === 'certificate' ? 'approved' : 'neutral'
                          }
                        >
                          {event.event_scope === 'certificate'
                            ? 'Cadeia'
                            : 'Governança'}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--stone-muted)]">
                        {summarizeEventMetadata(event.metadata)}
                      </p>
                    </div>
                    <time
                      dateTime={event.created_at}
                      className="shrink-0 font-mono text-xs font-semibold text-[var(--stone-muted)]"
                    >
                      {formatSaoPauloDateTime(event.created_at)}
                    </time>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-[var(--stone-muted)]">
              Nenhum evento de governança ou cadeia registrado ainda para esta empresa.
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
