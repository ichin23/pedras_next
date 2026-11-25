---
phase: 02-auth-admin-vetting
plan: '03'
subsystem: ui
tags: [nextjs-app-router, server-actions, tailwind-v4, sonner, vitest, rtl, supabase-ssr, pt-br]

# Dependency graph
requires:
  - phase: 02-auth-admin-vetting
    provides: "SQL governance RPCs (0001–0004), separated Supabase SSR/admin clients, src/proxy.ts, live-DB Auth DAL (src/lib/auth/session.ts), mod-11 CNPJ formatter/validator, and Zod v4 governance schemas"
provides:
  - "Institutional certification pt-BR Tailwind v4 design system, accessible primitives (src/components/ui/primitives.tsx), SiteHeader, Sonner Toaster, and dynamic landing entry (src/app/page.tsx)"
  - "Auth & onboarding Server Actions (src/app/(auth)/actions.ts), Suspense-wrapped /entrar sign-in page, single-form + verified-session retry /cadastro-empresa page, and live-DB /painel status gate"
  - "Central Admin /admin/empresas vetting & suspension console (AdminCompaniesConsole.tsx, page.tsx, actions.ts) enforcing immutable assigned roles, mandatory written reject/suspend reasons, reactivation, and immutable chain_events audit log"
  - "Passing Node-env and RTL Vitest suites covering auth/onboarding actions (9 tests), admin actions (4 tests), and AdminCompaniesConsole UI/bundle isolation (6 tests)"
