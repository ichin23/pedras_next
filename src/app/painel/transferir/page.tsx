import Link from 'next/link';
import { ArrowLeft, ArrowLeftRight, Hammer, KeyRound, Scissors } from 'lucide-react';
import {
  CustodyTransferConsole,
  type CounterpartySummary,
} from '@/components/portal/CustodyTransferConsole';
import { Badge, Card, CardContent } from '@/components/ui/primitives';
import { requireApprovedCompany } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';
import { getAllowedTargetRoles } from '@/lib/validation/transfer';

export const dynamic = 'force-dynamic';

export default async function TransferirCustodiaPage() {
  const ctx = await requireApprovedCompany();
  const allowedTargetRoles = getAllowedTargetRoles(ctx.company.role);
  const supabase = await createServerSupabaseClient();

  const [
    certificatesResult,
    transfersResult,
    outboundCounterpartiesResult,
    allCounterpartiesResult,
  ] = await Promise.all([
    supabase
      .from('certificates')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('transfers')
      .select('*')
      .or(`from_company_id.eq.${ctx.company.id},to_company_id.eq.${ctx.company.id}`)
      .order('initiated_at', { ascending: false }),
    allowedTargetRoles.length > 0
      ? supabase.rpc('list_approved_counterparties', {
          p_roles: allowedTargetRoles,
        })
      : Promise.resolve({ data: [], error: null }),
    supabase.rpc('list_approved_counterparties', {
      p_roles: null,
    }),
  ]);

  const companyNamesById: Record<string, CounterpartySummary> = {
    [ctx.company.id]: {
      id: ctx.company.id,
      trade_name: ctx.company.tradeName,
      legal_name: ctx.company.legalName,
      cnpj: ctx.company.cnpj,
      role: ctx.company.role,
      municipality: ctx.company.municipality,
      state_uf: ctx.company.stateUf,
    },
  };

  for (const row of allCounterpartiesResult.data ?? []) {
    companyNamesById[row.id] = {
      id: row.id,
      trade_name: row.trade_name,
      legal_name: row.legal_name,
      cnpj: row.cnpj,
      role: row.role,
      municipality: row.municipality,
      state_uf: row.state_uf,
    };
  }

  const outboundCounterparties: CounterpartySummary[] = (
    outboundCounterpartiesResult.data ?? []
  ).map((row) => ({
    id: row.id,
    trade_name: row.trade_name,
    legal_name: row.legal_name,
    cnpj: row.cnpj,
    role: row.role,
    municipality: row.municipality,
    state_uf: row.state_uf,
  }));

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <nav
        aria-label="Navegação operacional"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <Link
          href="/painel"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Painel da Empresa
        </Link>

        {ctx.company.role === 'mineradora' ? (
          <Link
            href="/painel/emitir"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-emerald)]/40 bg-emerald-50 px-4 py-2 text-sm font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-100"
          >
            <Hammer className="h-4 w-4" aria-hidden="true" />
            Emitir Bloco na Jazida
          </Link>
        ) : null}

        {ctx.company.role === 'beneficiamento' ? (
          <Link
            href="/painel/desdobrar"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-emerald)]/40 bg-emerald-50 px-4 py-2 text-sm font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-100"
          >
            <Scissors className="h-4 w-4" aria-hidden="true" />
            Desdobrar Blocos
          </Link>
        ) : null}

        {ctx.company.role === 'beneficiamento' ||
        ctx.company.role === 'distribuidora' ||
        ctx.company.role === 'loja' ? (
          <Link
            href="/painel/entregas"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-emerald)]/40 bg-emerald-50 px-4 py-2 text-sm font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-100"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            Entregas ao Consumidor (PIN)
          </Link>
        ) : null}
      </nav>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div className="space-y-1.5">
            <Badge variant="approved">
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              {COMPANY_ROLE_LABELS[ctx.company.role]} Credenciada
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">
              Transferências e Confirmação de Custódia
            </h1>
            <p className="text-sm text-[var(--stone-muted)]">
              Transferência de custódia em duas etapas ao longo da cadeia com roteamento direto
              para etapas posteriores aplicáveis, validação no PostgreSQL e histórico imutável.
            </p>
          </div>
        </CardContent>
      </Card>

      <CustodyTransferConsole
        company={{
          id: ctx.company.id,
          tradeName: ctx.company.tradeName,
          role: ctx.company.role,
          municipality: ctx.company.municipality,
          stateUf: ctx.company.stateUf,
        }}
        certificates={certificatesResult.data ?? []}
        transfers={transfersResult.data ?? []}
        outboundCounterparties={outboundCounterparties}
        companyNamesById={companyNamesById}
      />
    </main>
  );
}
