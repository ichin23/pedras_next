---
phase: 04-splitting-downstream-routing
plan: '02'
subsystem: api
tags: [nextjs, server-actions, zod, supabase, rpc, typescript, rbac, vitest]

# Dependency graph
requires:
  - phase: 04-splitting-downstream-routing
    provides: "Migrations 0007–0008 (stone_yield_params, certificate_splits, hardened initiate_transfer, split_certificate, close_certificate_remainder, get_certificate_lineage)"
provides:
  - "requireApprovedCompanyRole guard in src/lib/auth/session.ts enforcing live approved role membership"
  - "Strict Phase 4 Database schema types (stone_yield_params, certificate_splits, split_certificate, close_certificate_remainder, get_certificate_lineage) in src/types/database.types.ts"
  - "Updated pt-BR CERTIFICATE_EVENT_LABELS in src/lib/validation/mint.ts covering split, child mint, and scrap closeout events"
  - "Isomorphic quartzite split validation, density/yield calculation ([2200, 3100] kg/m3 with caco exemption), and Saldo do Bloco mass-balance math in src/lib/validation/split.ts"
  - "Authenticated Server Actions splitCertificateAction, closeCertificateRemainderAction, and getCertificateLineageAction in src/app/painel/desdobrar/actions.ts"
  - "Generalized forward-routing helpers (getAllowedTargetRoles, canRoleInitiateTransfers, canRoleReceiveTransfers, isCertificateEligibleForOutboundTransfer, describeSkippedStages) and Phase 4 transfer error mapping/revalidation"
