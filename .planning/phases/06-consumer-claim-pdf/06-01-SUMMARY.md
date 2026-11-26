# Phase 6 Plan 01 Summary

**Status:** Complete
**Executed:** 2026-11-26

## Deliverables
- Installed `pdf-lib` and `@marsidev/react-turnstile`.
- Created [0010_consumer_claims_and_pin.sql](file:///home/pedro/cefet/rastreamento_pedras/supabase/migrations/0010_consumer_claims_and_pin.sql):
  - Added `claim_ready_at`, `claim_ready_by`, and `claim_ready_company_id` to `public.certificates`.
  - Created `public.consumer_claims` (`UNIQUE (certificate_id)`, zero buyer PII, append-only trigger `trg_consumer_claims_immutable`, `SELECT`-only RLS).
  - Implemented `public.mark_ready_for_claim` and `public.cancel_ready_for_claim` (`SECURITY DEFINER SET search_path = ''`, approved seller & `depth >= 1` guards, uniform CSPRNG 6-digit PIN + `pgcrypto` bcrypt hash, idempotency replay without plaintext PIN leakage).
  - Implemented `service_role`-only `public.claim_certificate_public(text, text)` locking claimed lots atomically into `consumidor_final` and appending `consumer_claimed` events to `chain_events`.
  - Extended `public.lookup_certificate_public(text)` (`STABLE`, no `SET LOCAL`) with sanitized `claim_info`.
- Created pgTAP suite [05_consumer_claims.test.sql](file:///home/pedro/cefet/rastreamento_pedras/supabase/tests/database/05_consumer_claims.test.sql) (30 assertions) and Node SQL contract suite [phase6-migrations.test.ts](file:///home/pedro/cefet/rastreamento_pedras/src/lib/supabase/phase6-migrations.test.ts).

## Verification
- Ran `npx vitest run src/lib/supabase/phase6-migrations.test.ts` — passed cleanly.