affects: [phase-3, phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 36398
  tasks: 3
  commits: 3
  plan_head_before: 8010cc073e5087b73bf699c1913cd56275f406c5
  plan_head_after: 2569002300783e0062467ab5f43a36b970dc1c42

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Institutional Certification UI System: warm stone neutrals (#f7f6f2), deep mineral emerald trust accents (#065f46), semantic status badges, >=44px touch targets, and client-safe primitives isolated from Node/server-only modules"
    - "Two-Branch Onboarding Server Action: submitCompanyOnboardingAction checks getAuthenticatedContext() first so already-authenticated !ctx.company && !ctx.isPlatformAdmin sessions complete/retry submit_company_onboarding directly without re-calling signUp()"
    - "Deterministic pt-BR Timestamp Formatting: Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }) pinned across Server and Client Components to avoid SSR/browser hydration mismatches"

key-files:
  created:
    - "src/components/ui/primitives.tsx"
    - "src/app/(auth)/actions.ts"
    - "src/app/(auth)/entrar/page.tsx"
    - "src/app/(auth)/cadastro-empresa/page.tsx"
    - "src/app/painel/page.tsx"
    - "src/app/admin/empresas/actions.ts"
    - "src/components/admin/AdminCompaniesConsole.tsx"
    - "src/app/admin/empresas/page.tsx"
    - "src/app/(auth)/actions.test.ts"
    - "src/app/admin/empresas/actions.test.ts"
    - "src/components/admin/AdminCompaniesConsole.test.tsx"
  modified:
    - "src/app/globals.css"
    - "src/app/layout.tsx"
    - "src/app/page.tsx"

key-decisions:
  - "Extracted companyDetailsSchema fields via companyOnboardingSchema.shape instead of .pick() to stay compatible with Zod v4 refined schemas during verified-session company completion/retry"
  - "Retained controlled company form state in /cadastro-empresa across Server Action round-trips so duplicate CNPJ retries preserve user-entered company details when transitioning to authenticatedWithoutCompany mode"
  - "Kept reject and suspend modal submit buttons active while enforcing trimmed >=5-character validation before invoking Server Actions so inline pt-BR role='alert' feedback renders immediately on invalid attempts"

patterns-established:
  - "Every mutating Server Action under src/app/(auth)/actions.ts and src/app/admin/empresas/actions.ts verifies live DB session/role via getAuthenticatedContext() or requirePlatformAdmin({ redirectOnDenied: false }) before validating input or invoking PostgreSQL RPCs"
  - "Client components and primitives are verified by Vitest source assertions to exclude node:, server-only, @/lib/supabase/server, and @/lib/supabase/admin imports"

requirements-completed: [GOV-01, GOV-02, GOV-03, GOV-04, GOV-06]

coverage:
  - id: D1
    description: "Institutional certification pt-BR UI primitives, warm stone/mineral emerald palette, SiteHeader navigation, Sonner Toaster, and force-dynamic landing entry preserving /spike/ocr"
    requirement: GOV-01
    verification:
      - kind: other
        ref: "npm run typecheck && npm run lint && npm run build (exit 0)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Single-form /cadastro-empresa, Suspense-wrapped /entrar, verified-session retry without re-signup, and live-DB /painel gate (pending, rejected, suspended, approved)"
    requirement: GOV-02
    verification:
      - kind: unit
        ref: "npx vitest run src/app/(auth)/actions.test.ts (9/9 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Central Admin /admin/empresas vetting, immutable role assignment, mandatory-reason reject/suspend modals, reactivation, and immutable chain_events governance log"
    requirement: GOV-03
    verification:
      - kind: unit
        ref: "npx vitest run src/app/admin/empresas/actions.test.ts (4/4 passed)"
        status: pass
      - kind: automated_ui
        ref: "npx vitest run src/components/admin/AdminCompaniesConsole.test.tsx (6/6 passed)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Live DB status blocking and end-to-end interactive flows against a running local/cloud Supabase instance"
    requirement: GOV-04
    verification:
      - kind: other
        ref: "npm test (14 files, 95/95 passed) && npm run build (exit 0)"
        status: pass
    human_judgment: true
    rationale: "Mocked Server Action, Auth DAL, and RTL tests pass across all 95 assertions, while live interactive sign-up/vetting/suspension against GoTrue + PostgreSQL awaits a running Supabase stack with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY configured."

# Metrics
duration: 7 min
completed: 2026-11-25
status: complete
---

# Phase 2 Plan 03: Institutional pt-BR UI, Onboarding/Painel Gate & Central Admin Vetting Console Summary

**Built the warm stone and mineral emerald `pt-BR` certification UI system (`primitives.tsx`, `SiteHeader`, `Sonner`), single-form `/cadastro-empresa` with verified-session retry, `/entrar`, live-DB `/painel` gating (`pending`/`rejected`/`suspended`/`approved`), and `/admin/empresas` Central Admin vetting/suspension console backed by 19 new Vitest/RTL tests (95/95 total passing)**

## Performance

- **Duration:** 7 min
- **Started:** 2026-11-25T20:49:05Z
- **Completed:** 2026-11-25T20:55:43Z
- **Tasks:** 3
- **Files modified:** 14 tracked files (11 created, 3 modified)
- **Realized diff size:** 36,398 tokens (`145,593` diff chars/4 across `8010cc07..25690023`)

## Accomplishments
- Created accessible Tailwind v4 certification primitives (`Button`, `Card`, `Badge`, `Field`, `Input`, `Select`, `Textarea`, `Modal`, `SiteHeader`) in `src/components/ui/primitives.tsx` (427 lines), updated `src/app/globals.css` with warm stone (`#f7f6f2`) and deep mineral emerald (`#065f46`) tokens, added `SiteHeader` and Sonner `Toaster` in `src/app/layout.tsx`, and upgraded `src/app/page.tsx` (`force-dynamic`) with portal action cards while preserving the conditional `/spike/ocr` workbench banner.
- Built `src/app/(auth)/actions.ts` (`signInAction`, `signOutAction`, `getOnboardingSessionStatusAction`, `submitCompanyOnboardingAction`), `Suspense`-wrapped `/entrar`, single-form + verified-session retry `/cadastro-empresa`, and live-DB `/painel` gating rendering `Aguardando aprovação`, `Cadastro recusado` (`rejection_reason`), `Empresa suspensa` (`suspension_reason`), and `Empresa aprovada` capabilities plus `America/Sao_Paulo`-formatted `chain_events`.
- Built `/admin/empresas` (`page.tsx`, `actions.ts`, `AdminCompaniesConsole.tsx` at 744 lines) enforcing `requirePlatformAdmin()`, filter tabs (`Pendentes`, `Aprovadas`, `Suspensas`, `Recusadas`, `Todas`), immutable assigned role selection on approval, mandatory `>=5`-char written justifications for rejection and suspension, reactivation, and the immutable `chain_events` governance audit log, verified across `actions.test.ts` (Node) and `AdminCompaniesConsole.test.tsx` (RTL + bundle isolation).

## Task Commits

Each task was committed atomically on branch `gsd/phase-02-auth-admin-vetting`:

1. **Task 1: Build institutional pt-BR certification primitives, SiteHeader, warm stone/emerald palette, root layout, and landing entry** - `dac8777` (`feat`)
2. **Task 2: Implement auth/onboarding Server Actions, /entrar, /cadastro-empresa, /painel live status gate, and actions.test.ts** - `978469b` (`feat`)
3. **Task 3: Build Central Admin /admin/empresas vetting & suspension console, Server Actions, and Node + RTL test suites** - `2569002` (`feat`)

## Files Created/Modified
- `src/components/ui/primitives.tsx` - Client-safe accessible UI primitives (`Button`, `Card`, `Badge`, `Field`, `Input`, `Select`, `Textarea`, `Modal`, `SiteHeader`) with zero server/Node imports
- `src/app/globals.css` - Institutional warm stone, mineral emerald, amber, and crimson semantic CSS variables and `focus-visible` styling
- `src/app/layout.tsx` - `pt-BR` root layout rendering `SiteHeader` and Sonner `Toaster`
- `src/app/page.tsx` - `force-dynamic` institutional landing entry linking to `/cadastro-empresa`, `/entrar`, `/painel`, `/admin/empresas`, and env-gated `/spike/ocr`
- `src/app/(auth)/actions.ts` - `signInAction`, `signOutAction` (`scope: 'local'`), `getOnboardingSessionStatusAction`, and `submitCompanyOnboardingAction` with verified-session completion/retry and open-redirect protection
- `src/app/(auth)/entrar/page.tsx` - `pt-BR` sign-in page with `<Suspense>`-wrapped `useSearchParams()` and `useActionState` feedback
- `src/app/(auth)/cadastro-empresa/page.tsx` - Single-form `pt-BR` onboarding form with live `formatCnpj` masking, 27-UF selector, desired chain role selector, and verified-session credential-free retry
- `src/app/painel/page.tsx` - Dynamic Server Component verifying live DB state via `requireAuthenticatedContext()` and displaying `pending`, `rejected`, `suspended`, and `approved` company views + `chain_events`
- `src/app/admin/empresas/actions.ts` - `reviewCompanyAction` and `toggleCompanySuspensionAction` guarded by `requirePlatformAdmin({ redirectOnDenied: false })`
- `src/components/admin/AdminCompaniesConsole.tsx` - Client-only Central Admin vetting, immutable role assignment, mandatory-reason reject/suspend modals, reactivation, and `chain_events` audit log
- `src/app/admin/empresas/page.tsx` - `force-dynamic` Server Component guarded by `requirePlatformAdmin()`
- `src/app/(auth)/actions.test.ts` - 9 Node-env Vitest tests covering sign-in, safe `next` validation, local sign-out, session status mapping, fresh onboarding, verified-session retry, and existing company/admin guards
- `src/app/admin/empresas/actions.test.ts` - 4 Node-env Vitest tests verifying admin guard denial, immutable role approval, and mandatory reject/suspend reason validation
- `src/components/admin/AdminCompaniesConsole.test.tsx` - 6 RTL Vitest tests verifying status tabs, role approval, mandatory reject/suspend modal validation, reactivation, `chain_events` rendering, and client bundle isolation

## Decisions Made
- Constructed `companyDetailsSchema` inline from `companyOnboardingSchema.shape` rather than `.pick()` because Zod v4 rejects `.pick()` on refined schemas.
- Preserved user-entered company fields via controlled React state in `/cadastro-empresa` so an already-authenticated user retrying a duplicate CNPJ keeps all entered company data intact while credential inputs are hidden.
- Validated trimmed `>=5`-character reasons inside reject/suspend modal submission handlers in `AdminCompaniesConsole.tsx` (in addition to Zod and SQL checks) so invalid submissions immediately display accessible `role="alert"` messages without silently failing.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- Initial run of `src/app/admin/empresas/actions.test.ts` hit `server-only` resolution because `AuthGuardError` was imported before `vi.mock('server-only', () => ({}))` and `vi.mock('@/lib/auth/session', ...)`, and initial `AdminCompaniesConsole.test.tsx` text lookup matched both the company card heading and the `chain_events` log entry; both test files were adjusted immediately (`actions.test.ts` mock hoisting order and `data-testid` scoping in `AdminCompaniesConsole.test.tsx`) and passed cleanly.

## User Setup Required

None - no additional environment variables beyond the Supabase keys already documented in `.env.example` during Plan `02-01`.

## Next Phase Readiness
- Phase 2 UI, Server Actions, Auth DAL, `src/proxy.ts`, and PostgreSQL migrations `0001`–`0004` are complete and verified (`npm test` 14 files / 95 tests passing, `npm run typecheck`, `npm run lint`, and `npm run build` all passing), ready for central Phase 2 verification and Phase 3 (`Mineradora` Damm minting + mandatory `Mineradora -> Beneficiamento` custody handoff).

## Self-Check: PASSED
- Verified all 14 created/modified files exist on disk with zero stubs or placeholders.
- Verified `// @vitest-environment node` is at line 1 of `src/app/(auth)/actions.test.ts` and `src/app/admin/empresas/actions.test.ts`.
- Verified all 3 task commits (`dac8777`, `978469b`, `2569002`) are ancestors of `HEAD` on `gsd/phase-02-auth-admin-vetting`.
- Verified `npm test` (14 files, 95/95 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0 with `/`, `/entrar`, `/cadastro-empresa`, `/painel`, `/admin/empresas`, and `/spike/ocr`).

---
*Phase: 02-auth-admin-vetting*
*Completed: 2026-11-25*