affects: [04-03, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 24124
  tasks: 3
  commits: 3
  plan_head_before: d58ea29924b6eb1a7eebffdb27098f727cb0adfb
  plan_head_after: ac31aba9b4ab8ab09a49dc81b4b18e9d43e257c6

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Role-gated Server Actions via requireApprovedCompanyRole(['beneficiamento'], { redirectOnDenied: false }) backed by live PostgreSQL companies.status = 'approved'"
    - "Isomorphic Zod v4 + quartzite yield math (calculateQuartziteDensityKgM3 / validateQuartziteDensityBounds / computeBlockMassBalance) shared between browser forms and Server Actions"
    - "Fresh mutable CompanyRole[] allocation in getAllowedTargetRoles(role) matching Supabase list_approved_counterparties Args['p_roles']"

key-files:
  created:
    - "src/lib/validation/split.ts"
    - "src/lib/validation/split.test.ts"
    - "src/app/painel/desdobrar/actions.ts"
    - "src/app/painel/desdobrar/actions.test.ts"
  modified:
    - "src/lib/auth/session.ts"
    - "src/lib/auth/session.test.ts"
    - "src/types/database.types.ts"
    - "src/lib/validation/mint.ts"
    - "src/lib/validation/mint.test.ts"
    - "src/lib/validation/transfer.ts"
    - "src/lib/validation/transfer.test.ts"
    - "src/app/painel/transferir/actions.ts"
    - "src/app/painel/transferir/actions.test.ts"

key-decisions:
  - "Separated getOutboundTransferIneligibilityReason (returning pt-BR diagnostic string | null) behind boolean isCertificateEligibleForOutboundTransfer(cert, companyId) so callers and Plan 04-03 UI share one rule source"
  - "Populated both root fieldErrors ('children') and indexed dot-path keys ('children.N.field') in desdobrar/actions.ts extractFieldErrors for batch child validation feedback"
  - "Returned spread copies [...ALLOWED_TARGET_ROLE_MATRIX[role]] from getAllowedTargetRoles(role) so Supabase RPC p_roles typing accepts mutable CompanyRole[] without mutating shared constants"

patterns-established:
  - "All Node-env auth, validation, and Server Action Vitest suites declare // @vitest-environment node at line 1"
  - "getCertificateLineageAction maps exact SQL JSONB keys ('root', 'ancestors', 'target', 'direct_children', 'descendants', 'companies') defensively into camelCase CertificateLineageData"

requirements-completed: [SPLIT-01, SPLIT-02, SPLIT-03, CHAIN-04]

coverage:
  - id: D1
    description: "requireApprovedCompanyRole, Phase 4 Database schema types, split event labels, and isomorphic quartzite split/mass-balance validation"
    requirement: SPLIT-02
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/auth/session.test.ts src/lib/validation/split.test.ts src/lib/validation/mint.test.ts (19/19 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "/painel/desdobrar Server Actions (splitCertificateAction, closeCertificateRemainderAction, getCertificateLineageAction) and SQLSTATE error mapping"
    requirement: SPLIT-01
    verification:
      - kind: unit
        ref: "npx vitest run src/app/painel/desdobrar/actions.test.ts (6/6 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Generalized forward-routing helpers (getAllowedTargetRoles, isCertificateEligibleForOutboundTransfer, describeSkippedStages) and updated /painel/transferir Server Actions"
    requirement: CHAIN-04
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/validation/transfer.test.ts src/app/painel/transferir/actions.test.ts (13/13 passed)"
        status: pass
      - kind: other
        ref: "npm test (24 files, 152/152 passed) && npm run typecheck && npm run lint"
        status: pass
    human_judgment: false

# Metrics
duration: 7 min
completed: 2026-11-26
status: complete
---

# Phase 4 Plan 02: Role Guards, Split/Yield Math, /painel/desdobrar Actions & Forward Routing Summary

**Extended Server Auth DAL with `requireApprovedCompanyRole`, updated strict Supabase TypeScript types (`0001`–`0008`) and `CERTIFICATE_EVENT_LABELS`, shipped isomorphic quartzite density/mass-balance schemas (`split.ts`), `/painel/desdobrar` Server Actions (`splitCertificateAction`, `closeCertificateRemainderAction`, `getCertificateLineageAction`), and generalized forward-routing helpers and transfer error mappings**

## Performance

- **Duration:** 7 min
- **Started:** 2026-11-26T00:35:51Z
- **Completed:** 2026-11-26T00:42:24Z
- **Tasks:** 3
- **Files modified:** 13 tracked files (4 created, 9 modified)
- **Realized diff size:** 24,124 tokens (`git diff d58ea29..ac31aba` chars/4 = `96496 / 4`)

## Accomplishments
- Added `requireApprovedCompanyRole(allowedRoles, options)` in `src/lib/auth/session.ts` verifying approved status and company role (`AuthGuardError` `FORBIDDEN` 403 or `/painel` redirect), extended `src/types/database.types.ts` with `stone_yield_params`, `certificate_splits`, `split_certificate`, `close_certificate_remainder`, and `get_certificate_lineage`, and updated `CERTIFICATE_EVENT_LABELS` in `src/lib/validation/mint.ts` (and `mint.test.ts`) with `certificate_split`, `certificate_split_child_minted`, and `certificate_remainder_closed`.
- Created isomorphic `src/lib/validation/split.ts` exporting `QUARTZITE_DENSITY_MIN/NOMINAL/MAX_KG_M3` (`2200/2650/3100`), `PRODUCT_CLASS_PRESETS` (*Serrada*, *Calibrada*, *Filete / Canjiquinha*, *Caco irregular*), `calculateQuartziteDensityKgM3`, `validateQuartziteDensityBounds` (with `not_applicable` exemption when `areaM2` or `thicknessMm` is omitted), `computeBlockMassBalance`, `isScrapCloseoutRecommended` (`< 5%` or `< 50 kg`), `splitChildItemSchema`, `splitCertificateSchema`, and `closeCertificateRemainderSchema`.
- Built `src/app/painel/desdobrar/actions.ts` with `splitCertificateAction`, `closeCertificateRemainderAction` (both role-gated to `['beneficiamento']`), and `getCertificateLineageAction` (parsing SQL JSONB keys `'root'`, `'ancestors'`, `'target'`, `'direct_children'`, `'descendants'`, `'companies'` into `CertificateLineageData`), formatting Damm codes, forwarding `idempotentReplay`, revalidating `/painel/desdobrar`, `/painel/transferir`, `/painel`, and mapping SQLSTATE `42501`/`P0002`/`22023`/`P0001` errors to `pt-BR`.
- Generalized `src/lib/validation/transfer.ts` with `getAllowedTargetRoles` (returning fresh mutable `CompanyRole[]` arrays compatible with `list_approved_counterparties` `Args['p_roles']`), `canRoleInitiateTransfers`, `canRoleReceiveTransfers`, `isCertificateEligibleForOutboundTransfer` (blocking unsplit `Beneficiamento` `depth = 0` raw blocks), and `describeSkippedStages`, and updated `src/app/painel/transferir/actions.ts` to map Phase 4 raw-block/stage-jump errors and revalidate `/painel/desdobrar`.

## Task Commits

Each task was committed atomically on branch `gsd/phase-04-splitting-downstream-routing`:

1. **Task 1: Add requireApprovedCompanyRole, extend database.types.ts & mint.ts event labels, build split.ts yield/mass-balance schemas, and pass Node-env tests** - `aa86ecf` (`feat`)
2. **Task 2: Build /painel/desdobrar Server Actions (splitCertificateAction, closeCertificateRemainderAction, getCertificateLineageAction) and pass Node-env tests** - `3f62b91` (`feat`)
3. **Task 3: Generalize forward-routing helpers in transfer.ts, update transferir/actions.ts Phase 4 error mapping & revalidation, and pass Node-env tests** - `ac31aba` (`feat`)

## Files Created/Modified
- `src/lib/auth/session.ts` - Added `requireApprovedCompanyRole` over live `companies.status = 'approved'`
- `src/lib/auth/session.test.ts` - Added Node-env tests for `requireApprovedCompanyRole` allow, `FORBIDDEN` 403, and `/painel` redirect
- `src/types/database.types.ts` - Added `stone_yield_params`, `certificate_splits`, and RPC signatures (`split_certificate`, `close_certificate_remainder`, `get_certificate_lineage`)
- `src/lib/validation/mint.ts` - Added `certificate_split`, `certificate_split_child_minted`, and `certificate_remainder_closed` labels to `CERTIFICATE_EVENT_LABELS`
- `src/lib/validation/mint.test.ts` - Updated sorted `CERTIFICATE_EVENT_LABELS` keys assertion
- `src/lib/validation/split.ts` - Isomorphic quartzite density/yield bounds, *caco* exemption, `Saldo do Bloco` mass-balance math, and Zod v4 split/closeout schemas
- `src/lib/validation/split.test.ts` - 325-line Node-env unit suite verifying density bounds, schemas, scrap threshold, and mass balance math
- `src/app/painel/desdobrar/actions.ts` - Role-gated `splitCertificateAction`, `closeCertificateRemainderAction`, and `getCertificateLineageAction`
- `src/app/painel/desdobrar/actions.test.ts` - 603-line Node-env unit suite testing guards, Zod validation, RPC forwarding, lineage JSONB parsing, and error mapping
- `src/lib/validation/transfer.ts` - Added `getAllowedTargetRoles`, `canRoleInitiateTransfers`, `canRoleReceiveTransfers`, `getOutboundTransferIneligibilityReason`, `isCertificateEligibleForOutboundTransfer`, and `describeSkippedStages`
- `src/lib/validation/transfer.test.ts` - Expanded Node-env unit suite testing mutable `CompanyRole[]` arrays, raw-block blocking, and skipped-stage labels
- `src/app/painel/transferir/actions.ts` - Distinguished raw-block split vs. backward-stage `P0001` RPC errors and added `revalidatePath('/painel/desdobrar')`
- `src/app/painel/transferir/actions.test.ts` - Updated revalidation count assertions (`12` across 3 mutations) and added Phase 4 `P0001` error mapping assertions

## Decisions Made
- Exposed `getOutboundTransferIneligibilityReason` alongside boolean `isCertificateEligibleForOutboundTransfer` so downstream UI components in Plan `04-03` can render exact `pt-BR` block explanations without duplicating eligibility predicates.
- Recorded both top-level (`children`) and indexed dot-path (`children.N.field`) keys inside `desdobrar/actions.ts` `extractFieldErrors` so both action-level test assertions and per-row client field highlighting work from one parser.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Wave 2 auth role guards, strict `database.types.ts`, isomorphic `split.ts` / `transfer.ts` helpers, and Server Actions (`/painel/desdobrar` and `/painel/transferir`) are complete and verified for Wave 3 (`04-03-PLAN.md` UI consoles and navigation).
- No stubs, skipped tests, or unmitigated threat surfaces introduced.

## Self-Check: PASSED
- Verified all 13 created/modified files exist on disk and all 6 Node-env test files start with `// @vitest-environment node`.
- Verified all 3 task commits (`aa86ecf`, `3f62b91`, `ac31aba`) are ancestors of `HEAD` on `gsd/phase-04-splitting-downstream-routing`.
- Verified `npx vitest run src/lib/auth/session.test.ts src/lib/validation/split.test.ts src/lib/validation/mint.test.ts` (19/19 passed), `npx vitest run src/app/painel/desdobrar/actions.test.ts` (6/6 passed), `npx vitest run src/lib/validation/transfer.test.ts src/app/painel/transferir/actions.test.ts` (13/13 passed), `npm test` (24 files, 152/152 passed), `npm run typecheck` (exit 0), and `npm run lint` (exit 0).

---
*Phase: 04-splitting-downstream-routing*
*Completed: 2026-11-26*
