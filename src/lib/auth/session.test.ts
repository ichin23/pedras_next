// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { CompanyRole, CompanyStatus } from '@/types/database.types';

const { mockRedirect, mockCreateServerSupabaseClient } = vi.hoisted(() => ({
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  mockCreateServerSupabaseClient: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  redirect: mockRedirect,
}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: mockCreateServerSupabaseClient,
}));

import {
  AuthGuardError,
  getAuthenticatedContext,
  requireApprovedCompany,
  requireApprovedCompanyRole,
  requireAuthenticatedContext,
  requirePlatformAdmin,
} from './session';

interface MockDbOptions {
  user: User | null;
  userError?: Error | null;
  adminRow?: { user_id: string; is_active: boolean } | null;
  memberRow?: {
    company_id: string;
    member_role: string;
    is_active: boolean;
    companies: {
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
    } | null;
  } | null;
}

function makeFakeUser(overrides: Partial<User> = {}): User {
  return {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'mineradora@pedrasaothome.local',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-11-25T15:00:00Z',
    ...overrides,
  } as User;
}

function makeCompanyRow(
  status: CompanyStatus,
  overrides: Partial<NonNullable<NonNullable<MockDbOptions['memberRow']>['companies']>> = {},
) {
  return {
    id: '10000000-0000-4000-8000-000000000002',
    cnpj: '11222333000181',
    legal_name: 'Mineradora Serra Branca de São Thomé Ltda',
    trade_name: 'Mineradora Serra Branca',
    desired_role: 'mineradora' as CompanyRole,
    role: 'mineradora' as CompanyRole,
    status,
    state_uf: 'MG',
    municipality: 'São Thomé das Letras',
    quarry_registry: 'ANM-MG-830.114/2021',
    rejection_reason: status === 'rejected' ? 'Alvará vencido' : null,
    suspension_reason: status === 'suspended' ? 'Auditoria pendente' : null,
    approved_at: status === 'approved' || status === 'suspended' ? '2026-11-25T16:00:00Z' : null,
    suspended_at: status === 'suspended' ? '2026-11-25T17:00:00Z' : null,
    reviewed_at: status === 'pending' ? null : '2026-11-25T16:00:00Z',
    ...overrides,
  };
}

