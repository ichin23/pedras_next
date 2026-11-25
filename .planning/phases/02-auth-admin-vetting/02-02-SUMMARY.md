---
phase: 02-auth-admin-vetting
plan: '02'
subsystem: auth
tags: [supabase-ssr, nextjs-proxy, auth-dal, zod, cnpj, typescript, vitest]

# Dependency graph
requires:
  - phase: 02-auth-admin-vetting
    provides: "SQL migrations 0001–0004 (companies, company_members, platform_admins, chain_events, governance RPCs) and installed @supabase/supabase-js, @supabase/ssr, server-only, and zod packages"
provides:
  - "Strict TypeScript Database schema, enum aliases, and table/RPC signatures matching migrations 0001–0004 (src/types/database.types.ts)"
  - "Separated Supabase clients: env validators (env.ts), browser singleton (client.ts), async cookie-synced server client (server.ts), and server-only service_role client (admin.ts)"
  - "Next.js 16 src/proxy.ts session cookie sync and optimistic getClaims() route guard for /painel and /admin"
  - "Server-only Auth DAL (src/lib/auth/session.ts) enforcing supabase.auth.getUser() and live DB companies.status / platform_admins checks"
  - "Isomorphic Brazilian mod-11 CNPJ validator/formatter (src/lib/validation/cnpj.ts) and Zod v4 governance schemas + pt-BR labels (src/lib/validation/governance.ts)"
  - "Four passing // @vitest-environment node test suites (proxy.test.ts, session.test.ts, cnpj.test.ts, governance.test.ts)"
