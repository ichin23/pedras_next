# Phase 5 Plan 01 Summary: Upstash Dependencies, Migration 0009 & SQL/pgTAP Contracts

**Completed:** 2026-11-26
**Plan:** `.planning/phases/05-public-verify-ocr/05-01-PLAN.md`
**Status:** Complete

## What Was Done
- **Upstash Rate-Limiter Dependencies:** Installed `@upstash/ratelimit@^2` and `@upstash/redis@^1` (`package.json`, `package-lock.json`) and inspected `Ratelimit.slidingWindow` and `Redis` TypeScript declarations for Wave 2.
- **Migration `0009_public_lookup_and_warnings.sql`:**
  - Extended `public.companies` with `public_suspension_warning`, `public_suspension_warning_note`, `public_suspension_warning_updated_at`, `public_suspension_warning_updated_by`, `chk_companies_warning_note_when_enabled`, and partial index `idx_companies_public_suspension_warning`.
  - Implemented `SECURITY DEFINER SET search_path = ''` RPC `public.admin_set_suspension_warning` gated by `is_platform_admin()`, locking company `FOR UPDATE`, enforcing `status = 'suspended'` and `5..500`-char note when enabling, and appending immutable `company_suspension_warning_enabled` / `company_suspension_warning_disabled` `chain_events` records.
  - Implemented `STABLE SECURITY DEFINER SET search_path = ''` RPC `public.lookup_certificate_public(p_code)` with zero `SET LOCAL`, strict `service_role`-only execution (`REVOKE ALL ... FROM PUBLIC, anon, authenticated`), in-DB Damm check via `public.is_valid_damm`, bounded upward `WITH RECURSIVE ... CYCLE` (`hops < 12`), sanitized provenance projections omitting PII/secrets, deterministic `skipped_stages` + `is_direct_domestic_sale`, and `retroactive_warnings` surfaced strictly when `status <> 'claimed'` and `co.status = 'suspended' AND co.public_suspension_warning = true`.
- **SQL Verification Suites:**
  - Authored 32-assertion `pgTAP` suite `supabase/tests/database/04_public_lookup_and_warnings.test.sql`.
  - Authored Node-env Vitest SQL invariant suite `src/lib/supabase/phase5-migrations.test.ts`.

## Verification
- `npx vitest run src/lib/supabase/phase5-migrations.test.ts`: 4/4 passed.
- `npm test`: 26 test files, 166 tests passed.
- `npm run typecheck && npm run lint`: exited 0.