function setupMockSupabase(options: MockDbOptions) {
  const mockGetUser = vi.fn().mockResolvedValue({
    data: { user: options.user },
    error: options.userError ?? null,
  });
  const mockGetSession = vi.fn();

  const mockFrom = vi.fn((table: string) => {
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      maybeSingle: vi.fn(async () => {
        if (table === 'platform_admins') {
          return { data: options.adminRow ?? null, error: null };
        }
        if (table === 'company_members') {
          return { data: options.memberRow ?? null, error: null };
        }
        throw new Error(`Unexpected table query: ${table}`);
      }),
    };
    return chain;
  });

  mockCreateServerSupabaseClient.mockResolvedValue({
    auth: {
      getUser: mockGetUser,
      getSession: mockGetSession,
    },
    from: mockFrom,
  });

  return { mockGetUser, mockGetSession, mockFrom };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Server Auth DAL (src/lib/auth/session.ts)', () => {
  it('calls auth.getUser() (never getSession()) and returns null when unauthenticated', async () => {
    const { mockGetUser, mockGetSession, mockFrom } = setupMockSupabase({ user: null });

    const ctx = await getAuthenticatedContext();
    expect(ctx).toBeNull();
    expect(mockGetUser).toHaveBeenCalledTimes(1);
    expect(mockGetSession).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('ignores forged user_metadata and app_metadata claims in favor of live PostgreSQL rows', async () => {
    const spoofedUser = makeFakeUser({
      user_metadata: {
        role: 'admin',
        is_platform_admin: true,
        company_status: 'approved',
        company_role: 'mineradora',
      },
      app_metadata: {
        role: 'admin',
        company_status: 'approved',
      },
    });

    setupMockSupabase({
      user: spoofedUser,
      adminRow: null,
      memberRow: {
        company_id: '10000000-0000-4000-8000-000000000002',
        member_role: 'owner',
        is_active: true,
        companies: makeCompanyRow('pending'),
      },
    });

    const ctx = await getAuthenticatedContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.isPlatformAdmin).toBe(false);
    expect(ctx?.company?.status).toBe('pending');

    await expect(
      requirePlatformAdmin({ redirectOnDenied: false }),
    ).rejects.toMatchObject({
      name: 'AuthGuardError',
      code: 'NOT_ADMIN',
      status: 403,
    });

    await expect(
      requireApprovedCompany({ redirectOnDenied: false }),
    ).rejects.toMatchObject({
      name: 'AuthGuardError',
      code: 'COMPANY_NOT_APPROVED',
      status: 403,
    });
  });

  it('rejects pending, rejected, and suspended companies in requireApprovedCompany()', async () => {
    for (const status of ['pending', 'rejected', 'suspended'] as const) {
      setupMockSupabase({
        user: makeFakeUser(),
        adminRow: null,
        memberRow: {
          company_id: '10000000-0000-4000-8000-000000000002',
          member_role: 'owner',
          is_active: true,
          companies: makeCompanyRow(status),
        },
      });

      await expect(
        requireApprovedCompany({ redirectOnDenied: false }),
      ).rejects.toBeInstanceOf(AuthGuardError);

      await expect(requireApprovedCompany()).rejects.toThrow('NEXT_REDIRECT:/painel');
      expect(mockRedirect).toHaveBeenCalledWith('/painel');
    }
  });

  it('rejects inactive company membership even if the company row is approved', async () => {
    setupMockSupabase({
      user: makeFakeUser(),
      adminRow: null,
      memberRow: {
        company_id: '10000000-0000-4000-8000-000000000002',
        member_role: 'operator',
        is_active: false,
        companies: makeCompanyRow('approved'),
      },
    });

    const ctx = await getAuthenticatedContext();
    expect(ctx?.company).toBeNull();

    await expect(
      requireApprovedCompany({ redirectOnDenied: false }),
    ).rejects.toMatchObject({
      code: 'COMPANY_NOT_APPROVED',
      status: 403,
    });
  });

  it('permits approved company with active membership in requireApprovedCompany()', async () => {
    setupMockSupabase({
      user: makeFakeUser(),
      adminRow: null,
      memberRow: {
        company_id: '10000000-0000-4000-8000-000000000002',
        member_role: 'owner',
        is_active: true,
        companies: makeCompanyRow('approved'),
      },
    });

    const approved = await requireApprovedCompany({ redirectOnDenied: false });
    expect(approved.isPlatformAdmin).toBe(false);
    expect(approved.company).toMatchObject({
      id: '10000000-0000-4000-8000-000000000002',
      cnpj: '11222333000181',
      role: 'mineradora',
      status: 'approved',
      memberRole: 'owner',
    });
  });

  it('permits only active platform_admins rows in requirePlatformAdmin()', async () => {
    // Inactive admin row must be denied
    setupMockSupabase({
      user: makeFakeUser({ id: '00000000-0000-4000-8000-000000000001' }),
      adminRow: {
        user_id: '00000000-0000-4000-8000-000000000001',
        is_active: false,
      },
      memberRow: null,
    });

    await expect(
      requirePlatformAdmin({ redirectOnDenied: false }),
    ).rejects.toMatchObject({
      code: 'NOT_ADMIN',
      status: 403,
    });
    await expect(requirePlatformAdmin()).rejects.toThrow('NEXT_REDIRECT:/painel');

    // Active admin row must succeed
    setupMockSupabase({
      user: makeFakeUser({
        id: '00000000-0000-4000-8000-000000000001',
        email: 'admin@pedrasaothome.local',
      }),
      adminRow: {
        user_id: '00000000-0000-4000-8000-000000000001',
        is_active: true,
      },
      memberRow: null,
    });

    const adminCtx = await requirePlatformAdmin({ redirectOnDenied: false });
    expect(adminCtx.isPlatformAdmin).toBe(true);
    expect(adminCtx.company).toBeNull();
  });

  it('redirects unauthenticated callers to /entrar by default or throws 401 when redirectOnDenied is false', async () => {
    setupMockSupabase({ user: null });

    await expect(requireAuthenticatedContext()).rejects.toThrow('NEXT_REDIRECT:/entrar');
    await expect(requireApprovedCompany()).rejects.toThrow('NEXT_REDIRECT:/entrar');
    await expect(requirePlatformAdmin()).rejects.toThrow('NEXT_REDIRECT:/entrar');

    await expect(
      requireAuthenticatedContext({ redirectOnDenied: false }),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      status: 401,
    });
  });

  it('enforces allowedRoles in requireApprovedCompanyRole() with FORBIDDEN 403 or /painel redirect', async () => {
    setupMockSupabase({
      user: makeFakeUser({ email: 'serraria@pedrasaothome.local' }),
      adminRow: null,
      memberRow: {
        company_id: '10000000-0000-4000-8000-000000000003',
        member_role: 'owner',
        is_active: true,
        companies: makeCompanyRow('approved', {
          id: '10000000-0000-4000-8000-000000000003',
          role: 'beneficiamento',
          desired_role: 'beneficiamento',
        }),
      },
    });

    const allowed = await requireApprovedCompanyRole(['beneficiamento'], {
      redirectOnDenied: false,
    });
    expect(allowed.company.role).toBe('beneficiamento');
    expect(mockRedirect).not.toHaveBeenCalled();

    for (const disallowedRole of ['mineradora', 'loja'] as const) {
      vi.clearAllMocks();
      setupMockSupabase({
        user: makeFakeUser(),
        adminRow: null,
        memberRow: {
          company_id: '10000000-0000-4000-8000-000000000002',
          member_role: 'owner',
          is_active: true,
          companies: makeCompanyRow('approved', {
            role: disallowedRole,
            desired_role: disallowedRole,
          }),
        },
      });

      await expect(
        requireApprovedCompanyRole(['beneficiamento'], { redirectOnDenied: false }),
      ).rejects.toMatchObject({
        name: 'AuthGuardError',
        code: 'FORBIDDEN',
        status: 403,
      });

      await expect(requireApprovedCompanyRole(['beneficiamento'])).rejects.toThrow(
        'NEXT_REDIRECT:/painel',
      );
      expect(mockRedirect).toHaveBeenCalledWith('/painel');
    }
  });
});
