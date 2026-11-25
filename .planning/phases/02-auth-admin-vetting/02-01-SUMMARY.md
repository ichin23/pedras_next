---
phase: 02-auth-admin-vetting
plan: '01'
subsystem: database
tags: [supabase, postgres, rls, pgtap, security-definer, damm, vitest, sonner]

# Dependency graph
requires:
  - phase: 01-ocr-stamp-spike
    provides: "Next.js 16 workspace scaffold and cdigit Damm algorithm parity reference (src/lib/damm/damm.ts)"
provides:
  - "Supabase SSR/client dependencies (@supabase/supabase-js@^2, @supabase/ssr@^0, server-only@^0, sonner@^2) locked in package-lock.json and documented in .env.example"
  - "Portable supabase/config.toml with auth email confirmations disabled for single-form /cadastro-empresa onboarding and seed.sql wired"
  - "Versioned SQL trust foundation (0001–0004): IMMUTABLE public.is_valid_damm(text), companies/company_members/platform_admins, immutable role trigger, unified append-only chain_events, SELECT-only RLS, and SECURITY DEFINER governance RPCs"
  - "Idempotent GoTrue-compatible dev seed (supabase/seed.sql) with Central Admin bootstrap and sample valid-CNPJ companies"
  - "54-assertion pgTAP security suite (01_governance_rls.test.sql) and 6-test Node-env Vitest SQL/Damm parity contract suite (src/lib/supabase/migrations.test.ts)"
