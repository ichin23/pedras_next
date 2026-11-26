import Link from 'next/link';
import { ArrowRight, Camera, CheckCircle2, Search } from 'lucide-react';
import { StoneEdgeStamp } from '@/components/ui/StoneEdgeStamp';
import { appendDammCheckDigit } from '@/lib/damm/damm';

export const dynamic = 'force-dynamic';

const SAMPLE_CERT_CODE = appendDammCheckDigit('739104825');

const CHAIN_STEPS = [
  {
    index: '01',
    title: 'Mineradora',
    detail: 'Emissão do número Damm na jazida para blocos brutos e carimbo físico de 1 cm.',
  },
  {
    index: '02',
    title: 'Beneficiamento',
    detail: 'Recebimento obrigatório em duas etapas e desdobramento sob balanço de massa.',
  },
  {
    index: '03',
    title: 'Distribuição e loja',
    detail: 'Custódia progressiva com etapas intermediárias opcionais visíveis ao comprador.',
  },
  {
    index: '04',
    title: 'Consumidor final',
    detail: 'Consulta pública sem cadastro, PIN de entrega e trava definitiva contra clonagem.',
  },
] as const;

const PORTAL_DIRECTORY = [
  {
    href: '/painel',
    title: 'Painel da empresa',
    description: 'Emita blocos, acompanhe desdobramentos, transferências e entregas ao consumidor.',
    cta: 'Abrir painel',
  },
  {
    href: '/entrar',
    title: 'Entrar no portal',
    description: 'Acesso institucional com e-mail e senha para empresas credenciadas.',
    cta: 'Fazer login',
  },
  {
    href: '/admin/empresas',
    title: 'Autoridade certificadora',
    description: 'Homologação de empresas, papéis imutáveis na cadeia e alertas retroativos.',
    cta: 'Abrir console admin',
  },
] as const;

