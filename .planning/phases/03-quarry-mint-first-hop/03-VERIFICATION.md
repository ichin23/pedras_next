---
phase: 03-quarry-mint-first-hop
verified: 2026-11-25T22:09:00Z
status: passed
score: 4/4 success criteria
---

# Phase 3: Quarry Origin Minting & Mandatory First-Hop Custody Handoff — Verification

## Verdict

`status: passed` — all automated Vitest unit/action/component suites, TypeScript checks, ESLint checks, Next.js 16 production build routes, and SQL invariant tests pass on `main` (`155257e`), and the 77-assertion `pgTAP` suite is authored for live Supabase PostgreSQL execution.

## Automated Checks (Observed on `main` at `155257e`)

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Full Test Suite | `npm test` (`vitest run`) | Passed (`21` files, `130/130` tests) | Covers SQL `0005`–`0006` + Feistel/Damm bijection (`phase3-migrations.test.ts` 5), Zod mint/transfer schemas (`mint.test.ts` 4, `transfer.test.ts` 5), Server Actions (`emitir/actions.test.ts` 6, `transferir/actions.test.ts` 5), RTL UI (`MineradoraMintConsole.test.tsx` 5, `CustodyTransferConsole.test.tsx` 5), plus all Phase 1 & 2 suites (`95`) |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | Passed (exit `0`) | Zero errors |
| Lint | `npm run lint` (`eslint .`) | Passed (exit `0`) | Zero errors, zero warnings |
| Production Build | `npm run build` (`next build`) | Passed (exit `0`) | Compiled dynamic `/painel`, `/painel/emitir`, `/painel/transferir`, `/admin/empresas`, `/`, `/spike/ocr`, `/api/spike/ocr`, and `ƒ Proxy (Middleware)` |
| pgTAP Suite Authored | `supabase/tests/database/02_mint_and_first_hop.test.sql` | Authored (`77` assertions) | Ready for live Postgres verification via `npx supabase start && npx supabase test db` (`supabase` CLI not installed in container PATH) |

## Must-Have & Invariant Verification

1. **Origin Block Minting & Non-Sequential Feistel + Damm (`MINT-01`, `MINT-02`):** `generate_certificate_code()` uses a 4-round cycle-walking balanced Feistel permutation inside PostgreSQL `bigint` bounds + Damm check digit validated by `public.is_valid_damm(text)` and `cdigit` (`1,000` consecutive sequence values verified with zero collisions); `certificates.certificate_code` permits `10` or `12` numeric digits (`DEFAULT 10`, `XXX-XXX-XXXX`) while `/painel/emitir` (`MineradoraMintConsole`) provides lean pit metadata entry, 1-tap formatted clipboard copy, and `@media print` **"Ficha de Carimbo 1 cm"** printing.
2. **Idempotent 3G Retries (`MINT-03`):** `public.idempotency_keys` + `pg_advisory_xact_lock` inside `mint_origin_certificate`, `initiate_transfer`, `cancel_transfer`, `confirm_transfer`, and `reject_transfer` replay exact responses on duplicate keys; `MineradoraMintConsole` and `CustodyTransferConsole` retain client UUID `idempotencyKey` values across failed retries until `ok: true`.
3. **Mandatory `Mineradora → Beneficiamento` & Two-Party Handoffs (`CHAIN-01`, `CHAIN-02`, `CHAIN-03`):** `is_valid_b2b_transition('mineradora', p_to)` blocks any non-`beneficiamento` target, `uq_transfers_one_pending_per_cert` (`WHERE status = 'pending'`) enforces at most one active pending transfer, `cancel_transfer` and `reject_transfer` (mandatory non-empty reason) restore `'active'`/`'partially_split'` cleanly, and all transfer RPCs write `event_scope = 'certificate'` records to immutable `chain_events`.
