'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/session';
import { extractClientIpFromHeaders } from '@/lib/security/rate-limit';
import { TURNSTILE_ACTIONS, verifyTurnstileToken } from '@/lib/security/turnstile';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { companyOnboardingSchema, signInSchema } from '@/lib/validation/governance';

export type AuthActionState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  authenticatedWithoutCompany?: boolean;
  authenticatedEmail?: string;
  existingAccountRedirect?: '/painel' | '/admin/empresas';
};

export type OnboardingSessionStatus =
  | { status: 'unauthenticated' }
  | { status: 'ready_for_company'; email?: string }
  | { status: 'has_company' }
  | { status: 'is_admin' };

const companyDetailsSchema = z.object({
  legalName: companyOnboardingSchema.shape.legalName,
  tradeName: companyOnboardingSchema.shape.tradeName,
  cnpj: companyOnboardingSchema.shape.cnpj,
  stateUf: companyOnboardingSchema.shape.stateUf,
  municipality: companyOnboardingSchema.shape.municipality,
  desiredRole: companyOnboardingSchema.shape.desiredRole,
  quarryRegistry: companyOnboardingSchema.shape.quarryRegistry,
});

function extractFieldErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && key.length > 0) {
      if (!fieldErrors[key]) {
        fieldErrors[key] = [];
      }
      fieldErrors[key].push(issue.message);
    }
  }
  return fieldErrors;
}

function sanitizeNextPath(rawNext: FormDataEntryValue | null): string | null {
  if (typeof rawNext !== 'string') {
    return null;
  }
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return null;
  }
  return trimmed;
}

function extractCompanyFormFields(formData: FormData) {
  const rawQuarryRegistry = formData.get('quarryRegistry');
  return {
    legalName: String(formData.get('legalName') ?? ''),
    tradeName: String(formData.get('tradeName') ?? ''),
    cnpj: String(formData.get('cnpj') ?? ''),
    stateUf: String(formData.get('stateUf') ?? ''),
    municipality: String(formData.get('municipality') ?? ''),
    desiredRole: String(formData.get('desiredRole') ?? ''),
    quarryRegistry: typeof rawQuarryRegistry === 'string' ? rawQuarryRegistry : undefined,
  };
}

function mapOnboardingRpcError(error: { code?: string; message?: string }): string {
  const code = error.code ?? '';
  const message = error.message ?? '';

  if (code === '23505' || /duplicate|unique|cnpj/i.test(message)) {
    return 'Este CNPJ já possui uma solicitação cadastrada.';
  }

  if (code === '22023') {
    return 'Os dados empresariais informados são inválidos. Confira CNPJ, UF e campos obrigatórios.';
  }

  return 'Não foi possível registrar os dados da empresa agora. Tente novamente.';
}

async function getActionClientIp(): Promise<string | undefined> {
  try {
    const headerStore = await headers();
    const clientIp = extractClientIpFromHeaders(headerStore);
    return clientIp === 'anonymous' ? undefined : clientIp;
  } catch {
    return undefined;
  }
}

export async function signInAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const rawEmail = String(formData.get('email') ?? '');
  const rawPassword = String(formData.get('password') ?? '');
  const safeNext = sanitizeNextPath(formData.get('next'));

  const parsed = signInSchema.safeParse({
    email: rawEmail,
    password: rawPassword,
  });

  if (!parsed.success) {
    return {
      error: 'Revise seu e-mail e senha antes de continuar.',
      fieldErrors: extractFieldErrors(parsed.error),
    };
  }

  const turnstileToken = String(formData.get('cf-turnstile-response') ?? '');
  const turnstileResult = await verifyTurnstileToken({
    token: turnstileToken,
    expectedAction: TURNSTILE_ACTIONS.portalLogin,
    remoteIp: await getActionClientIp(),
  });

  if (!turnstileResult.ok) {
    return {
      error: turnstileResult.error,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    return {
      error: 'E-mail ou senha inválidos.',
    };
  }

  const ctx = await getAuthenticatedContext();
  revalidatePath('/', 'layout');

  if (ctx?.isPlatformAdmin && !safeNext) {
    redirect('/admin/empresas');
  }

  redirect(safeNext ?? '/painel');
}

export async function signOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut({ scope: 'local' });
  revalidatePath('/', 'layout');
  redirect('/entrar');
}

export async function getOnboardingSessionStatusAction(): Promise<OnboardingSessionStatus> {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return { status: 'unauthenticated' };
  }
  if (ctx.isPlatformAdmin) {
    return { status: 'is_admin' };
  }
  if (ctx.company) {
    return { status: 'has_company' };
  }

  let email = ctx.user?.email;
  if (!email) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data } = await supabase.auth.getUser();
      email = data.user?.email;
    } catch {
      email = undefined;
    }
  }

  return {
    status: 'ready_for_company',
    email,
  };
}

