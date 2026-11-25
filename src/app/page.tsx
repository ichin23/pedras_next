import Link from 'next/link';
import { ArrowRight, Camera, ShieldCheck } from 'lucide-react';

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

export default function HomePage() {
  const spikeEnabled =
    process.env.ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production';

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="rounded-2xl border-2 border-slate-300 bg-white p-6 shadow-sm">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Certificação de Origem • Fase 1
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Rastreamento Pedras de São Thomé
        </h1>
        <p className="mt-2 text-base leading-relaxed text-slate-700">
          Rastreabilidade completa da extração na mineradora até a entrega ao consumidor final, com
          identificadores numéricos com dígito verificador Damm carimbados na borda de 1 cm.
        </p>
      </header>

      {spikeEnabled ? (
        <section
          aria-label="Bancada de validação OCR"
          className="rounded-2xl border-2 border-slate-900 bg-slate-900 p-6 text-white shadow-sm"
        >
          <div className="flex items-start gap-3">
            <Camera className="mt-1 h-6 w-6 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="flex-1">
              <h2 className="text-lg font-bold">Spike Empírico de OCR em Borda de 1 cm</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-200">
                Capture ou envie fotos reais de bordas carimbadas, recorte a faixa 1:6 abaixo de
                300 KB e compare os motores de leitura com confirmação manual em 1 toque.
              </p>
              <Link
                href="/spike/ocr"
                className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-base font-bold text-slate-950 transition hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                Abrir Bancada Spike OCR (1 cm)
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section
        aria-label="Fluxo da cadeia produtiva"
        className="rounded-2xl border-2 border-slate-300 bg-white p-6 shadow-sm"
      >
        <h2 className="text-lg font-bold text-slate-950">Fluxo da Cadeia Produtiva</h2>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {CHAIN_STEPS.map((item) => (
            <li
              key={item.step}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <p className="text-sm font-bold text-slate-900">{item.step}</p>
              <p className="mt-1 text-sm text-slate-700">{item.detail}</p>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
