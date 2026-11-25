# Phase 2: Company Onboarding, Auth Hardening & Central Admin Vetting - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 2 delivers the Supabase PostgreSQL trust foundation (`companies`, `company_members`, `platform_admins`, unified immutable `chain_events`, PL/pgSQL `is_valid_damm(text)`, `SELECT`-only RLS, `SECURITY DEFINER` governance RPCs, `pgTAP` security suite), Next.js 16 `src/proxy.ts` + `@supabase/ssr` session hardening (`getClaims()` in proxy, `getUser()` in mutating Server Actions), institutional `pt-BR` UI design system, `/entrar`, `/cadastro-empresa`, `/painel` approval/suspension gate, and `/admin/empresas` Central Admin vetting console (`GOV-01`, `GOV-02`, `GOV-03`, `GOV-04`, `GOV-06`).

</domain>

<decisions>
## Implementation Decisions

### Supabase Runtime, Audit Schema & Admin Bootstrap
- Author full versioned SQL migrations (`supabase/migrations/`), `supabase/config.toml`, `supabase/seed.sql`, and `pgTAP` RLS suites (`supabase/tests/database/`) targeting both local Docker Supabase CLI and Supabase Cloud via standard env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), running Vitest/typecheck/lint/build automatically and enabling `npx supabase start && npx supabase test db` when local Docker Supabase runs — **Reversibility:** costly — establishes the SQL migration layout and database contract shared across Phases 2–6
- Use one unified append-only `chain_events` table (`target_company_id` + nullable `certificate_id`/`root_id` with SQL `CHECK` enforcing company-vs-certificate target integrity, protected by `REVOKE UPDATE, DELETE, TRUNCATE` + immutability trigger raising `42501`) plus `platform_admins(user_id PRIMARY KEY)` seeded via `supabase/seed.sql` / SQL bootstrap script with zero self-signup admin promotion — **Reversibility:** one-way — defines the immutable audit ledger schema and Central Admin privilege model for the entire chain

### Onboarding Flow, Admin Governance Rules & Visual Design
- Single-form `/cadastro-empresa` registration creates user account + pending company in one flow and immediately routes to a read-only "Aguardando aprovação" screen while blocking all operational chain routes and RPCs until approved
- Mandatory written justification reason for both company rejection and company suspension in `/admin/empresas`, persisted on `companies` (`rejection_reason` / `suspension_reason`), logged in `chain_events`, and displayed on the company's blocked status banner
- Clean institutional certification visual style across the `pt-BR` UI: warm stone/slate neutrals, deep mineral emerald/forest trust accents, crisp amber/red semantic status badges, and high-contrast outdoor-legible typography

### Decided autonomously
- [Validation] Q: "How should Brazilian CNPJ inputs be normalized and validated?" → Selected: "Pure TypeScript mod-11 CNPJ validator plus Zod v4 schema (src/lib/validation/cnpj.ts) stripping punctuation to 14 digits before DB storage" — local validation utility with unit tests; trivial to swap
- [UI Primitives] Q: "How should pt-BR form, badge, table, and modal primitives be structured?" → Selected: "Accessible Tailwind v4 plus shadcn-compatible primitives under src/components/ui/" — local presentation components with no DB or API lock-in
- [Supabase SSR Wiring] Q: "How should browser, server, and service_role Supabase clients be separated?" → Selected: "src/lib/supabase/{client,server,admin}.ts (server-only on admin.ts) plus Next.js 16 src/proxy.ts using @supabase/ssr getClaims()" — standard @supabase/ssr wrapper layout per ARCHITECTURE.md
- [Auth DAL] Q: "How should Server Components and mutating Server Actions verify active permissions?" → Selected: "Dedicated src/lib/auth/session.ts calling supabase.auth.getUser() plus live companies.status and platform_admins DB check" — isolated internal helper module

### the agent's Discretion
None — all questions were explicitly answered or accepted by the user.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/damm/damm.ts` (`cdigit` Damm validator and formatting — parity reference for SQL `is_valid_damm(text)`)
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` (`pt-BR` Tailwind v4 shell from Phase 1)
- `package.json`, `tsconfig.json`, `vitest.config.ts`, `next.config.ts`, `eslint.config.mjs`

### Established Patterns
- Strict server/client separation (zero Node built-ins or `server-only` imports inside `'use client'` modules)
- `// @vitest-environment node` for Node/server/SQL/proxy unit suites; RTL for client component interaction tests

### Integration Points
- `src/app/page.tsx` links cleanly into `/entrar`, `/cadastro-empresa`, `/painel`, `/admin/empresas`, and the env-gated `/spike/ocr`
- Migrations `0001`–`0004` establish `public.companies`, `public.company_members`, `public.platform_admins`, `public.chain_events`, and `public.is_valid_damm(text)` consumed directly by Phase 3 (`certificates`, `transfers`) and Phase 4 (`certificate_splits`)

</code_context>

<specifics>
## Specific Ideas

- Never let `src/proxy.ts` act as the sole auth boundary — mutating Server Actions and server loaders must always call `supabase.auth.getUser()` and check live DB `companies.status = 'approved'` / `platform_admins.is_active = true`.
- Never trust `user_metadata` or `getSession()` for roles or approval status.
- Never allow `anon` PostgREST access or direct `INSERT`/`UPDATE`/`DELETE` RLS on governance tables (`SELECT`-only RLS + `SECURITY DEFINER SET search_path = ''` RPCs with `REVOKE EXECUTE FROM PUBLIC, anon`).

</specifics>

<deferred>
## Deferred Ideas

- Retroactive public suspension warning toggle (`GOV-05`) on un-delivered lots is scheduled for Phase 5 alongside `/verificar` public lookup (though Phase 2 locks `suspension_reason` and immutable `chain_events` suspension records).
- Public directory (`Empresas Credenciadas`) and multi-operator company sub-accounts (`DIR-01`, `AUTH-V2-01`) remain deferred to v2.

</deferred>
