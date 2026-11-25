---
phase: 03-quarry-mint-first-hop
plan: '02'
subsystem: api
tags: [typescript, supabase, zod, server-actions, vitest, damm, idempotency]

# Dependency graph
requires:
  - phase: 03-quarry-mint-first-hop
    provides: "Migrations 0005–0006 (certificates, transfers, idempotency_keys, Feistel+Damm generator, list_approved_counterparties, mint_origin_certificate, initiate/cancel/confirm/reject_transfer RPCs)"
provides:
  - "Strict TypeScript Database schema in src/types/database.types.ts covering migrations 0001–0006 (CertificateStatus, TransferStatus, certificates, transfers, idempotency_keys, chain_events relationships, Phase 3 RPCs)"
  - "Isomorphic Zod v4 quarry minting contract & pt-BR dictionaries in src/lib/validation/mint.ts (STONE_VARIETY_PRESETS, CERTIFICATE_STATUS_LABELS, CHAIN_STAGE_LABELS, CERTIFICATE_EVENT_LABELS, mintOriginBlockSchema)"
  - "Isomorphic Zod v4 transfer contract & pt-BR status labels in src/lib/validation/transfer.ts (TRANSFER_STATUS_LABELS, initiateTransferSchema, cancelTransferSchema, confirmTransferSchema, rejectTransferSchema)"
  - "Authenticated Server Actions in src/app/painel/emitir/actions.ts (mintOriginBlockAction) and src/app/painel/transferir/actions.ts (initiateTransferAction, cancelTransferAction, confirmTransferAction, rejectTransferAction)"
  - "4 Node-env Vitest suites (20 unit/action assertions) verifying schemas, AuthGuardError/role gates, RPC payloads, idempotent replay forwarding, and SQLSTATE pt-BR error mapping"
