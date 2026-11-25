# Phase 2: Company Onboarding, Auth Hardening & Central Admin Vetting - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 2-Company Onboarding, Auth Hardening & Central Admin Vetting
**Areas discussed:** Supabase Runtime, Audit Schema & Admin Bootstrap, Onboarding Flow, Admin Governance Rules & Visual Design

---

## Supabase Runtime, Audit Schema & Admin Bootstrap

### Q1: How should Phase 2 develop and test Supabase migrations, RLS policies, and pgTAP security checks?

| Option | Description | Selected |
|--------|-------------|----------|
| Portable migrations + seed + pgTAP + automated Node/Vitest suite (Recommended) | Author versioned SQL migrations, seed.sql, and pgTAP RLS tests targeting both local Docker Supabase CLI and Supabase Cloud via standard env vars, running Vitest/typecheck/lint/build automatically | ✓ |
| Hosted Supabase Cloud directly now | Connect immediately to an existing cloud Supabase project | |
| Require live Docker `supabase start` inside Phase 2 | Block Phase 2 completion unless local Supabase Docker stack executes live | |

**User's choice:** Accept all (Recommended)
**Notes:** Keeps Phase 2 portable across local Docker and Supabase Cloud without blocking on external credentials.

### Q2: How should chain_events store Phase 2 events and how should the first Central Admin be bootstrapped?

| Option | Description | Selected |
|--------|-------------|----------|
| Unified append-only `chain_events` + seeded `platform_admins` (Recommended) | One unified `chain_events` table (`target_company_id` + nullable `certificate_id`/`root_id` with CHECK, REVOKE + trigger) plus `platform_admins(user_id)` seeded via SQL | ✓ |
| Separate `company_audit_events` table | Split company vetting log from stone chain events | |
| `ADMIN_BOOTSTRAP_EMAIL` env var on first login | Auto-promote matching email on signup | |

**User's choice:** Accept all (Recommended)
**Notes:** Prevents self-signup admin privilege escalation and avoids breaking schema changes in Phase 3.

---

## Onboarding Flow, Admin Governance Rules & Visual Design

### Q1: Right after a company representative submits /cadastro-empresa, how should onboarding work?

| Option | Description | Selected |
|--------|-------------|----------|
| Account + pending company in one form | Immediately routes to read-only "Aguardando aprovação" screen while blocked from all chain routes/RPCs | ✓ |
| Email verification required first | Requires email inbox confirmation before showing status screen | |

**User's choice:** Account + pending company in one form
**Notes:** Smoother for quarry/sawmill operators while still blocking all active chain permissions until Central Admin approves.

### Q2: In /admin/empresas, when should Central Admin be required to type a justification reason?

| Option | Description | Selected |
|--------|-------------|----------|
| Mandatory justification reason for both rejection and suspension | Logged in `chain_events` and shown on the company's blocked status banner | ✓ |
| Mandatory reason for suspension only | Faster rejection queue triage | |

**User's choice:** Mandatory justification reason for both rejection and suspension
**Notes:** Ensures a complete dispute audit trail and clear operator feedback.

### Q3: What visual direction should establish the pt-BR design system?

| Option | Description | Selected |
|--------|-------------|----------|
| Clean institutional certification style | Warm stone/slate neutrals, deep mineral emerald/forest trust accents, high-contrast outdoor-legible typography | ✓ |
| Crisp modern SaaS dashboard style | Clean zinc/white surfaces with cobalt/indigo action accents | |

**User's choice:** Clean institutional certification style
**Notes:** Reinforces the official origin-certification authority of *Pedra de São Thomé*.

---

## the agent's Discretion

None — all questions were explicitly answered or accepted by the user.

## Deferred Ideas

- Retroactive public suspension warnings (`GOV-05`, Phase 5); Public vetted registry & multi-operator company sub-accounts (v2).

## Decided autonomously

[auto] [Validation] — Q: "How should Brazilian CNPJ inputs be normalized and validated?" → Selected: "Pure TypeScript mod-11 CNPJ validator plus Zod v4 schema (src/lib/validation/cnpj.ts) stripping punctuation to 14 digits before DB storage" (reversible technical — decided autonomously: local validation utility with unit tests; trivial to swap)
[auto] [UI Primitives] — Q: "How should pt-BR form, badge, table, and modal primitives be structured?" → Selected: "Accessible Tailwind v4 plus shadcn-compatible primitives under src/components/ui/" (reversible technical — decided autonomously: local presentation components with no DB or API lock-in)
[auto] [Supabase SSR Wiring] — Q: "How should browser, server, and service_role Supabase clients be separated?" → Selected: "src/lib/supabase/{client,server,admin}.ts (server-only on admin.ts) plus Next.js 16 src/proxy.ts using @supabase/ssr getClaims()" (reversible technical — decided autonomously: standard @supabase/ssr wrapper layout per ARCHITECTURE.md)
[auto] [Auth DAL] — Q: "How should Server Components and mutating Server Actions verify active permissions?" → Selected: "Dedicated src/lib/auth/session.ts calling supabase.auth.getUser() plus live companies.status and platform_admins DB check" (reversible technical — decided autonomously: isolated internal helper module)
