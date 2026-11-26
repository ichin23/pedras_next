import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { PublicVerificationConsole } from '@/components/verify/PublicVerificationConsole';
import { getCertCodeLength } from '@/lib/damm/damm';

export const dynamic = 'force-dynamic';

export default function VerifyPublicPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 text-stone-900 sm:px-6">
      <section className="space-y-2 rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-5 shadow-xs sm:p-6">
        <Badge variant="approved">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Consulta Pública Gratuita • Consumidor Final
        </Badge>
        <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 sm:text-3xl">
          Verificar Autenticidade da Pedra de São Thomé
        </h1>
        <p className="text-sm leading-relaxed text-stone-700">
          Confira a procedência da jazida e o histórico completo da cadeia produtiva sem precisar
          criar conta.
        </p>
      </section>

      <PublicVerificationConsole certCodeLength={getCertCodeLength()} />
    </main>
  );
}