affects: [03-03, phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 16025
  tasks: 2
  commits: 2
  plan_head_before: 532312751a0d35285c493ac7a15d74049fdab78e
  plan_head_after: 71469c2f8857e625cfc6fda0e0d3fe56f62f5d49

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Zod v4 z.preprocess numeric normalization for HTML form inputs (required finite weight > 0 <= 500000 and optional areaM2 normalizing '', null, undefined to null)"
    - "Single shared runApprovedTransferMutation wrapper enforcing live getUser()+approved status, Zod safeParse with fieldErrors, typed RPC invocation, SQLSTATE pt-BR mapping, and multi-route revalidatePath"

key-files:
  created:
    - "src/lib/validation/mint.ts"
    - "src/lib/validation/mint.test.ts"
    - "src/app/painel/emitir/actions.ts"
    - "src/app/painel/emitir/actions.test.ts"
    - "src/lib/validation/transfer.ts"
    - "src/lib/validation/transfer.test.ts"
    - "src/app/painel/transferir/actions.ts"
    - "src/app/painel/transferir/actions.test.ts"
  modified:
    - "src/types/database.types.ts"

key-decisions:
  - "Avoided wrapping z.preprocess(..., z.number().nullable()) in an outer .optional() for areaM2 after verifying Zod v4 skips inner preprocessing when a key is omitted; keeping .nullable() directly inside z.preprocess ensures omitted, undefined, null, and blank string inputs normalize deterministically to null"
  - "Centralized auth, Zod validation, SQLSTATE mapping, payload extraction, and revalidatePath inside private runApprovedTransferMutation in src/app/painel/transferir/actions.ts while keeping direct supabase.rpc(...) call sites per action for static and type-level clarity"

patterns-established:
  - "Every Phase 3 Server Action verifies live authentication + companies.status = 'approved' via requireApprovedCompany({ redirectOnDenied: false }) before parsing or opening Supabase RPC calls"
  - "All isomorphic validation modules under src/lib/validation/ remain free of server-only and Node built-in imports, enforced directly in Node-env Vitest suites"

requirements-completed: [MINT-01, MINT-03, CHAIN-01, CHAIN-02, CHAIN-03]

coverage:
  - id: D1
    description: "Strict TypeScript Database schema matching migrations 0001–0006, isomorphic mint schema/labels, and getUser()+mineradora-gated mintOriginBlockAction"
    requirement: MINT-01
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/validation/mint.test.ts src/app/painel/emitir/actions.test.ts (2 files, 10/10 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Idempotent client idempotencyKey forwarding across mintOriginBlockAction and all 4 transfer Server Actions"
    requirement: MINT-03
    verification:
      - kind: unit
        ref: "src/app/painel/emitir/actions.test.ts + src/app/painel/transferir/actions.test.ts (idempotent_replay propagation & UUID validation)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Isomorphic transfer Zod schemas and Server Actions (initiate, cancel, confirm, mandatory-reason reject) mapped to PostgreSQL first-hop RPCs"
    requirement: CHAIN-01
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/validation/transfer.test.ts src/app/painel/transferir/actions.test.ts (2 files, 10/10 passed)"
        status: pass
    human_judgment: false
  - id: D4
    description: "Full repository test suite, TypeScript strict check, and ESLint verification"
    requirement: CHAIN-03
    verification:
      - kind: other
        ref: "npm test (19 files, 120/120 passed) && npm run typecheck && npm run lint"
        status: pass
    human_judgment: false

# Metrics
duration: 6 min
completed: 2026-11-25
status: complete
---

# Phase 3 Plan 02: TypeScript Database Types, Validation Contracts & Server Actions Summary

**Delivered strict Phase 3 TypeScript `Database` bindings (`0001`–`0006`), isomorphic Zod v4 mint/transfer schemas with `pt-BR` label dictionaries, and `getUser()`-verified Server Actions (`mintOriginBlockAction`, `initiateTransferAction`, `cancelTransferAction`, `confirmTransferAction`, `rejectTransferAction`) backed by 20 Node-env Vitest assertions**

## Performance

- **Duration:** 6 min
- **Started:** 2026-11-25T21:51:44Z
- **Completed:** 2026-11-25T21:57:47Z
- **Tasks:** 2
- **Files modified:** 9 tracked files (8 created, 1 modified)
- **Realized diff size:** 16,025 tokens (`git diff 5323127..71469c2` chars/4 = `64103 / 4`)

## Accomplishments
- Extended `src/types/database.types.ts` preserving all Phase 2 exports while adding `CertificateStatus`, `TransferStatus`, `certificates`, `transfers`, `idempotency_keys`, `chain_events` foreign-key relationships (`fk_chain_events_certificate_id`, `fk_chain_events_root_id`, `fk_chain_events_related_transfer_id`), and typed signatures for all Phase 3 PostgreSQL functions (`compute_damm_check_digit`, `generate_certificate_code`, `is_valid_b2b_transition`, `list_approved_counterparties`, `mint_origin_certificate`, `initiate_transfer`, `cancel_transfer`, `confirm_transfer`, `reject_transfer`).
- Built isomorphic `src/lib/validation/mint.ts` (`STONE_VARIETY_PRESETS`, `CERTIFICATE_STATUS_LABELS`, `CHAIN_STAGE_LABELS`, `CERTIFICATE_EVENT_LABELS`, `mintOriginBlockSchema`) and `src/lib/validation/transfer.ts` (`TRANSFER_STATUS_LABELS`, `initiateTransferSchema`, `cancelTransferSchema`, `confirmTransferSchema`, `rejectTransferSchema` enforcing trimmed `reason >= 5` chars and UUID `idempotencyKey`), each verified in Node-env Vitest suites (`mint.test.ts`, `transfer.test.ts`).
- Implemented `src/app/painel/emitir/actions.ts` (`mintOriginBlockAction` enforcing live approved `mineradora` membership, `getCertCodeLength()`, `formatCertificateCode`, and `idempotentReplay` forwarding) and `src/app/painel/transferir/actions.ts` (`initiateTransferAction`, `cancelTransferAction`, `confirmTransferAction`, `rejectTransferAction` enforcing `requireApprovedCompany({ redirectOnDenied: false })`, deterministic `pt-BR` SQLSTATE mapping across `42501`/`P0002`/`23505`/`P0001`/`22023`, and `/painel/transferir` + `/painel/emitir` + `/painel` path revalidation), verified via `emitir/actions.test.ts` and `transferir/actions.test.ts`.

## Task Commits

Each task was committed atomically on branch `gsd/phase-03-quarry-mint-first-hop`:

1. **Task 1: Extend database.types.ts, build mint Zod schema + labels, implement mintOriginBlockAction, and pass Node-env mint/action tests** - `5ff6d3b` (`feat`)
2. **Task 2: Build transfer Zod schemas, implement initiate/cancel/confirm/reject Server Actions, and pass Node-env transfer tests** - `71469c2` (`feat`)

## Files Created/Modified
- `src/types/database.types.ts` - Strict TypeScript `Database` schema covering migrations `0001`–`0006`
- `src/lib/validation/mint.ts` - Isomorphic `pt-BR` variety presets, certificate/stage/event label dictionaries, and `mintOriginBlockSchema`
- `src/lib/validation/mint.test.ts` - Node-env Vitest suite checking isomorphism, dictionaries, weight/area numeric preprocessing, and UUID validation
- `src/app/painel/emitir/actions.ts` - `'use server'` `mintOriginBlockAction` gated by `requireApprovedCompany()` + `role === 'mineradora'`
- `src/app/painel/emitir/actions.test.ts` - Node-env Vitest suite verifying auth/role guards, Zod `fieldErrors`, 10/12-digit RPC forwarding, `idempotentReplay`, and SQLSTATE mapping
- `src/lib/validation/transfer.ts` - Isomorphic `TRANSFER_STATUS_LABELS` and Zod v4 transfer schemas (`initiate`, `cancel`, `confirm`, `reject`)
- `src/lib/validation/transfer.test.ts` - Node-env Vitest suite verifying UUID validation, blank note normalization, and mandatory `>= 5`-char rejection reasons
- `src/app/painel/transferir/actions.ts` - `'use server'` transfer actions (`initiateTransferAction`, `cancelTransferAction`, `confirmTransferAction`, `rejectTransferAction`)
- `src/app/painel/transferir/actions.test.ts` - Node-env Vitest suite verifying auth blocking, Zod validation, exact RPC forwarding, `idempotentReplay`, `revalidatePath`, and SQLSTATE error mapping

## Decisions Made
- Placed `.nullable()` directly inside `z.preprocess(..., z.number()...nullable())` without an outer `.optional()` for `areaM2` in `mintOriginBlockSchema`, because Zod v4 skips calling `z.preprocess` when an outer `.optional()` intercepts an omitted/`undefined` property — ensuring omitted, `undefined`, `null`, and whitespace inputs normalize uniformly to `null`.
- Shared auth, validation, error mapping, payload parsing, and cache revalidation inside a private `runApprovedTransferMutation` helper in `src/app/painel/transferir/actions.ts` while retaining explicit `supabase.rpc('<fn>', ...)` invocations in each exported Server Action.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Strict `Database` types, isomorphic Zod v4 validation contracts, and `getUser()`-verified Server Actions (`mintOriginBlockAction`, `initiateTransferAction`, `cancelTransferAction`, `confirmTransferAction`, `rejectTransferAction`) are complete and ready for Wave 3 (`03-03-PLAN.md`: `/painel/emitir`, `/painel/transferir`, and `/painel` operational UI).

## Self-Check: PASSED
- Verified all 9 created/modified files exist on disk (`src/types/database.types.ts`, `src/lib/validation/mint.ts`, `src/lib/validation/mint.test.ts`, `src/app/painel/emitir/actions.ts`, `src/app/painel/emitir/actions.test.ts`, `src/lib/validation/transfer.ts`, `src/lib/validation/transfer.test.ts`, `src/app/painel/transferir/actions.ts`, `src/app/painel/transferir/actions.test.ts`).
- Verified `// @vitest-environment node` is at line 1 of all 4 test files.
- Verified both task commits (`5ff6d3b`, `71469c2`) are ancestors of `HEAD` on `gsd/phase-03-quarry-mint-first-hop`.
- Verified `npx vitest run src/lib/validation/mint.test.ts src/lib/validation/transfer.test.ts src/app/painel/emitir/actions.test.ts src/app/painel/transferir/actions.test.ts` (4 files, 20/20 passed), `npm test` (19 files, 120/120 passed), `npm run typecheck` (exit 0), and `npm run lint` (exit 0).

---
*Phase: 03-quarry-mint-first-hop*
*Completed: 2026-11-25*
