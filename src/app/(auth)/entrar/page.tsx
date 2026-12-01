'use client';

import { Suspense, useActionState, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Building2, LogIn } from 'lucide-react';
import { signInAction, type AuthActionState } from '@/app/(auth)/actions';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
import {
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
  const [prevState, setPrevState] = useState(state);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);

  if (state !== prevState) {
    setPrevState(state);
    setTurnstileToken('');
    setTurnstileResetSignal((prev) => prev + 1);
  }

  return (
    <Card>
      <CardHeader>
        <p className="text-xs font-medium text-[var(--stone-muted)]">Acesso institucional</p>
        <CardTitle className="mt-1 text-2xl">Entrar no Portal</CardTitle>
        <CardDescription>
          Acesse com suas credenciais para acompanhar o credenciamento da empresa ou gerenciar
          aprovações da Autoridade Certificadora.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {state.error ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[10px] border border-red-700/25 bg-red-50/85 p-3.5 text-sm font-medium text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-red)]" strokeWidth={1.5} aria-hidden="true" />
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

          <TurnstileWidget
            action="portal_login"
            token={turnstileToken}
            onTokenChange={setTurnstileToken}
            resetSignal={turnstileResetSignal}
          />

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

        <div className="rounded-[12px] border border-[var(--stone-border)] bg-[var(--background)]/75 p-4 text-sm text-[var(--stone-secondary)]">
          <p className="font-medium text-[var(--foreground)]">
            Ainda não solicitou credenciamento da sua empresa?
          </p>
          <p className="mt-1">
            Envie os dados cadastrais e o papel pretendido na cadeia para análise da Autoridade
            Certificadora.
          </p>
          <Link
            href="/cadastro-empresa"
            className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-[var(--stone-border-strong)] bg-[var(--stone-surface)] px-4 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--stone-elevated)]"
          >
            <Building2 className="h-4 w-4 text-[var(--stone-emerald)]" strokeWidth={1.5} aria-hidden="true" />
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
