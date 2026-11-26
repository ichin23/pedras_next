import Link from 'next/link';
import { ArrowLeft, ArrowRight, Ban, Scissors } from 'lucide-react';
import {
  BeneficiamentoSplitConsole,
  type SplitCounterpartySummary,
} from '@/components/portal/BeneficiamentoSplitConsole';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';
import { requireApprovedCompany } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';

export const dynamic = 'force-dynamic';

export default async function DesdobrarBlocosPage() {
  const ctx = await requireApprovedCompany();

  if (ctx.company.role !== 'beneficiamento') {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
        <nav aria-label="Navegação do painel" className="flex flex-wrap items-center gap-3">
          <Link
            href="/painel"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--stone-elevated)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Voltar ao Painel
          </Link>
        </nav>

        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="rejected">
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                Acesso Exclusivo de Beneficiamento
              </Badge>
            </div>
            <CardTitle className="text-2xl">
              Desdobramento não disponível para este papel
            </CardTitle>
            <CardDescription>
              O desdobramento de blocos com balanço de massa e emissão de lotes filhos é
              exclusivo para empresas aprovadas com papel oficial{' '}
              <strong>Beneficiamento</strong>. Sua empresa está credenciada como{' '}
              <strong>{COMPANY_ROLE_LABELS[ctx.company.role]}</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link
              href="/painel"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Voltar para o Painel
            </Link>
            <Link
              href="/painel/transferir"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] px-5 py-3 text-sm font-bold text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
            >
              Ir para Transferências e Custódia
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [certificatesResult, splitsResult, counterpartiesResult] = await Promise.all([
    supabase
      .from('certificates')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('certificate_splits')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase.rpc('list_approved_counterparties', {
      p_roles: null,
    }),
  ]);

  const companyNamesById: Record<string, SplitCounterpartySummary> = {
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

  for (const row of counterpartiesResult.data ?? []) {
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

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="print-hidden space-y-4">
        <nav
          aria-label="Navegação operacional"
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <Link
            href="/painel"
            className="inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
          >
            <ArrowLeft className="h-4 w-4 text-[var(--stone-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            Painel da Empresa
          </Link>

          <Link
            href="/painel/transferir"
            className="inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-[#14533c]/25 bg-[var(--stone-emerald-tint)] px-4 py-2 text-sm font-medium text-[var(--stone-emerald-strong)] transition-colors hover:bg-[#dfece5]"
          >
            Transferências e Recebimentos
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </nav>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div className="space-y-1.5">
              <Badge variant="approved">
                <Scissors className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Beneficiamento credenciado
              </Badge>
              <h1 className="text-2xl font-medium tracking-tight text-[var(--foreground)]">
                Desdobramento de blocos e balanço de massa
              </h1>
              <p className="text-sm text-[var(--stone-secondary)]">
                Divida blocos recebidos da Mineradora (ou sub-lotes até profundidade 10) em
                certificados filhos rastreáveis sob conservação de peso e rendimento físico.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <BeneficiamentoSplitConsole
        company={{
          id: ctx.company.id,
          tradeName: ctx.company.tradeName,
          role: ctx.company.role,
          municipality: ctx.company.municipality,
          stateUf: ctx.company.stateUf,
        }}
        certificates={certificatesResult.data ?? []}
        splits={splitsResult.data ?? []}
        companyNamesById={companyNamesById}
      />
    </main>
  );
}
