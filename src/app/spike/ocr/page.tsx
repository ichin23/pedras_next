import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { OcrSpikeWorkbench } from '@/components/spike/OcrSpikeWorkbench';
import { getCertCodeLength } from '@/lib/damm/damm';

export const dynamic = 'force-dynamic';

export default function SpikeOcrPage() {
  const spikeEnabled =
    process.env.ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production';

  if (!spikeEnabled) {
    notFound();
  }

  const certCodeLength = getCertCodeLength();

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-xs transition hover:bg-slate-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar ao início
        </Link>
        <span className="inline-flex items-center rounded-full border border-amber-400 bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-950">
          Spike Fase 1 • {certCodeLength} dígitos Damm
        </span>
      </div>

      <header className="rounded-2xl border-2 border-slate-300 bg-white p-5 shadow-sm sm:p-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">
          Bancada de Validação OCR — Borda de 1 cm
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700 sm:text-base">
          Compare a leitura de carimbos numéricos em <em>Pedra de São Thomé</em> entre os motores
          de nuvem (Google Cloud Vision e Gemini Flash-Lite) e o Tesseract.js local pré-processado
          no navegador, com recorte 1:6 abaixo de 300 KB.
        </p>
        <div
          role="note"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
          <p>
            <strong>Regra de segurança:</strong> nenhuma leitura de OCR é confirmada
            automaticamente. Confira os dígitos ao lado do recorte ampliado e toque em{' '}
            <strong>Confirmar código manualmente</strong>.
          </p>
        </div>
      </header>

      <OcrSpikeWorkbench certCodeLength={certCodeLength} />
    </main>
  );
}