affects: [02-03, phase-3, phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 14674
  tasks: 2
  commits: 3
  plan_head_before: 25ab3752e956e4495cce338832b209fc35d73090
  plan_head_after: 0ff391954bd7a623a71e748ddb2e47ad119557e9

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Separated Supabase Client Boundary: browser singleton createBrowserClient, async cookies() createServerClient, and server-only service_role createClient"
    - "Next.js 16 Defense-in-Depth Auth: src/proxy.ts syncs @supabase/ssr cookies and checks getClaims() optimistically while src/lib/auth/session.ts enforces live getUser() + DB companies.status / platform_admins"
    - "Zod v4 non-deprecated z.email()/z.uuid() validation paired with Brazilian mod-11 CNPJ normalization and superRefine mandatory justification guards"

key-files:
  created:
    - "src/types/database.types.ts"
    - "src/lib/supabase/env.ts"
    - "src/lib/supabase/client.ts"
    - "src/lib/supabase/server.ts"
    - "src/lib/supabase/admin.ts"
    - "src/proxy.ts"
    - "src/proxy.test.ts"
    - "src/lib/validation/cnpj.ts"
    - "src/lib/validation/cnpj.test.ts"
    - "src/lib/validation/governance.ts"
    - "src/lib/validation/governance.test.ts"
    - "src/lib/auth/session.ts"
    - "src/lib/auth/session.test.ts"
  modified: []

key-decisions:
  - "Guarded module-scoped browser singleton caching behind typeof window !== 'undefined' in src/lib/supabase/client.ts so Next.js Client Component SSR never shares client state across server requests"
  - "Forwarded @supabase/ssr setAll Cache-Control headers onto both pass-through and 307 redirect responses in src/proxy.ts while handling optional headers safely for mocked tests"
  - "Used Zod v4 non-deprecated z.string().trim().toLowerCase().pipe(z.email(...)) and z.uuid(...) pipelines in src/lib/validation/governance.ts"

patterns-established:
  - "All server-side privilege checks go through src/lib/auth/session.ts (getUser() + live DB queries on platform_admins and company_members -> companies), never getSession() or user_metadata"
  - "Every Node-only unit test suite declares // @vitest-environment node at line 1 to stay isolated from Vitest's default jsdom environment"

requirements-completed: [GOV-01, GOV-02, GOV-03, GOV-04, GOV-06]

coverage:
  - id: D1
    description: "Strict TypeScript Database schema types matching PostgreSQL migrations 0001–0004 tables, enums, relationships, and SECURITY DEFINER RPC signatures"
    requirement: GOV-06
    verification:
      - kind: other
        ref: "npm run typecheck && npm run build"
        status: pass
    human_judgment: false
  - id: D2
    description: "Separated browser singleton, async cookie-synced SSR client, and server-only service_role client with runtime window guard"
    requirement: GOV-02
    verification:
      - kind: other
        ref: "npm run typecheck && npm run lint && npm run build"
        status: pass
    human_judgment: false
  - id: D3
    description: "Next.js 16 src/proxy.ts cookie synchronization, optimistic getClaims() redirects for /painel and /admin, and fail-closed error handling"
    requirement: GOV-02
    verification:
      - kind: unit
        ref: "npx vitest run src/proxy.test.ts (6/6 passed)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Server-only Auth DAL (src/lib/auth/session.ts) enforcing getUser(), live companies.status = 'approved', active membership, active platform_admins, and immunity to forged user_metadata"
    requirement: GOV-04
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/auth/session.test.ts (7/7 passed)"
        status: pass
    human_judgment: false
  - id: D5
    description: "Isomorphic Brazilian mod-11 CNPJ validator/formatter and Zod v4 governance schemas enforcing UF/role validation and mandatory reject/suspend reasons"
    requirement: GOV-01
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/validation/cnpj.test.ts src/lib/validation/governance.test.ts (10/10 passed)"
        status: pass
    human_judgment: false

# Metrics
duration: 8 min
completed: 2026-11-25
status: complete
---

# Phase 2 Plan 02: Supabase SSR/Admin Clients, Next.js 16 Proxy, Auth DAL & Validation Contracts Summary

**Implemented strict TypeScript schema types (`database.types.ts`), separated browser/server/`server-only` admin Supabase clients, Next.js 16 `src/proxy.ts` (`getClaims()` + cookie sync), live-DB Auth DAL (`src/lib/auth/session.ts`), mod-11 CNPJ validator, Zod v4 governance schemas, and 4 passing Node-env Vitest suites (23 new tests; 76/76 total passing)**

## Performance

- **Duration:** 8 min
- **Started:** 2026-11-25T18:24:29Z
- **Completed:** 2026-11-25T18:32:30Z
- **Tasks:** 2
- **Files modified:** 13 created files (`src/types/database.types.ts`, `src/lib/supabase/*`, `src/proxy.ts`, `src/proxy.test.ts`, `src/lib/validation/*`, `src/lib/auth/*`)
- **Realized diff size:** 14,674 tokens (58,695 characters across `25ab375..0ff3919`)

## Accomplishments
- Defined `src/types/database.types.ts` with strict `type` definitions (`Database`, `CompanyRole`, `CompanyStatus`, `ChainStage`, `Tables`, `Enums`, `Relationships`, and all `0001`–`0004` RPC signatures) verified against `@supabase/supabase-js@2.119.2` and `@supabase/ssr@0.12.7`.
- Built strictly separated Supabase client modules (`env.ts`, `client.ts` browser singleton, `server.ts` async `cookies()`, and `admin.ts` with `import 'server-only'`) plus Next.js 16 `src/proxy.ts` refreshing `@supabase/ssr` cookies and failing closed via `getClaims()` on `/painel` and `/admin`.
- Followed RED -> GREEN TDD to implement `src/lib/validation/cnpj.ts` (mod-11 check digits, repeated-digit rejection, progressive `XX.XXX.XXX/XXXX-XX` formatting, `cnpjSchema`), `src/lib/validation/governance.ts` (`pt-BR` labels, 27 UFs, Zod v4 `signInSchema`, `companyOnboardingSchema`, `adminReviewCompanySchema`, `adminCompanySuspensionSchema`), and `src/lib/auth/session.ts` (`getAuthenticatedContext`, `requireAuthenticatedContext`, `requireApprovedCompany`, `requirePlatformAdmin`, `AuthGuardError`).

## Task Commits

Each task was committed atomically on branch `gsd/phase-02-auth-admin-vetting`:

1. **Task 1: Create strict database types, separated Supabase SSR/admin clients, Next.js 16 src/proxy.ts, and src/proxy.test.ts** - `98f4343` (`feat`)
2. **Task 2 (TDD RED): Add Node-env tests for CNPJ, governance schemas, and Auth DAL** - `b3c990d` (`test`)
3. **Task 2 (TDD GREEN): Implement CNPJ validator, Zod governance schemas, and Auth DAL** - `0ff3919` (`feat`)

## Files Created/Modified
- `src/types/database.types.ts` - Strict TypeScript `Database` schema (`companies`, `company_members`, `platform_admins`, `chain_events`, enums, relationships, and governance/Damm RPCs)
- `src/lib/supabase/env.ts` - Validated `getSupabasePublicEnv()` and `typeof window !== 'undefined'`-guarded `getSupabaseServiceRoleKey()`
- `src/lib/supabase/client.ts` - Browser-safe module singleton `createBrowserSupabaseClient()`
- `src/lib/supabase/server.ts` - Async `cookies()`-bound `createServerSupabaseClient()`
- `src/lib/supabase/admin.ts` - `server-only` `createAdminSupabaseClient()` with `autoRefreshToken: false` and `persistSession: false`
- `src/proxy.ts` - Next.js 16 `proxy()` session cookie sync, `Cache-Control` header forwarding, and optimistic `getClaims()` route guard for `/painel` and `/admin`
- `src/proxy.test.ts` - 185-line `// @vitest-environment node` test suite (6/6 tests passing)
- `src/lib/validation/cnpj.ts` - Isomorphic mod-11 CNPJ normalizer, validator, progressive formatter, and `cnpjSchema`
- `src/lib/validation/cnpj.test.ts` - 67-line `// @vitest-environment node` test suite (5/5 tests passing)
- `src/lib/validation/governance.ts` - `pt-BR` role/status/event labels, `BRAZILIAN_UFS`, and Zod v4 governance schemas with `superRefine` checks
- `src/lib/validation/governance.test.ts` - 193-line `// @vitest-environment node` test suite (5/5 tests passing)
- `src/lib/auth/session.ts` - `server-only` Auth DAL verifying `auth.getUser()` and live `platform_admins` / `company_members` / `companies` rows
- `src/lib/auth/session.test.ts` - 309-line `// @vitest-environment node` test suite (7/7 tests passing)

## Decisions Made
- Scoped `browserClient` singleton caching in `src/lib/supabase/client.ts` to `typeof window !== 'undefined'` so Client Component SSR on the server never shares a single client across requests while browsers maintain one `navigator.locks` singleton.
- Propagated `@supabase/ssr` `setAll(..., headers)` cache-prevention headers onto both pass-through and `307` redirect responses in `src/proxy.ts`, guarding `if (headers)` for compatibility with simplified test mocks.
- Used non-deprecated Zod v4 `z.string().trim().toLowerCase().pipe(z.email(...))` and `z.uuid(...)` APIs in `src/lib/validation/governance.ts`.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no additional environment variables or external configuration introduced beyond the Supabase variables already documented in `.env.example` during Plan `02-01`.

## Next Phase Readiness
- Strict `Database` types, separated Supabase SSR/admin clients, `src/proxy.ts`, live-DB Auth DAL (`src/lib/auth/session.ts`), and shared `pt-BR` CNPJ/governance Zod contracts are tested and passing, ready for Plan `02-03` (`pt-BR` UI primitives, `/entrar`, `/cadastro-empresa`, `/painel`, and `/admin/empresas` Server Actions and views).

## Self-Check: PASSED
- Verified all 13 created files exist on disk with zero stubs (`TODO`/`FIXME`).
- Verified `// @vitest-environment node` is at line 1 of `src/proxy.test.ts`, `src/lib/validation/cnpj.test.ts`, `src/lib/validation/governance.test.ts`, and `src/lib/auth/session.test.ts`.
- Verified all 3 task commits (`98f4343`, `b3c990d`, `0ff3919`) are ancestors of `HEAD` on `gsd/phase-02-auth-admin-vetting`.
- Verified `npx vitest run src/proxy.test.ts src/lib/auth/session.test.ts src/lib/validation/cnpj.test.ts src/lib/validation/governance.test.ts` (4 files, 23/23 passed), `npm test` (11 files, 76/76 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0 with `ƒ Proxy (Middleware)` detected).

---
*Phase: 02-auth-admin-vetting*
*Completed: 2026-11-25*
