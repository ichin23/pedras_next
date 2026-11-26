# Phase 4: Parent-Child Lot Splitting, Mass Balance & Downstream Routing - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 4-Parent-Child Lot Splitting, Mass Balance & Downstream Routing
**Areas discussed:** Quartzite Yield & Density Bounds, Raw-Block Downstream Rule & Sub-Splitting, Split Entry UX, Scrap Remainder Closeout UX

---

## Quartzite Yield & Density Bounds

### Q1: How strictly should PostgreSQL enforce density/thickness sanity checks (~2,650 kg/m³) alongside exact weight_kg conservation?

| Option | Description | Selected |
|--------|-------------|----------|
| Parameterized config table (2,200–3,100 kg/m³) when `area_m2` and `thickness_mm` are declared, allowing irregular *caco* without `thickness_mm` (Recommended) | Prevents impossible `m²` slab fabrication from declared block mass while permitting irregular *caco* cuts | ✓ |
| Enforce `weight_kg` conservation only | Allows fabricating unrealistic slab surface areas from low block mass | |
| Require `area_m2` and `thickness_mm` strictly on every child | Blocks irregular *caco* sales that lack uniform thickness | |

**User's choice:** ok (Accepted all recommended options)
**Notes:** Parameterized via `public.stone_yield_params` (`code = 'default_quartzite'`) so regional calibration stays data-driven.

---

## Raw-Block Downstream Rule & Sub-Splitting

### Q2: Should Beneficiamento be required to split raw blocks (depth = 0) into child lots (depth >= 1) before transferring downstream, and should child lots be sub-splittable?

| Option | Description | Selected |
|--------|-------------|----------|
| Require `depth >= 1` (and `status = 'active'`, blocking `partially_split`/`split_exhausted`) for `Beneficiamento -> downstream`; allow sub-splitting up to `depth < 10` (Recommended) | Ensures raw quarry blocks cannot bypass processing and supports multi-step cuts (slab -> *filete*) | ✓ |
| Allow transferring unsplit raw blocks (`depth = 0`) directly to stores | Allows uncut quarry blocks to reach retail without splitting lineage | |
| Restrict splitting strictly to 1 level (`depth = 0 -> 1`) | Prevents legitimate secondary cutting at Beneficiamento | |

**User's choice:** ok (Accepted all recommended options)
**Notes:** Implemented cleanly in `initiate_transfer` (Migration `0008`) alongside `split_certificate`.

---

## Product & UX Preferences

### Preference 1: /painel/desdobrar Split Form UX

| Option | Description | Selected |
|--------|-------------|----------|
| Batch multi-child atomic form (`1..N` children + declared waste in one transaction) | Matches industrial sawmill cutting tickets and guarantees atomic batch accounting (Recommended follow-through / user accepted prompt defaults) | ✓ |
| Single-child-at-a-time form | One child certificate created per submission | |

**User's choice:** ok (Accepted all proposed Phase 4 parameters cleanly)

### Preference 2: Scrap Remainder Closeout UX

| Option | Description | Selected |
|--------|-------------|----------|
| Manual `"Encerrar saldo residual como perda"` button (highlighted when remaining < 5% or < 50 kg) | Gives operators explicit control and requires an auditable closeout reason before marking `split_exhausted` | ✓ |
| Automatic closeout when remainder drops below 5% | Automatically absorbs small remainders without a separate explicit closeout step | |

**User's choice:** ok (Selected explicit manual closeout for auditable traceability)

---

## Decided autonomously

- [Split Ledger & Lineage Traversal] `public.certificate_splits` (`SELECT`-only RLS + append-only triggers) + bounded `SECURITY DEFINER` `get_certificate_lineage` (`WITH RECURSIVE ... CYCLE` + materialized `root_id`) to traverse hierarchies safely without RLS recursion timeouts.
- [Split Concurrency & 3G Idempotency] `SELECT ... FOR UPDATE` + `pg_advisory_xact_lock` + `public.idempotency_keys` replay on `split_certificate` & `close_certificate_remainder`.
- [Downstream Transfer UI] Generalized `src/app/painel/transferir/page.tsx` and `src/components/portal/CustodyTransferConsole.tsx` across all forward roles (`Beneficiamento -> Importadora | Distribuidora | Loja`, `Importadora -> Distribuidora | Loja`, `Distribuidora -> Loja`, `Loja` inbound).
- [Validation & Yield Math] Shared Zod v4 + quartzite yield/mass-balance helpers in `src/lib/validation/split.ts` and routing helpers in `src/lib/validation/transfer.ts`.
