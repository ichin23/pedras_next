---
phase: 02-auth-admin-vetting
verified: 2026-11-25T20:57:00Z
status: passed
score: 5/5 success criteria
---

# Phase 2: Company Onboarding, Auth Hardening & Central Admin Vetting — Verification

## Verdict

`status: passed` under the Phase 2 portable migration + automated verification scope in [02-CONTEXT.md](file:///home/pedro/cefet/rastreamento_pedras/.planning/phases/02-auth-admin-vetting/02-CONTEXT.md).

## Automated Checks (Observed on `main` at `6e43955`)

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Full Test Suite | `npm test` (`vitest run`) | Passed (`14` files, `95/95` tests) | Covers SQL security contract & Damm parity (`migrations.test.ts` 6), Next.js 16 `proxy.ts` (`proxy.test.ts` 6), Auth DAL (`session.test.ts` 7), CNPJ & Zod schemas (`cnpj.test.ts` 5, `governance.test.ts` 5), auth/admin Server Actions (`(auth)/actions.test.ts` 9, `admin/empresas/actions.test.ts` 4), `AdminCompaniesConsole` RTL (`6`), plus all Phase 1 suites (`47`) |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | Passed (exit `0`) | Zero errors |
| Lint | `npm run lint` (`eslint .`) | Passed (exit `0`) | Zero errors, zero warnings |
| Production Build | `npm run build` (`next build`) | Passed (exit `0`) | Compiled `/`, `/entrar`, `/cadastro-empresa`, `/painel`, `/admin/empresas`, `/spike/ocr`, `/api/spike/ocr`, and `src/proxy.ts` (`ƒ Proxy (Middleware)`) |
| pgTAP Suite Authored | `supabase/tests/database/01_governance_rls.test.sql` | Authored (`54` assertions) | Ready for live Postgres verification via `npx supabase start && npx supabase test db` (`supabase` CLI not installed in container PATH) |

## Must-Have & Security Invariant Verification

1. **Database-First Trust (`GOV-03`, `GOV-04`, `GOV-06`):** `companies`, `company_members`, `platform_admins`, and unified `chain_events` enforce `SELECT`-only RLS via `(SELECT auth.uid())` `InitPlan` helpers (`is_platform_admin()`, `current_user_company_id()`, `current_approved_company_id()`), `REVOKE ALL FROM anon`, `SECURITY DEFINER SET search_path = ''` RPCs (`submit_company_onboarding`, `admin_review_company`, `admin_set_company_suspension`) with `REVOKE EXECUTE FROM PUBLIC, anon`, and `42501` triggers blocking role mutations after approval and updates/deletes on `chain_events`.
2. **Auth Hardening (`GOV-02`):** `src/proxy.ts` exports Next.js 16 `proxy` refreshing `@supabase/ssr` cookies and performing optimistic `getClaims()` redirects on `/painel` and `/admin`, while `src/lib/auth/session.ts` and mutating Server Actions re-verify `supabase.auth.getUser()` and query live DB state (never trusting `getSession()` or `user_metadata`).
3. **Onboarding & Vetting Flows (`GOV-01`, `GOV-03`, `GOV-04`):** Single-form `/cadastro-empresa` creates user + pending company (handling already-authenticated `!ctx.company` retries cleanly without duplicate `signUp()`), routes unapproved/rejected/suspended companies to clear `pt-BR` status gates on `/painel`, and `/admin/empresas` enforces immutable role confirmation on approval and mandatory written justification reasons on both rejection and suspension.
4. **Damm SQL Parity:** `public.is_valid_damm(text)` (`0001_extensions_and_damm.sql`) matches `cdigit` (`src/lib/damm/damm.ts`) across valid, single-digit substitution, adjacent-transposition, and non-numeric inputs (`migrations.test.ts`).
