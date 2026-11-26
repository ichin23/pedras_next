import Link from 'next/link';
import { ArrowLeft, ArrowRight, Ban, Hammer } from 'lucide-react';
import { MineradoraMintConsole } from '@/components/portal/MineradoraMintConsole';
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

export default async function EmitirBlocoPage() {
  const ctx = await requireApprovedCompany();

  if (ctx.company.role !== 'mineradora') {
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
                Acesso Exclusivo de Mineradora
              </Badge>
            </div>
            <CardTitle className="text-2xl">Emissão na jazida não disponível para este papel</CardTitle>
            <CardDescription>
              A emissão de certificados de blocos brutos é exclusiva para empresas aprovadas com
              papel oficial <strong>Mineradora</strong>. Sua empresa está credenciada como{' '}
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
  const { data: certificates } = await supabase
    .from('certificates')
    .select('*')
    .or(`origin_company_id.eq.${ctx.company.id},issuer_company_id.eq.${ctx.company.id}`)
    .order('created_at', { ascending: false });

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
            Transferências para Beneficiamento
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </nav>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
            <div className="space-y-1.5">
              <Badge variant="approved">
                <Hammer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Mineradora credenciada
              </Badge>
              <h1 className="text-2xl font-medium tracking-tight text-[var(--foreground)]">
                Emissão de certificados de origem na jazida
              </h1>
              <p className="text-sm text-[var(--stone-secondary)]">
                Registre blocos brutos de Pedra de São Thomé com número Damm não sequencial e gere
                a ficha de carimbo 1 cm para marcação física.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <MineradoraMintConsole
        company={{
          id: ctx.company.id,
          tradeName: ctx.company.tradeName,
          municipality: ctx.company.municipality,
          stateUf: ctx.company.stateUf,
        }}
        certificates={certificates ?? []}
      />
    </main>
  );
}