export async function submitCompanyOnboardingAction(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const ctx = await getAuthenticatedContext();

  if (ctx?.isPlatformAdmin) {
    return {
      error:
        'Esta conta pertence à Autoridade Certificadora e não pode cadastrar empresa. Acesse /admin/empresas.',
      existingAccountRedirect: '/admin/empresas',
    };
  }

  if (ctx?.company) {
    return {
      error:
        'Sua conta já possui um cadastro empresarial vinculado. Acompanhe o status em /painel.',
      existingAccountRedirect: '/painel',
    };
  }

  if (ctx && !ctx.company && !ctx.isPlatformAdmin) {
    const parsedDetails = companyDetailsSchema.safeParse(extractCompanyFormFields(formData));
    const authenticatedEmail = ctx.user?.email ?? undefined;

    if (!parsedDetails.success) {
      return {
        error: 'Revise os campos destacados antes de enviar.',
        fieldErrors: extractFieldErrors(parsedDetails.error),
        authenticatedWithoutCompany: true,
        authenticatedEmail,
      };
    }

    const turnstileToken = String(formData.get('cf-turnstile-response') ?? '');
    const turnstileResult = await verifyTurnstileToken({
      token: turnstileToken,
      expectedAction: TURNSTILE_ACTIONS.companySignup,
      remoteIp: await getActionClientIp(),
    });

    if (!turnstileResult.ok) {
      return {
        error: turnstileResult.error,
        authenticatedWithoutCompany: true,
        authenticatedEmail,
      };
    }

    const supabase = await createServerSupabaseClient();
    const { error: rpcError } = await supabase.rpc('submit_company_onboarding', {
      p_legal_name: parsedDetails.data.legalName,
      p_trade_name: parsedDetails.data.tradeName,
      p_cnpj: parsedDetails.data.cnpj,
      p_state_uf: parsedDetails.data.stateUf,
      p_municipality: parsedDetails.data.municipality,
      p_desired_role: parsedDetails.data.desiredRole,
      p_quarry_registry: parsedDetails.data.quarryRegistry ?? null,
    });

    if (rpcError) {
      return {
        error: mapOnboardingRpcError(rpcError),
        authenticatedWithoutCompany: true,
        authenticatedEmail,
      };
    }

    revalidatePath('/painel');
    revalidatePath('/admin/empresas');
    redirect('/painel');
  }

  const parsedOnboarding = companyOnboardingSchema.safeParse({
    ...extractCompanyFormFields(formData),
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
    confirmPassword: String(formData.get('confirmPassword') ?? ''),
  });

  if (!parsedOnboarding.success) {
    return {
      error: 'Revise os campos destacados antes de enviar.',
      fieldErrors: extractFieldErrors(parsedOnboarding.error),
    };
  }

  const turnstileToken = String(formData.get('cf-turnstile-response') ?? '');
  const turnstileResult = await verifyTurnstileToken({
    token: turnstileToken,
    expectedAction: TURNSTILE_ACTIONS.companySignup,
    remoteIp: await getActionClientIp(),
  });

  if (!turnstileResult.ok) {
    return {
      error: turnstileResult.error,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email: parsedOnboarding.data.email,
    password: parsedOnboarding.data.password,
    options: {
      data: {
        display_name: parsedOnboarding.data.tradeName,
      },
    },
  });

  if (signUpError) {
    const isDuplicateUser =
      signUpError.code === 'user_already_exists' ||
      /already registered|user_already_exists|already exists/i.test(signUpError.message ?? '');

    return {
      error: isDuplicateUser
        ? 'Já existe uma conta cadastrada com este e-mail.'
        : 'Não foi possível criar sua conta agora. Tente novamente.',
    };
  }

  if (
    signUpData.user &&
    Array.isArray(signUpData.user.identities) &&
    signUpData.user.identities.length === 0
  ) {
    return {
      error: 'Já existe uma conta cadastrada com este e-mail.',
    };
  }

  if (!signUpData.session) {
    return {
      error:
        'Conta criada, mas a sessão não foi iniciada automaticamente. Confirme seu e-mail (ou desative enable_confirmations nas configurações do Auth) e faça login em /entrar para concluir o cadastro empresarial.',
    };
  }

  const authenticatedEmail = signUpData.user?.email ?? parsedOnboarding.data.email;
  const { error: rpcError } = await supabase.rpc('submit_company_onboarding', {
    p_legal_name: parsedOnboarding.data.legalName,
    p_trade_name: parsedOnboarding.data.tradeName,
    p_cnpj: parsedOnboarding.data.cnpj,
    p_state_uf: parsedOnboarding.data.stateUf,
    p_municipality: parsedOnboarding.data.municipality,
    p_desired_role: parsedOnboarding.data.desiredRole,
    p_quarry_registry: parsedOnboarding.data.quarryRegistry ?? null,
  });

  if (rpcError) {
    return {
      error: mapOnboardingRpcError(rpcError),
      authenticatedWithoutCompany: true,
      authenticatedEmail,
    };
  }

  revalidatePath('/painel');
  revalidatePath('/admin/empresas');
  redirect('/painel');
}