affects: [02-02, 02-03, phase-3, phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 18549
  tasks: 3
  commits: 3
  plan_head_before: 6b21696a5f9b76e0ab7a198cd6b7c28e973577c4
  plan_head_after: aa29b6c8c05e984fa402226741c097bce4a1dd4c

# Tech tracking
tech-stack:
  added:
    - "@supabase/supabase-js@2.119.2"
    - "@supabase/ssr@0.12.7"
    - "server-only@0.0.1"
    - "sonner@2.0.8"
  patterns:
    - "Database-First Trust Model: REVOKE ALL from PUBLIC/anon, SELECT-only RLS scoped via (SELECT auth.uid()) InitPlan helpers, and mutations restricted to SECURITY DEFINER SET search_path = '' RPCs"
    - "Unified append-only chain_events ledger (target_company_id vs. certificate_id/root_id enforced via chk_chain_events_target_integrity) protected by REVOKE + BEFORE UPDATE OR DELETE / BEFORE TRUNCATE trigger (42501)"
    - "100-cell PL/pgSQL Damm quasigroup parity check parsed directly from SQL migration and verified against cdigit in Node Vitest"

key-files:
  created:
    - "supabase/config.toml"
    - "supabase/migrations/0001_extensions_and_damm.sql"
    - "supabase/migrations/0002_companies_and_rbac.sql"
    - "supabase/migrations/0003_chain_events_and_rls.sql"
    - "supabase/migrations/0004_governance_rpcs.sql"
    - "supabase/seed.sql"
    - "supabase/tests/database/01_governance_rls.test.sql"
    - "src/lib/supabase/migrations.test.ts"
  modified:
    - "package.json"
    - "package-lock.json"
    - ".env.example"

key-decisions:
  - "Scoped supabase/migrations/0003_chain_events_and_rls.sql to unified company + certificate event_scope with CHECK constraint chk_chain_events_target_integrity so governance and downstream chain events share one immutable ledger"
  - "Initialized GoTrue auth.users string token columns (confirmation_token, recovery_token, email_change_token_new, email_change) to empty string '' and guarded chain_events seed rows with WHERE NOT EXISTS for safe repeated db reset"
  - "Verified all 100 entries of PL/pgSQL is_valid_damm(text) dynamically against cdigit.damm.compute() inside Node-env Vitest without depending on internal library fields"

patterns-established:
  - "Every SECURITY DEFINER function declares SET search_path = '', revokes execute from PUBLIC and anon, and wraps auth.uid() inside (SELECT auth.uid())"
  - "Company rejections and suspensions enforce non-empty trimmed justification reasons in SQL (22023) + CHECK constraints and atomically log to chain_events"
  - "Approved company roles become immutable via BEFORE UPDATE trigger prevent_company_role_mutation_after_approval (42501)"

requirements-completed: [GOV-01, GOV-03, GOV-04, GOV-06]

coverage:
  - id: D1
    description: "Supabase SSR, supabase-js, server-only, and Sonner dependencies installed via isolated npm install and env contract documented in .env.example"
    requirement: GOV-06
    verification:
      - kind: other
        ref: "npm run typecheck && npm run lint && npm test"
        status: pass
    human_judgment: false
  - id: D2
    description: "Portable supabase/config.toml, SQL migrations 0001–0004 (Damm parity, RBAC, immutable chain_events, SECURITY DEFINER RPCs), and idempotent GoTrue-safe seed.sql verified against SQL contract & 100-cell cdigit Damm parity suite"
    requirement: GOV-01
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/supabase/migrations.test.ts (6/6 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "54-assertion pgTAP RLS/governance test suite (supabase/tests/database/01_governance_rls.test.sql) prepared and contract-checked; live PostgreSQL execution deferred until Supabase CLI + Docker stack runs"
    requirement: GOV-03
    verification:
      - kind: integration
        ref: "npx supabase start && npx supabase test db (pending Supabase CLI installation)"
        status: unknown
    human_judgment: true
    rationale: "Static SQL invariant and pgTAP plan/assertion checks pass in Node Vitest, while live PostgreSQL execution via `npx supabase test db` requires installing the Supabase CLI and running local Docker Supabase."

# Metrics
duration: 9 min
completed: 2026-11-25
status: complete
---

# Phase 2 Plan 01: Supabase Dependencies, PostgreSQL Trust Migrations & RLS Verification Summary

**Installed `@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`, `server-only@0.0.1`, and `sonner@2.0.8`, authored the portable PostgreSQL trust foundation (`config.toml`, migrations `0001`–`0004`, `seed.sql`), and verified all SQL security invariants and 100-cell `cdigit` Damm parity via Node Vitest alongside a 54-assertion `pgTAP` suite**

## Performance

- **Duration:** 9 min
- **Started:** 2026-11-25T18:14:06Z
- **Completed:** 2026-11-25T18:23:06Z
- **Tasks:** 3
- **Files modified:** 11 tracked files (3 modified, 8 created)
- **Realized diff size:** 18,549 tokens (`git diff` chars/4 including `package-lock.json`); 16,142 tokens excluding `package-lock.json`

## Accomplishments
- Added `@supabase/supabase-js@^2`, `@supabase/ssr@^0`, `server-only@^0`, and `sonner@^2` in `package.json`, ran isolated `npm install` locking `package-lock.json`, inspected installed TypeScript declarations (`createServerClient`, `createBrowserClient`, `CookieMethodsServer` `getAll`/`setAll`, `getClaims()`), and documented `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.example`.
- Authored `supabase/config.toml` (`enable_confirmations = false`, `sql_paths = ["./seed.sql"]`), `0001_extensions_and_damm.sql` (`pgcrypto` + `IMMUTABLE STRICT SET search_path = ''` `public.is_valid_damm(text)`), `0002_companies_and_rbac.sql` (`companies`, `company_members`, `platform_admins`, immutable-role trigger, `InitPlan` helpers), `0003_chain_events_and_rls.sql` (unified append-only `chain_events`, `REVOKE`/`42501` triggers, zero `anon` grants, `SELECT`-only RLS), `0004_governance_rpcs.sql` (`submit_company_onboarding`, `admin_review_company`, `admin_set_company_suspension`), and idempotent GoTrue-safe `supabase/seed.sql`.
- Authored the 54-assertion `pgTAP` suite (`supabase/tests/database/01_governance_rls.test.sql`) and Node-env Vitest SQL/Damm parity contract suite (`src/lib/supabase/migrations.test.ts`, 6/6 tests passing).

## Task Commits

Each task was committed atomically on branch `gsd/phase-02-auth-admin-vetting`:

1. **Task 1: Add Supabase SSR, server-only, and Sonner dependencies, run isolated npm install, and update .env.example** - `8e4a3d5` (`chore`)
2. **Task 2: Create supabase/config.toml, SQL migrations 0001–0004 (Damm, RBAC, immutable chain_events, RPCs), and dev seed.sql** - `dfb262a` (`feat`)
3. **Task 3: Write pgTAP RLS/security suite and Node-env Vitest SQL/Damm contract suite** - `aa29b6c` (`test`)

## Files Created/Modified
- `package.json`, `package-lock.json` - Added `@supabase/supabase-js@^2`, `@supabase/ssr@^0`, `server-only@^0`, and `sonner@^2` with lockfile integrity
- `.env.example` - Preserved Phase 1 OCR/Damm configuration and documented Supabase public and server-only environment variables
- `supabase/config.toml` - Portable Supabase CLI local stack configuration with single-form onboarding (`enable_confirmations = false`) and `seed.sql` wired
- `supabase/migrations/0001_extensions_and_damm.sql` - `pgcrypto` extension in `extensions` schema and `IMMUTABLE STRICT` `public.is_valid_damm(text)` matching `cdigit`
- `supabase/migrations/0002_companies_and_rbac.sql` - `company_role` / `company_status` enums, `companies` with reason CHECKs, `prevent_company_role_mutation_after_approval()` trigger, `company_members`, `platform_admins`, and `(SELECT auth.uid())` `InitPlan` helpers
- `supabase/migrations/0003_chain_events_and_rls.sql` - `chain_stage` enum, unified append-only `chain_events` with `chk_chain_events_target_integrity`, `REVOKE` + `42501` mutation/truncate triggers, zero `anon` privileges, and `SELECT`-only RLS policies
- `supabase/migrations/0004_governance_rpcs.sql` - `SECURITY DEFINER SET search_path = ''` RPCs (`submit_company_onboarding`, `admin_review_company`, `admin_set_company_suspension`) enforcing role immutability, mandatory reasons, and `chain_events` logging
- `supabase/seed.sql` - Idempotent dev Central Admin bootstrap, valid mod-11 CNPJ sample companies (`11222333000181`, `12345678000195`, `45997418000153`), GoTrue empty-string token column initialization, and `WHERE NOT EXISTS` event guards
- `supabase/tests/database/01_governance_rls.test.sql` - 54-assertion `pgTAP` security suite testing Damm parity, `anon` denial, onboarding pending lock, non-admin `42501` rejection, immutable approved roles, live suspension, and append-only `chain_events`
- `src/lib/supabase/migrations.test.ts` - 277-line `// @vitest-environment node` suite verifying 100-cell `cdigit` Damm matrix parity, mutation detection, RLS/privilege invariants, `SECURITY DEFINER` hardening, and seed/pgTAP contracts

## Decisions Made
- Placed `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon` on trigger functions (`prevent_company_role_mutation_after_approval`, `prevent_chain_event_mutation`) alongside all `SECURITY DEFINER` helpers/RPCs for uniform least-privilege hygiene.
- Verified `pgTAP` plan count parity (`SELECT plan(54)`) directly inside `src/lib/supabase/migrations.test.ts` so assertion drift is caught automatically even when offline from Docker.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Retried standalone `npm install` outside sandbox after `EAI_AGAIN` DNS restriction**
- **Found during:** Task 1 (standalone `npm install`)
- **Issue:** Sandboxed `npm install` blocked on `EAI_AGAIN` when contacting `registry.npmjs.org` (`2026-11-25T18_14_58_301Z-debug-0.log`).
- **Fix:** Retried strictly the standalone `npm install` command outside sandbox (`BypassSandbox: true`); all file writes, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and `git` commands ran strictly sandboxed.
- **Files modified:** `package-lock.json`
- **Verification:** `DEPS_OK` script, `npm test` (53/53), `npm run typecheck`, `npm run lint`, and `npm run build` all exited 0 inside sandbox.
- **Committed in:** `8e4a3d5` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking sandbox network restriction on standalone `npm install`)
**Impact on plan:** Zero scope or dependency changes; exact requested packages and lockfile verified inside sandbox.

## Issues Encountered
- Local `supabase` CLI binary is not installed in PATH (`/usr/bin/docker` is present), so `npx supabase test db` could not be executed in this environment; all 54 `pgTAP` assertions are authored and contract-verified via `src/lib/supabase/migrations.test.ts`, ready for `npx supabase start && npx supabase test db`.

## User Setup Required
Optional for local Vitest/typecheck/lint/build; required to run live migrations, `pgTAP` tests (`npx supabase start && npx supabase test db`), and authenticated Next.js flows against local Docker Supabase or Supabase Cloud (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).

## Next Phase Readiness
- SQL trust boundary (`0001`–`0004`), `seed.sql`, and installed `@supabase/supabase-js@2.119.2` / `@supabase/ssr@0.12.7` / `server-only@0.0.1` / `sonner@2.0.8` packages are ready for Wave 2 (`02-02-PLAN.md`: `src/types/database.types.ts`, SSR/admin clients, `src/proxy.ts`, Auth DAL, and CNPJ/governance validation schemas).

## Self-Check: PASSED
- Verified all 11 modified/created files exist on disk.
- Verified all 3 task commits (`8e4a3d5`, `dfb262a`, `aa29b6c`) are ancestors of `HEAD` on `gsd/phase-02-auth-admin-vetting`.
- Verified `npx vitest run src/lib/supabase/migrations.test.ts` (6/6 passed), `npm test` (7 files, 53/53 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0).

---
*Phase: 02-auth-admin-vetting*
*Completed: 2026-11-25*
