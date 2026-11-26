import { PublicVerificationConsole } from '@/components/verify/PublicVerificationConsole';
import { getCertCodeLength } from '@/lib/damm/damm';

export const dynamic = 'force-dynamic';

export default function VerifyPublicPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <header className="space-y-2 border-b border-[var(--stone-border)] pb-6">
        <p className="text-sm font-medium text-[var(--stone-secondary)]">
          Consulta pública sem cadastro
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-3xl leading-[1.1] font-normal tracking-tight text-[var(--foreground)] sm:text-5xl">
          Verificar autenticidade da pedra
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-[var(--stone-secondary)]">
          Confira a mineradora de origem, a linha do tempo custodial e registre a entrega final sem
          precisar criar conta.
        </p>
      </header>

      <PublicVerificationConsole certCodeLength={getCertCodeLength()} />
    </main>
  );
}
