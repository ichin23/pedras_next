import Link from 'next/link';
import { ArrowLeft, ArrowLeftRight, KeyRound, ShieldAlert } from 'lucide-react';
import { ConsumerDeliveryConsole } from '@/components/portal/ConsumerDeliveryConsole';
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
import { canRoleMarkReadyForClaim } from '@/lib/validation/claim';
import { COMPANY_ROLE_LABELS } from '@/lib/validation/governance';

export const dynamic = 'force-dynamic';

export default async function EntregasConsumidorPage() {
  const ctx = await requireApprovedCompany();
  const roleAllowed = canRoleMarkReadyForClaim(ctx.company.role);

  if (!roleAllowed) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6">
        <nav aria-label="Navegação operacional" className="flex flex-wrap gap-3">
          <Link
            href="/painel"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--stone-elevated)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Painel da Empresa
          </Link>
        </nav>

        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="pending">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Papel não elegível para entrega final
              </Badge>
            </div>
            <CardTitle>Liberação ao consumidor indisponível para {COMPANY_ROLE_LABELS[ctx.company.role]}</CardTitle>
            <CardDescription>
              A emissão de PIN de entrega ao consumidor final é restrita a empresas aprovadas com
              papel Beneficiamento, Distribuidora ou Loja em posse de lotes filhos beneficiados.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/painel/transferir"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--stone-emerald-strong)]"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              Ir para Transferências de Custódia
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const supabase = await createServerSupabaseClient();
  const [certsResult, claimsResult] = await Promise.all([
    supabase
      .from('certificates')
      .select(
        'id, certificate_code, depth, parent_id, current_custodian_company_id, status, stone_variety, initial_weight_kg, area_m2, thickness_mm, piece_count, quarry_lot_ref, claim_ready_at, updated_at',
      )
      .gte('depth', 1)
      .order('updated_at', { ascending: false }),
    supabase
      .from('consumer_claims')
      .select('id, certificate_id, claimed_at, seller_stage')
      .eq('seller_company_id', ctx.company.id)
      .order('claimed_at', { ascending: false }),
  ]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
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
          <ArrowLeftRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          Transferências B2B
        </Link>
      </nav>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div className="space-y-1.5">
            <Badge variant="approved">
              <KeyRound className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              {COMPANY_ROLE_LABELS[ctx.company.role]} credenciada
            </Badge>
            <h1 className="text-2xl font-medium tracking-tight text-[var(--foreground)]">
              Entregas ao consumidor final e PIN de reivindicação
            </h1>
            <p className="text-sm text-[var(--stone-secondary)]">
              Gere um PIN único de 6 dígitos para o comprador travar o certificado em /verificar
              contra clonagem e baixe o Certificado de Origem em PDF.
            </p>
          </div>
        </CardContent>
      </Card>

      <ConsumerDeliveryConsole
        company={{
          id: ctx.company.id,
          tradeName: ctx.company.tradeName,
          role: ctx.company.role,
          municipality: ctx.company.municipality,
          stateUf: ctx.company.stateUf,
        }}
        certificates={certsResult.data ?? []}
        claims={claimsResult.data ?? []}
      />
    </main>
  );
}
