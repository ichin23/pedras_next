'use client';

import { Suspense, useActionState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Building2, LogIn, ShieldCheck } from 'lucide-react';
import { signInAction, type AuthActionState } from '@/app/(auth)/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
} from '@/components/ui/primitives';

const INITIAL_STATE: AuthActionState = {};

function SignInFormContent() {
  const searchParams = useSearchParams();
  const nextParam = searchParams.get('next') ?? '';
  const [state, formAction, isPending] = useActionState(signInAction, INITIAL_STATE);

  return (
    <Card>
      <CardHeader>
        <div className="mb-2">
          <Badge variant="approved">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Acesso Institucional
          </Badge>
        </div>
        <CardTitle className="text-2xl">Entrar no Portal</CardTitle>
        <CardDescription>
          Acesse com suas credenciais para acompanhar o credenciamento da empresa ou gerenciar
          aprovações da Autoridade Certificadora.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {state.error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border-2 border-red-300 bg-red-50 p-3.5 text-sm font-medium text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-red)]" aria-hidden="true" />
            <p>{state.error}</p>
          </div>
        ) : null}

        <form action={formAction} className="space-y-4">
          {nextParam ? <input type="hidden" name="next" value={nextParam} /> : null}

          <Field
            label="E-mail institucional"
            htmlFor="entrar-email"
            required
            error={state.fieldErrors?.email?.[0]}
          >
            <Input
              id="entrar-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="contato@empresa.com.br"
              required
              hasError={Boolean(state.fieldErrors?.email)}
            />
          </Field>

          <Field
            label="Senha"
            htmlFor="entrar-password"
            required
            error={state.fieldErrors?.password?.[0]}
          >
            <Input
              id="entrar-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Digite sua senha"
              required
              hasError={Boolean(state.fieldErrors?.password)}
            />
          </Field>

          <Button
            type="submit"
            size="lg"
            variant="primary"
            disabled={isPending}
            className="w-full"
          >
            <LogIn className="h-5 w-5" aria-hidden="true" />
            {isPending ? 'Entrando...' : 'Entrar no Portal'}
          </Button>
        </form>

        <div className="rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/65 p-4 text-sm text-[var(--stone-muted)]">
          <p className="font-semibold text-[var(--foreground)]">
            Ainda não solicitou credenciamento da sua empresa?
          </p>
          <p className="mt-1">
            Envie os dados cadastrais e o papel pretendido na cadeia para análise da Autoridade
            Certificadora.
          </p>
          <Link
            href="/cadastro-empresa"
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-bold text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
          >
            <Building2 className="h-4 w-4 text-[var(--stone-emerald)]" aria-hidden="true" />
            Credenciar Empresa
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export default function EntrarPage() {
  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-lg flex-col justify-center px-4 py-8 sm:px-6">
      <Suspense fallback={null}>
        <SignInFormContent />
      </Suspense>
    </main>
  );
}
