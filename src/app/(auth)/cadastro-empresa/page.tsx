'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  getOnboardingSessionStatusAction,
  submitCompanyOnboardingAction,
  type AuthActionState,
  type OnboardingSessionStatus,
} from '@/app/(auth)/actions';
import { TurnstileWidget } from '@/components/security/TurnstileWidget';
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
  Select,
} from '@/components/ui/primitives';
import { formatCnpj } from '@/lib/validation/cnpj';
import {
  BRAZILIAN_UFS,
  COMPANY_ROLES,
  COMPANY_ROLE_LABELS,
} from '@/lib/validation/governance';

const INITIAL_STATE: AuthActionState = {};

export default function CadastroEmpresaPage() {
  const [state, formAction, isPending] = useActionState(
    submitCompanyOnboardingAction,
    INITIAL_STATE,
  );
  const [prevState, setPrevState] = useState(state);
  const [sessionStatus, setSessionStatus] = useState<OnboardingSessionStatus>({
    status: 'unauthenticated',
  });

  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [stateUf, setStateUf] = useState('MG');
  const [municipality, setMunicipality] = useState('');
  const [desiredRole, setDesiredRole] = useState<(typeof COMPANY_ROLES)[number]>('mineradora');
  const [quarryRegistry, setQuarryRegistry] = useState('');
  const [email, setEmail] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);

  if (state !== prevState) {
    setPrevState(state);
    setTurnstileToken('');
    setTurnstileResetSignal((prev) => prev + 1);
  }

  useEffect(() => {
    let cancelled = false;

    async function loadSessionStatus() {
      try {
        const result = await getOnboardingSessionStatusAction();
        if (!cancelled) {
          setSessionStatus(result);
        }
      } catch {
        // Keep default unauthenticated form state if status check cannot complete.
      }
    }

    void loadSessionStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const existingRedirect =
    state.existingAccountRedirect ??
    (sessionStatus.status === 'is_admin'
      ? '/admin/empresas'
      : sessionStatus.status === 'has_company'
        ? '/painel'
        : undefined);

  const isAuthenticatedWithoutCompany =
    Boolean(state.authenticatedWithoutCompany) || sessionStatus.status === 'ready_for_company';

  const verifiedEmail =
    state.authenticatedEmail ??
    (sessionStatus.status === 'ready_for_company' ? sessionStatus.email : undefined);

  if (existingRedirect) {
    const isAdminRedirect = existingRedirect === '/admin/empresas';

    return (
      <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-2xl flex-col justify-center px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="approved">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Conta Já Autenticada
              </Badge>
            </div>
            <CardTitle className="text-2xl">
              {isAdminRedirect
                ? 'Conta da Autoridade Certificadora'
                : 'Cadastro Empresarial Já Vinculado'}
            </CardTitle>
            <CardDescription>
              {isAdminRedirect
                ? 'Sua sessão pertence a uma Autoridade Certificadora Central e não deve ser usada para cadastrar empresas participantes.'
                : 'Sua conta já possui uma solicitação ou empresa vinculada no banco de dados.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border-2 border-amber-300 bg-amber-50 p-3.5 text-sm font-medium text-amber-950"
              >
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
                <p>{state.error}</p>
              </div>
            ) : null}

            <Link
              href={existingRedirect}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-5 py-3 text-base font-bold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
            >
              {isAdminRedirect ? 'Ir para o Console Admin' : 'Ir para o Painel da Empresa'}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardHeader>
          <p className="text-xs font-medium text-[var(--stone-muted)]">
            Credenciamento da cadeia
          </p>
          <CardTitle className="mt-1 text-2xl">Solicitar Credenciamento de Empresa</CardTitle>
          <CardDescription>
            Preencha os dados da sua empresa e escolha o papel desejado na cadeia produtiva das
            Pedras de São Thomé.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div
            role="note"
            className="flex items-start gap-3 rounded-[10px] border border-amber-700/20 bg-amber-50/75 p-4 text-sm text-amber-950"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]" strokeWidth={1.5} aria-hidden="true" />
            <p>
              <strong className="font-medium">Atenção:</strong> após o envio, sua empresa permanece
              com status <strong className="font-medium">Aguardando aprovação</strong> e todas as
              operações na cadeia continuam bloqueadas até a análise da Autoridade Certificadora
              Central.
            </p>
          </div>

          {isAuthenticatedWithoutCompany ? (
            <div
              role="status"
              className="flex items-start gap-3 rounded-xl border-2 border-emerald-700/35 bg-emerald-50 p-4 text-sm text-[#064e3b]"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--stone-emerald)]" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  Sessão autenticada identificada{verifiedEmail ? `: ${verifiedEmail}` : ''}.
                </p>
                <p className="mt-1">
                  Suas credenciais já estão confirmadas. Preencha ou revise apenas os dados da
                  empresa abaixo para concluir sua solicitação.
                </p>
              </div>
            </div>
          ) : null}

          {state.error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-900"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-red)]" aria-hidden="true" />
              <p>{state.error}</p>
            </div>
          ) : null}

          <form action={formAction} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Razão Social"
                htmlFor="cadastro-legal-name"
                required
                className="sm:col-span-2"
                error={state.fieldErrors?.legalName?.[0]}
              >
                <Input
                  id="cadastro-legal-name"
                  name="legalName"
                  value={legalName}
                  onChange={(event) => setLegalName(event.target.value)}
                  placeholder="Ex.: Mineradora Serra Branca de São Thomé Ltda"
                  required
                  hasError={Boolean(state.fieldErrors?.legalName)}
                />
              </Field>

              <Field
                label="Nome Fantasia"
                htmlFor="cadastro-trade-name"
                required
                error={state.fieldErrors?.tradeName?.[0]}
              >
                <Input
                  id="cadastro-trade-name"
                  name="tradeName"
                  value={tradeName}
                  onChange={(event) => setTradeName(event.target.value)}
                  placeholder="Ex.: Mineradora Serra Branca"
                  required
                  hasError={Boolean(state.fieldErrors?.tradeName)}
                />
              </Field>

              <Field
                label="CNPJ"
                htmlFor="cadastro-cnpj"
                required
                hint="Aceita pontuação; será validado pelo dígito verificador."
                error={state.fieldErrors?.cnpj?.[0]}
              >
                <Input
                  id="cadastro-cnpj"
                  name="cnpj"
                  inputMode="numeric"
                  maxLength={18}
                  value={cnpj}
                  onChange={(event) => setCnpj(formatCnpj(event.target.value))}
                  placeholder="00.000.000/0000-00"
                  required
                  hasError={Boolean(state.fieldErrors?.cnpj)}
                />
              </Field>

              <Field
                label="UF"
                htmlFor="cadastro-state-uf"
                required
                error={state.fieldErrors?.stateUf?.[0]}
              >
                <Select
                  id="cadastro-state-uf"
                  name="stateUf"
                  value={stateUf}
                  onChange={(event) => setStateUf(event.target.value)}
                  required
                  hasError={Boolean(state.fieldErrors?.stateUf)}
                >
                  {BRAZILIAN_UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="Município"
                htmlFor="cadastro-municipality"
                required
                error={state.fieldErrors?.municipality?.[0]}
              >
                <Input
                  id="cadastro-municipality"
                  name="municipality"
                  value={municipality}
                  onChange={(event) => setMunicipality(event.target.value)}
                  placeholder="Ex.: São Thomé das Letras"
                  required
                  hasError={Boolean(state.fieldErrors?.municipality)}
                />
              </Field>

              <Field
                label="Papel desejado na cadeia"
                htmlFor="cadastro-desired-role"
                required
                hint="O papel oficial será confirmado pela Autoridade Certificadora na aprovação."
                error={state.fieldErrors?.desiredRole?.[0]}
              >
                <Select
                  id="cadastro-desired-role"
                  name="desiredRole"
                  value={desiredRole}
                  onChange={(event) =>
                    setDesiredRole(event.target.value as (typeof COMPANY_ROLES)[number])
                  }
                  required
                  hasError={Boolean(state.fieldErrors?.desiredRole)}
                >
                  {COMPANY_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {COMPANY_ROLE_LABELS[role]}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="Registro ANM / Jazida (opcional)"
                htmlFor="cadastro-quarry-registry"
                hint="Recomendado para Mineradoras informarem processo ANM ou código da jazida."
                error={state.fieldErrors?.quarryRegistry?.[0]}
              >
                <Input
                  id="cadastro-quarry-registry"
                  name="quarryRegistry"
                  value={quarryRegistry}
                  onChange={(event) => setQuarryRegistry(event.target.value)}
                  placeholder="Ex.: ANM-MG-830.114/2021"
                  hasError={Boolean(state.fieldErrors?.quarryRegistry)}
                />
              </Field>
            </div>

            {!isAuthenticatedWithoutCompany ? (
              <div className="space-y-4 border-t border-[var(--stone-border)] pt-5">
                <div>
                  <h3 className="text-base font-bold text-[var(--foreground)]">
                    Credenciais de Acesso do Operador Responsável
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--stone-muted)]">
                    Serão usadas para consultar o andamento da aprovação e operar o portal.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="E-mail institucional"
                    htmlFor="cadastro-email"
                    required
                    className="sm:col-span-2"
                    error={state.fieldErrors?.email?.[0]}
                  >
                    <Input
                      id="cadastro-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="operacao@empresa.com.br"
                      required
                      hasError={Boolean(state.fieldErrors?.email)}
                    />
                  </Field>

                  <Field
                    label="Senha"
                    htmlFor="cadastro-password"
                    required
                    hint="Mínimo de 8 caracteres."
                    error={state.fieldErrors?.password?.[0]}
                  >
                    <Input
                      id="cadastro-password"
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      placeholder="Crie uma senha forte"
                      required
                      hasError={Boolean(state.fieldErrors?.password)}
                    />
                  </Field>

                  <Field
                    label="Confirmar senha"
                    htmlFor="cadastro-confirm-password"
                    required
                    error={state.fieldErrors?.confirmPassword?.[0]}
                  >
                    <Input
                      id="cadastro-confirm-password"
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      placeholder="Repita a senha"
                      required
                      hasError={Boolean(state.fieldErrors?.confirmPassword)}
                    />
                  </Field>
                </div>
              </div>
            ) : null}

            <TurnstileWidget
              action="company_signup"
              token={turnstileToken}
              onTokenChange={setTurnstileToken}
              resetSignal={turnstileResetSignal}
            />

            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-[var(--stone-muted)]">
                Já possui conta?{' '}
                <Link
                  href="/entrar"
                  className="font-bold text-[var(--stone-emerald)] underline underline-offset-2"
                >
                  Entrar no Portal
                </Link>
              </p>

              <Button
                type="submit"
                size="lg"
                variant="primary"
                disabled={isPending}
                className="w-full sm:w-auto"
              >
                {isPending
                  ? 'Enviando solicitação...'
                  : isAuthenticatedWithoutCompany
                    ? 'Concluir cadastro da empresa'
                    : 'Enviar solicitação de credenciamento'}
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
