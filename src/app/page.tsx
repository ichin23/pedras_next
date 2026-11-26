import Link from 'next/link';
import {
  ArrowRight,
  Building2,
  Camera,
  LayoutDashboard,
  LogIn,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/primitives';

export const dynamic = 'force-dynamic';

const CHAIN_STEPS = [
  {
    step: '1. Mineradora',
    detail: 'Emissão do código numérico Damm de origem para blocos brutos na jazida.',
  },
  {
    step: '2. Beneficiamento',
    detail: 'Recebimento obrigatório em duas etapas e desdobramento com balanço de massa.',
  },
  {
    step: '3. Importadora / Distribuidora / Loja',
    detail: 'Transferências custodiais progressivas com etapas diretas transparentes.',
  },
  {
    step: '4. Consumidor final',
    detail: 'Verificação pública sem login e reivindicação final contra clonagem.',
  },
] as const;

const PORTAL_ACTIONS = [
  {
    href: '/verificar',
    title: 'Verificar Certificado (Consumidor final)',
    description:
      'Consulte a origem da Pedra de São Thomé por digitação numérica ou foto da borda de 1 cm sem login.',
    cta: 'Verificar pedra agora',
    icon: Search,
    accent: 'emerald',
  },
  {
    href: '/cadastro-empresa',
    title: 'Solicitar Credenciamento',
    description:
      'Cadastre sua mineradora, serraria, importadora, distribuidora ou loja em formulário único.',
    cta: 'Iniciar cadastro',
    icon: Building2,
    accent: 'neutral',
  },
  {
    href: '/entrar',
    title: 'Acessar Portal',
    description:
      'Entre com e-mail e senha institucionais para acompanhar o parecer ou operar na cadeia.',
    cta: 'Entrar no portal',
    icon: LogIn,
    accent: 'neutral',
  },
  {
    href: '/painel',
    title: 'Painel da Empresa',
    description:
      'Consulte em tempo real se o cadastro está pendente, aprovado, recusado ou suspenso.',
    cta: 'Abrir painel',
    icon: LayoutDashboard,
    accent: 'neutral',
  },
  {
    href: '/admin/empresas',
    title: 'Console da Autoridade Certificadora',
    description:
      'Analise solicitações pendentes, atribua papéis imutáveis e audite eventos em PostgreSQL.',
    cta: 'Acessar console admin',
    icon: UserCheck,
    accent: 'neutral',
  },
] as const;

export default function HomePage() {
  const spikeEnabled =
    process.env.ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production';

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardContent className="space-y-4">
          <Badge variant="approved">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Governança &amp; Rastreabilidade • Pedras de São Thomé
          </Badge>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)] sm:text-3xl">
            Rastreamento Pedras de São Thomé
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-[var(--stone-muted)]">
            Plataforma oficial de certificação de origem e custódia da extração na mineradora até
            a entrega ao consumidor final, com governança controlada por Autoridade Certificadora e
            códigos numéricos Damm carimbados na borda de 1 cm.
          </p>
        </CardContent>
      </Card>

      <section aria-label="Acessos do portal" className="grid gap-4 sm:grid-cols-2">
        {PORTAL_ACTIONS.map((action) => {
          const Icon = action.icon;
          const isPrimary = action.accent === 'emerald';

          return (
            <Card key={action.href} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle>{action.title}</CardTitle>
                    <CardDescription>{action.description}</CardDescription>
                  </div>
                  <span
                    className={
                      isPrimary
                        ? 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--stone-emerald)] text-white'
                        : 'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--stone-elevated)] text-[var(--stone-emerald-strong)]'
                    }
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
              </CardHeader>
              <CardContent className="pt-4">
                <Link
                  href={action.href}
                  className={
                    isPrimary
                      ? 'inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-xl bg-[var(--stone-emerald)] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]'
                      : 'inline-flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] px-4 py-3 text-sm font-bold text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]'
                  }
                >
                  <span>{action.cta}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {spikeEnabled ? (
        <section
          aria-label="Bancada de validação OCR"
          className="rounded-2xl border-2 border-stone-900 bg-stone-900 p-6 text-white shadow-sm"
        >
          <div className="flex items-start gap-3">
            <Camera className="mt-1 h-6 w-6 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="flex-1">
              <h2 className="text-lg font-bold">Spike Empírico de OCR em Borda de 1 cm</h2>
              <p className="mt-1 text-sm leading-relaxed text-stone-200">
                Capture ou envie fotos reais de bordas carimbadas, recorte a faixa 1:6 abaixo de
                300 KB e compare os motores de leitura com confirmação manual em 1 toque.
              </p>
              <Link
                href="/spike/ocr"
                className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-base font-bold text-stone-950 transition hover:bg-amber-300"
              >
                Abrir Bancada Spike OCR (1 cm)
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Fluxo da Cadeia Produtiva</CardTitle>
          <CardDescription>
            Somente empresas aprovadas pela Autoridade Certificadora podem operar nas etapas abaixo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-3 sm:grid-cols-2">
            {CHAIN_STEPS.map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/65 p-4"
              >
                <p className="text-sm font-bold text-[var(--foreground)]">{item.step}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--stone-muted)]">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </main>
  );
}
