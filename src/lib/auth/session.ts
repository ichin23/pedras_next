import 'server-only';
import { redirect } from 'next/navigation';
import type { User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { CompanyRole, CompanyStatus } from '@/types/database.types';

export type AuthGuardErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'COMPANY_NOT_APPROVED'
  | 'NOT_ADMIN';

export class AuthGuardError extends Error {
  readonly code: AuthGuardErrorCode;
  readonly status: 401 | 403;

  constructor(code: AuthGuardErrorCode, message: string, status: 401 | 403) {
    super(message);
    this.name = 'AuthGuardError';
    this.code = code;
    this.status = status;
  }
}

export interface AuthenticatedCompany {
  id: string;
  cnpj: string;
  legalName: string;
  tradeName: string;
  desiredRole: CompanyRole;
  role: CompanyRole;
  status: CompanyStatus;
  stateUf: string;
  municipality: string;
  quarryRegistry: string | null;
  rejectionReason: string | null;
  suspensionReason: string | null;
  memberRole: string;
  approvedAt: string | null;
  suspendedAt: string | null;
  reviewedAt: string | null;
}

export interface AuthenticatedContext {
  user: User;
  isPlatformAdmin: boolean;
  company: AuthenticatedCompany | null;
}

export interface AuthGuardOptions {
  redirectOnDenied?: boolean;
}

type CompanyRelationRow = {
  id: string;
  cnpj: string;
  legal_name: string;
  trade_name: string;
  desired_role: CompanyRole;
  role: CompanyRole;
  status: CompanyStatus;
  state_uf: string;
  municipality: string;
  quarry_registry: string | null;
  rejection_reason: string | null;
  suspension_reason: string | null;
  approved_at: string | null;
  suspended_at: string | null;
  reviewed_at: string | null;
};

/**
 * Authoritative Server Data Access Layer (DAL). Always re-verifies the user via
 * supabase.auth.getUser() (never getSession()) and queries live PostgreSQL state
 * for platform_admins and companies.status (never trusting user_metadata).
 */
export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const [adminResult, memberResult] = await Promise.all([
    supabase
      .from('platform_admins')
      .select('user_id, is_active')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle(),
    supabase
      .from('company_members')
      .select(
        'company_id, member_role, is_active, companies(id, cnpj, legal_name, trade_name, desired_role, role, status, state_uf, municipality, quarry_registry, rejection_reason, suspension_reason, approved_at, suspended_at, reviewed_at)',
      )
      .eq('user_id', user.id)
      .eq('is_active', true)
      .maybeSingle(),
  ]);

  const isPlatformAdmin = Boolean(
    !adminResult.error && adminResult.data && adminResult.data.is_active === true,
  );

  let company: AuthenticatedCompany | null = null;
  if (!memberResult.error && memberResult.data && memberResult.data.is_active === true) {
    const rawCompanies = memberResult.data.companies as
      | CompanyRelationRow
      | CompanyRelationRow[]
      | null;
    const companyRow = Array.isArray(rawCompanies) ? rawCompanies[0] : rawCompanies;

    if (companyRow) {
      company = {
        id: companyRow.id,
        cnpj: companyRow.cnpj,
        legalName: companyRow.legal_name,
        tradeName: companyRow.trade_name,
        desiredRole: companyRow.desired_role,
        role: companyRow.role,
        status: companyRow.status,
        stateUf: companyRow.state_uf,
        municipality: companyRow.municipality,
        quarryRegistry: companyRow.quarry_registry,
        rejectionReason: companyRow.rejection_reason,
        suspensionReason: companyRow.suspension_reason,
        memberRole: memberResult.data.member_role,
        approvedAt: companyRow.approved_at,
        suspendedAt: companyRow.suspended_at,
        reviewedAt: companyRow.reviewed_at,
      };
    }
  }

  return {
    user,
    isPlatformAdmin,
    company,
  };
}

export async function requireAuthenticatedContext(
  options: AuthGuardOptions = {},
): Promise<AuthenticatedContext> {
  const { redirectOnDenied = true } = options;
  const context = await getAuthenticatedContext();

  if (!context) {
    if (redirectOnDenied) {
      redirect('/entrar');
    }
    throw new AuthGuardError('UNAUTHENTICATED', 'Sessão autenticada obrigatória.', 401);
  }

  return context;
}

export async function requireApprovedCompany(
  options: AuthGuardOptions = {},
): Promise<AuthenticatedContext & { company: AuthenticatedCompany }> {
  const { redirectOnDenied = true } = options;
  const context = await requireAuthenticatedContext({ redirectOnDenied });

  if (!context.company || context.company.status !== 'approved') {
    if (redirectOnDenied) {
      redirect('/painel');
    }
    throw new AuthGuardError(
      'COMPANY_NOT_APPROVED',
      'Empresa sem aprovação ativa na cadeia produtiva.',
      403,
    );
  }

  return {
    ...context,
    company: context.company,
  };
}

export async function requireApprovedCompanyRole(
  allowedRoles: readonly CompanyRole[],
  options: AuthGuardOptions = {},
): Promise<AuthenticatedContext & { company: AuthenticatedCompany }> {
  const { redirectOnDenied = true } = options;
  const context = await requireApprovedCompany({ redirectOnDenied });

  if (!allowedRoles.includes(context.company.role)) {
    if (redirectOnDenied) {
      redirect('/painel');
    }
    throw new AuthGuardError(
      'FORBIDDEN',
      'Papel da empresa não autorizado para esta operação.',
      403,
    );
  }

  return context;
}

export async function requirePlatformAdmin(
  options: AuthGuardOptions = {},
): Promise<AuthenticatedContext> {
  const { redirectOnDenied = true } = options;
  const context = await requireAuthenticatedContext({ redirectOnDenied });

  if (!context.isPlatformAdmin) {
    if (redirectOnDenied) {
      redirect('/painel');
    }
    throw new AuthGuardError(
      'NOT_ADMIN',
      'Acesso restrito à Autoridade Certificadora Central.',
      403,
    );
  }

  return context;
}
