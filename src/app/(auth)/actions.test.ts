// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { AuthenticatedContext } from '@/lib/auth/session';

const {
  mockRedirect,
  mockRevalidatePath,
  mockCreateServerSupabaseClient,
  mockGetAuthenticatedContext,
  mockVerifyTurnstileToken,
} = vi.hoisted(() => ({
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  mockRevalidatePath: vi.fn(),
  mockCreateServerSupabaseClient: vi.fn(),
  mockGetAuthenticatedContext: vi.fn(),
  mockVerifyTurnstileToken: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('next/navigation', () => ({
  redirect: mockRedirect,
}));

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock('next/headers', () => ({
  headers: vi.fn(async () => new Headers({ 'x-forwarded-for': '203.0.113.55' })),
}));

vi.mock('@/lib/security/turnstile', async () => {
  const actual = await vi.importActual<typeof import('@/lib/security/turnstile')>(
    '@/lib/security/turnstile',
  );
  return {
    ...actual,
    verifyTurnstileToken: mockVerifyTurnstileToken,
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: mockCreateServerSupabaseClient,
}));

vi.mock('@/lib/auth/session', () => ({
  getAuthenticatedContext: mockGetAuthenticatedContext,
}));

import {
  getOnboardingSessionStatusAction,
  signInAction,
  signOutAction,
  submitCompanyOnboardingAction,
} from './actions';

function makeFormData(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    formData.set(key, value);
  }
  return formData;
}

function makeFakeUser(overrides: Partial<User> = {}): User {
  return {
    id: '00000000-0000-4000-8000-000000000010',
    email: 'operador@serrabranca.com.br',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-11-25T15:00:00Z',
    ...overrides,
  } as User;
}

function buildValidCompanyFields(overrides: Record<string, string> = {}) {
  return {
    legalName: 'Mineradora Serra Branca de São Thomé Ltda',
    tradeName: 'Mineradora Serra Branca',
    cnpj: '11.222.333/0001-81',
    stateUf: 'mg',
    municipality: 'São Thomé das Letras',
    desiredRole: 'mineradora',
    quarryRegistry: 'ANM-MG-830.114/2021',
    'cf-turnstile-response': 'dev-turnstile-ok',
    ...overrides,
  };
}

function buildFullOnboardingFields(overrides: Record<string, string> = {}) {
  return {
    ...buildValidCompanyFields(),
    email: 'Contato@SerraBranca.com.br',
    password: 'PedraSegura!2026',
    confirmPassword: 'PedraSegura!2026',
    ...overrides,
  };
}

function makeContext(overrides: Partial<AuthenticatedContext> = {}): AuthenticatedContext {
  return {
    user: makeFakeUser(),
    isPlatformAdmin: false,
    company: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockVerifyTurnstileToken.mockResolvedValue({ ok: true, mode: 'dev_bypass' });
});

describe('Auth & Onboarding Server Actions (src/app/(auth)/actions.ts)', () => {
  describe('signInAction', () => {
    it('rejects invalid payloads without calling Supabase', async () => {
      const result = await signInAction(
        {},
        makeFormData({ email: 'invalido', password: '' }),
      );

      expect(result.error).toBeTruthy();
      expect(result.fieldErrors?.email).toBeDefined();
      expect(result.fieldErrors?.password).toBeDefined();
      expect(mockVerifyTurnstileToken).not.toHaveBeenCalled();
      expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
    });

    it('blocks signInWithPassword when Turnstile verification fails for portal_login', async () => {
      mockVerifyTurnstileToken.mockResolvedValueOnce({
        ok: false,
        reason: 'rejected',
        error: 'Verificação de segurança Turnstile recusada ou expirada. Tente novamente.',
      });

      const result = await signInAction(
        {},
        makeFormData({
          email: 'operador@serrabranca.com.br',
          password: 'PedraDev!2026',
          'cf-turnstile-response': 'bad-token',
        }),
      );

      expect(mockVerifyTurnstileToken).toHaveBeenCalledWith({
        token: 'bad-token',
        expectedAction: 'portal_login',
        remoteIp: '203.0.113.55',
      });
      expect(result).toEqual({
        error: 'Verificação de segurança Turnstile recusada ou expirada. Tente novamente.',
      });
      expect(mockCreateServerSupabaseClient).not.toHaveBeenCalled();
    });

    it('returns pt-BR error message on invalid credentials', async () => {
      const signInWithPassword = vi.fn().mockResolvedValue({
        error: { message: 'Invalid login credentials' },
      });
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signInWithPassword },
      });

      const result = await signInAction(
        {},
        makeFormData({
          email: 'operador@serrabranca.com.br',
          password: 'wrong',
          'cf-turnstile-response': 'dev-turnstile-ok',
        }),
      );

      expect(mockVerifyTurnstileToken).toHaveBeenCalledWith({
        token: 'dev-turnstile-ok',
        expectedAction: 'portal_login',
        remoteIp: '203.0.113.55',
      });
      expect(result).toEqual({ error: 'E-mail ou senha inválidos.' });
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('routes platform_admins to /admin/empresas and company users to /painel while blocking external next redirects', async () => {
      const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signInWithPassword },
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: true }),
      );
      await expect(
        signInAction(
          {},
          makeFormData({ email: 'admin@pedrasaothome.local', password: 'PedraDev!2026' }),
        ),
      ).rejects.toThrow('REDIRECT:/admin/empresas');

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: false }),
      );
      await expect(
        signInAction(
          {},
          makeFormData({
            email: 'operador@serrabranca.com.br',
            password: 'PedraDev!2026',
            next: '//evil.com/phishing',
          }),
        ),
      ).rejects.toThrow('REDIRECT:/painel');

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: false }),
      );
      await expect(
        signInAction(
          {},
          makeFormData({
            email: 'operador@serrabranca.com.br',
            password: 'PedraDev!2026',
            next: '/painel?tab=status',
          }),
        ),
      ).rejects.toThrow('REDIRECT:/painel?tab=status');
    });
  });

  describe('signOutAction', () => {
    it('signs out with scope local, revalidates layout, and redirects to /entrar', async () => {
      const signOut = vi.fn().mockResolvedValue({ error: null });
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signOut },
      });

      await expect(signOutAction()).rejects.toThrow('REDIRECT:/entrar');
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(mockRevalidatePath).toHaveBeenCalledWith('/', 'layout');
    });
  });

  describe('getOnboardingSessionStatusAction', () => {
    it('maps null, ready_for_company, has_company, and is_admin session states', async () => {
      mockGetAuthenticatedContext.mockResolvedValueOnce(null);
      await expect(getOnboardingSessionStatusAction()).resolves.toEqual({
        status: 'unauthenticated',
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: false, company: null }),
      );
      await expect(getOnboardingSessionStatusAction()).resolves.toEqual({
        status: 'ready_for_company',
        email: 'operador@serrabranca.com.br',
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({
          company: {
            id: '10000000-0000-4000-8000-000000000002',
            cnpj: '11222333000181',
            legalName: 'Mineradora Serra Branca Ltda',
            tradeName: 'Serra Branca',
            desiredRole: 'mineradora',
            role: 'mineradora',
            status: 'pending',
            stateUf: 'MG',
            municipality: 'São Thomé das Letras',
            quarryRegistry: null,
            rejectionReason: null,
            suspensionReason: null,
            memberRole: 'owner',
            approvedAt: null,
            suspendedAt: null,
            reviewedAt: null,
          },
        }),
      );
      await expect(getOnboardingSessionStatusAction()).resolves.toEqual({
        status: 'has_company',
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: true }),
      );
      await expect(getOnboardingSessionStatusAction()).resolves.toEqual({
        status: 'is_admin',
      });
    });
  });

  describe('submitCompanyOnboardingAction', () => {
    it('validates fresh unauthenticated signup, normalizes CNPJ/UF, runs signUp + RPC, and redirects to /painel', async () => {
      mockGetAuthenticatedContext.mockResolvedValue(null);
      const signUp = vi.fn().mockResolvedValue({
        data: {
          user: makeFakeUser({ identities: [{ id: '1' }] as unknown as User['identities'] }),
          session: { access_token: 'tok' },
        },
        error: null,
      });
      const rpc = vi.fn().mockResolvedValue({ data: { status: 'pending' }, error: null });
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signUp },
        rpc,
      });

      const badPayload = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildFullOnboardingFields({ cnpj: '11.222.333/0001-99' })),
      );
      expect(badPayload.fieldErrors?.cnpj).toBeDefined();
      expect(signUp).not.toHaveBeenCalled();

      await expect(
        submitCompanyOnboardingAction({}, makeFormData(buildFullOnboardingFields())),
      ).rejects.toThrow('REDIRECT:/painel');

      expect(signUp).toHaveBeenCalledWith({
        email: 'contato@serrabranca.com.br',
        password: 'PedraSegura!2026',
        options: { data: { display_name: 'Mineradora Serra Branca' } },
      });
      expect(rpc).toHaveBeenCalledWith('submit_company_onboarding', {
        p_legal_name: 'Mineradora Serra Branca de São Thomé Ltda',
        p_trade_name: 'Mineradora Serra Branca',
        p_cnpj: '11222333000181',
        p_state_uf: 'MG',
        p_municipality: 'São Thomé das Letras',
        p_desired_role: 'mineradora',
        p_quarry_registry: 'ANM-MG-830.114/2021',
      });
      expect(mockRevalidatePath).toHaveBeenCalledWith('/painel');
      expect(mockRevalidatePath).toHaveBeenCalledWith('/admin/empresas');
    });

    it('transitions to verified-session retry (authenticatedWithoutCompany) if signUp succeeds and RPC hits duplicate CNPJ 23505', async () => {
      mockGetAuthenticatedContext.mockResolvedValue(null);
      const signUp = vi.fn().mockResolvedValue({
        data: {
          user: makeFakeUser({
            email: 'contato@serrabranca.com.br',
            identities: [{ id: '1' }] as unknown as User['identities'],
          }),
          session: { access_token: 'tok' },
        },
        error: null,
      });
      const rpc = vi.fn().mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signUp },
        rpc,
      });

      const result = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildFullOnboardingFields()),
      );

      expect(result).toEqual({
        error: 'Este CNPJ já possui uma solicitação cadastrada.',
        authenticatedWithoutCompany: true,
        authenticatedEmail: 'contato@serrabranca.com.br',
      });
      expect(mockRedirect).not.toHaveBeenCalled();
    });

    it('skips signUp() and invokes submit_company_onboarding directly when already authenticated without company', async () => {
      mockGetAuthenticatedContext.mockResolvedValue(
        makeContext({ isPlatformAdmin: false, company: null }),
      );
      const signUp = vi.fn();
      const rpc = vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: { code: '23505', message: 'duplicate key violates companies_cnpj_key' },
        })
        .mockResolvedValueOnce({ data: { status: 'pending' }, error: null });

      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signUp },
        rpc,
      });

      const retryDuplicate = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildValidCompanyFields()),
      );
      expect(signUp).not.toHaveBeenCalled();
      expect(retryDuplicate).toEqual({
        error: 'Este CNPJ já possui uma solicitação cadastrada.',
        authenticatedWithoutCompany: true,
        authenticatedEmail: 'operador@serrabranca.com.br',
      });

      await expect(
        submitCompanyOnboardingAction(
          {},
          makeFormData(buildValidCompanyFields({ cnpj: '12.345.678/0001-95' })),
        ),
      ).rejects.toThrow('REDIRECT:/painel');

      expect(signUp).not.toHaveBeenCalled();
      expect(rpc).toHaveBeenLastCalledWith('submit_company_onboarding', {
        p_legal_name: 'Mineradora Serra Branca de São Thomé Ltda',
        p_trade_name: 'Mineradora Serra Branca',
        p_cnpj: '12345678000195',
        p_state_uf: 'MG',
        p_municipality: 'São Thomé das Letras',
        p_desired_role: 'mineradora',
        p_quarry_registry: 'ANM-MG-830.114/2021',
      });
    });

    it('blocks signUp and RPC when authenticated user already has a company or is platform_admin', async () => {
      const signUp = vi.fn();
      const rpc = vi.fn();
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signUp },
        rpc,
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: true }),
      );
      const adminResult = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildFullOnboardingFields()),
      );
      expect(adminResult.existingAccountRedirect).toBe('/admin/empresas');
      expect(signUp).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({
          company: {
            id: '10000000-0000-4000-8000-000000000002',
            cnpj: '11222333000181',
            legalName: 'Mineradora Serra Branca Ltda',
            tradeName: 'Serra Branca',
            desiredRole: 'mineradora',
            role: 'mineradora',
            status: 'pending',
            stateUf: 'MG',
            municipality: 'São Thomé das Letras',
            quarryRegistry: null,
            rejectionReason: null,
            suspensionReason: null,
            memberRole: 'owner',
            approvedAt: null,
            suspendedAt: null,
            reviewedAt: null,
          },
        }),
      );
      const companyResult = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildFullOnboardingFields()),
      );
      expect(companyResult.existingAccountRedirect).toBe('/painel');
      expect(signUp).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });

    it('blocks signUp and submit_company_onboarding RPC when Turnstile fails for company_signup', async () => {
      const signUp = vi.fn();
      const rpc = vi.fn();
      mockCreateServerSupabaseClient.mockResolvedValue({
        auth: { signUp },
        rpc,
      });

      mockGetAuthenticatedContext.mockResolvedValueOnce(null);
      mockVerifyTurnstileToken.mockResolvedValueOnce({
        ok: false,
        reason: 'missing_token',
        error: 'Confirme a verificação de segurança Turnstile antes de continuar.',
      });

      const unauthBlocked = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildFullOnboardingFields({ 'cf-turnstile-response': '' })),
      );
      expect(mockVerifyTurnstileToken).toHaveBeenCalledWith({
        token: '',
        expectedAction: 'company_signup',
        remoteIp: '203.0.113.55',
      });
      expect(unauthBlocked).toEqual({
        error: 'Confirme a verificação de segurança Turnstile antes de continuar.',
      });
      expect(signUp).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();

      mockGetAuthenticatedContext.mockResolvedValueOnce(
        makeContext({ isPlatformAdmin: false, company: null }),
      );
      mockVerifyTurnstileToken.mockResolvedValueOnce({
        ok: false,
        reason: 'rejected',
        error: 'Verificação de segurança Turnstile recusada ou expirada. Tente novamente.',
      });

      const retryBlocked = await submitCompanyOnboardingAction(
        {},
        makeFormData(buildValidCompanyFields({ 'cf-turnstile-response': 'bad-tok' })),
      );
      expect(retryBlocked).toEqual({
        error: 'Verificação de segurança Turnstile recusada ou expirada. Tente novamente.',
        authenticatedWithoutCompany: true,
        authenticatedEmail: 'operador@serrabranca.com.br',
      });
      expect(signUp).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });
  });
});