export default function HomePage() {
  const spikeEnabled =
    process.env.ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production';

  return (
    <main className="min-h-[calc(100vh-4rem)]">
      {/* Editorial Hero */}
      <section className="relative overflow-hidden border-b border-[var(--stone-border)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-full lg:block lg:w-[62%]"
          style={{
            maskImage:
              'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 26%, #000 58%, #000 100%), linear-gradient(to bottom, #000 65%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 26%, #000 58%, #000 100%), linear-gradient(to bottom, #000 65%, transparent 100%)',
            maskComposite: 'intersect',
            WebkitMaskComposite: 'source-in',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/quartzite-hero.webp"
            alt=""
            width={1600}
            height={900}
            fetchPriority="high"
            className="h-full w-full object-cover object-right opacity-90"
          />
        </div>

        <div className="relative mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 pt-12 pb-16 sm:px-6 lg:pt-20 lg:pb-20">
          <div className="max-w-xl space-y-6 animate-fade-rise">
            <p className="text-sm font-medium text-[var(--stone-secondary)]">
              São Thomé das Letras, MG · Certificação de origem e custódia
            </p>

            <h1 className="font-[family-name:var(--font-display)] text-[44px] leading-[1.04] font-normal tracking-[-0.02em] text-[var(--foreground)] sm:text-[64px]">
              Origem comprovada na borda de cada pedra
            </h1>

            <p className="max-w-[34rem] text-lg leading-[1.55] text-[var(--stone-secondary)]">
              Consulte gratuitamente o código numérico carimbado na borda de 1 cm do quartzito,
              acompanhe a linhagem desde a mineradora e trave o certificado na entrega final.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/verificar"
                className="inline-flex min-h-12 items-center gap-2 rounded-[10px] bg-[var(--stone-emerald)] px-5 py-3 text-base font-medium text-white shadow-[0_1px_2px_rgba(31,27,22,0.08)] transition-[background-color,transform] duration-150 hover:bg-[var(--stone-emerald-strong)] active:scale-[0.98]"
              >
                <Search className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                Verificar certificado
              </Link>
              <Link
                href="/cadastro-empresa"
                className="inline-flex min-h-12 items-center gap-2 rounded-[10px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)]/90 px-5 py-3 text-base font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
              >
                Credenciar empresa
                <ArrowRight className="h-4 w-4 text-[var(--stone-secondary)]" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Product Moment: Live Specimen of 1 cm Stone Stamp & Origin Dossier */}
          <div className="animate-fade-rise lg:max-w-3xl">
            <div className="rounded-[16px] border border-[var(--stone-border)] bg-[var(--stone-surface)]/95 p-5 shadow-[0_8px_24px_rgba(31,27,22,0.06)] backdrop-blur-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[var(--stone-border)]">
                <div>
                  <p className="text-xs font-medium text-[var(--stone-muted)]">
                    Exemplo de consulta pública em /verificar
                  </p>
                  <p className="text-base font-medium text-[var(--foreground)]">
                    Pedra São Thomé Branca · 450 kg · 9,2 m²
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#14533c]/20 bg-[var(--stone-emerald-tint)] px-2.5 py-1 text-xs font-medium text-[var(--stone-emerald-strong)]">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Custódia verificada · Loja
                </span>
              </div>

              <div className="mt-4 space-y-4">
                <StoneEdgeStamp
                  code={SAMPLE_CERT_CODE}
                  label="Carimbo 1 cm · Dígito Damm válido"
                />

                <div className="grid gap-3 text-sm sm:grid-cols-3">
                  <div className="rounded-[10px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-3">
                    <p className="text-xs text-[var(--stone-muted)]">01 · Jazida de origem</p>
                    <p className="mt-1 font-medium text-[var(--foreground)]">
                      Mineradora Serra Branca
                    </p>
                    <p className="text-xs text-[var(--stone-secondary)]">
                      São Thomé das Letras, MG
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-3">
                    <p className="text-xs text-[var(--stone-muted)]">02 · Desdobramento</p>
                    <p className="mt-1 font-medium text-[var(--foreground)]">
                      Serraria Quartzito Sul
                    </p>
                    <p className="text-xs text-[var(--stone-secondary)]">
                      Balanço de massa conferido
                    </p>
                  </div>
                  <div className="rounded-[10px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-3">
                    <p className="text-xs text-[var(--stone-muted)]">03 · Ponto de venda</p>
                    <p className="mt-1 font-medium text-[var(--foreground)]">
                      Loja Pedra Nobre
                    </p>
                    <p className="text-xs text-[var(--stone-secondary)]">
                      Venda direta nacional
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Chain Progression */}
      <section aria-label="Fluxo da cadeia produtiva" className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
        <div className="mb-8 max-w-2xl space-y-2">
          <h2 className="text-2xl font-medium tracking-tight text-[var(--foreground)]">
            Cadeia de custódia em quatro elos
          </h2>
          <p className="text-sm leading-relaxed text-[var(--stone-secondary)]">
            Cada passagem exige confirmação física em duas etapas e gera registro imutável da jazida ao destino final.
          </p>
        </div>

        <ol className="grid gap-6 border-t border-[var(--stone-border)] pt-6 sm:grid-cols-2 lg:grid-cols-4">
          {CHAIN_STEPS.map((item) => (
            <li key={item.index} className="space-y-2">
              <span className="font-mono text-xs font-medium text-[var(--stone-emerald)] tabular-nums">
                {item.index}
              </span>
              <h3 className="text-base font-medium text-[var(--foreground)]">{item.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--stone-secondary)]">{item.detail}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Operational Portal Access */}
      <section aria-label="Acessos operacionais" className="border-t border-[var(--stone-border)] bg-[var(--stone-surface)]/55">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6">
          <div className="grid gap-4 md:grid-cols-3">
            {PORTAL_DIRECTORY.map((entry) => (
              <div
                key={entry.href}
                className="flex flex-col justify-between gap-4 rounded-[16px] border border-[var(--stone-border)] bg-[var(--stone-surface)] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.04)]"
              >
                <div className="space-y-1.5">
                  <h2 className="text-base font-medium text-[var(--foreground)]">{entry.title}</h2>
                  <p className="text-sm leading-relaxed text-[var(--stone-secondary)]">
                    {entry.description}
                  </p>
                </div>
                <Link
                  href={entry.href}
                  className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-[var(--stone-emerald-strong)] hover:text-[var(--stone-emerald)]"
                >
                  <span>{entry.cta}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>

          {spikeEnabled ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)] px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5 text-[var(--stone-secondary)]">
                <Camera className="h-4 w-4 text-[var(--stone-muted)]" strokeWidth={1.5} aria-hidden="true" />
                <span>
                  Bancada de validação OCR em borda de 1 cm disponível para captura e calibração.
                </span>
              </div>
              <Link
                href="/spike/ocr"
                className="inline-flex items-center gap-1.5 font-medium text-[var(--stone-emerald-strong)] hover:underline"
              >
                Abrir bancada OCR
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
