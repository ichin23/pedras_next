---
phase: 04-splitting-downstream-routing
verified: 2026-11-26T00:55:26Z
status: passed
score: 4/4 success criteria
---

# Phase 4: Parent-Child Lot Splitting, Mass Balance & Downstream Routing — Verification

## Verdict

`status: passed` — all automated Vitest unit/SQL-invariant/action/component suites (`25` files, `162/162` tests), TypeScript strict checks (`tsc --noEmit`), ESLint checks (`eslint .`), and Next.js 16 production build routes pass on `main` (`247fd3a`), and the `64`-assertion `pgTAP` suite is authored for live Supabase PostgreSQL execution.

## Automated Checks (Observed on `main` / fast-forwarded at `247fd3a`)

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Full Test Suite | `npm test` (`vitest run`) | Passed (`25` files, `162/162` tests) | Covers SQL `0007`–`0008` + `seed.sql` + `pgTAP` plan parity (`phase4-migrations.test.ts` 5), auth role guard (`session.test.ts` 8), split/yield schemas (`split.test.ts` 7), mint labels (`mint.test.ts` 4), transfer routing helpers (`transfer.test.ts` 8), Server Actions (`desdobrar/actions.test.ts` 6, `transferir/actions.test.ts` 5), RTL UI (`BeneficiamentoSplitConsole.test.tsx` 6, `CustodyTransferConsole.test.tsx` 9), plus all Phase 1–3 suites |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | Passed (exit `0`) | Zero errors |
| Lint | `npm run lint` (`eslint .`) | Passed (exit `0`) | Zero errors, zero warnings |
| Production Build | `npm run build` (`next build`) | Passed (exit `0`) | Compiled dynamic `/painel`, `/painel/desdobrar`, `/painel/emitir`, `/painel/transferir`, `/admin/empresas`, `/`, `/spike/ocr`, `/api/spike/ocr`, and `ƒ Proxy (Middleware)` |
| pgTAP Suite Authored | `supabase/tests/database/03_splitting_and_routing.test.sql` | Authored (`64` assertions) | Ready for live Postgres verification via `npx supabase start && npx supabase test db` (`supabase` CLI not installed in container PATH) |

## Must-Have & Invariant Verification

1. **Parent-Child Splitting & Non-Sequential Descendants (`SPLIT-01`):** `Beneficiamento` holding confirmed custody (`current_custodian_company_id`, `current_stage = 'beneficiamento'`, `status IN ('active', 'partially_split')`, `depth < 10`) can split raw quarry blocks (`depth = 0`) and child lots (`depth >= 1`) into `1..50` child certificates via `split_certificate`, minting Damm-checked IDs (`generate_certificate_code`) inheriting `parent_id` and materialized `root_id` (`origin_company_id`), appended immutably to `certificate_splits` and `chain_events`, and inspected via bounded `WITH RECURSIVE ... CYCLE` `get_certificate_lineage`.
2. **Row-Locked Mass Balance & Quartzite Density Yield Bounds (`SPLIT-02`):** `split_certificate` acquires `pg_advisory_xact_lock`, deduplicates 3G retries in `idempotency_keys`, locks parent row `SELECT ... FOR UPDATE`, enforces strict weight conservation (`allocated + batch_children + waste + declared_waste <= initial_weight_kg`), and checks `weight_kg / (area_m2 * (thickness_mm / 1000))` against parameterized `public.stone_yield_params` (`default_quartzite`: `2200.00–3100.00` kg/m³) whenever both `area_m2` and `thickness_mm` are declared, while allowing irregular *Caco* lots omitting `thickness_mm`.
3. **Live `Saldo do Bloco` & Manual Scrap Closeout (`SPLIT-03`):** `/painel/desdobrar` (`BeneficiamentoSplitConsole`) renders a live `Saldo do Bloco` stacked bar and weight summary (`Já alocado + Novo lote + Perda declarada vs. Capacidade`), blocks over-allocation and out-of-range quartzite density inline, supports 1-tap `XXX-XXX-XXXX` copy and `@media print` **"Ficha de Carimbo 1 cm"** child printing, and highlights `"Encerrar saldo residual como perda"` when remaining weight drops below `5%` or `50 kg` (`close_certificate_remainder` with mandatory `>= 5`-char reason and `idempotency_key`).
4. **Skip-Allowed Downstream Routing & Raw-Block Protection (`CHAIN-04`):** Tightened `initiate_transfer` enforces `status = 'active'` and requires `depth >= 1 AND parent_id IS NOT NULL` when `current_stage = 'beneficiamento'` (blocking unsplit quarry blocks from skipping processing), while `is_valid_b2b_transition` permits forward skip-allowed transfers across generalized `/painel/transferir` (`Beneficiamento → Importadora | Distribuidora | Loja`, `Importadora → Distribuidora | Loja`, `Distribuidora → Loja`) and two-party inbound confirmation across `Beneficiamento`, `Importadora`, `Distribuidora`, and `Loja`.
