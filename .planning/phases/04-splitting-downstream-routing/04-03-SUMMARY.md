---
phase: 04-splitting-downstream-routing
plan: '03'
subsystem: ui
tags: [nextjs, react, tailwind, pt-br, rtl, vitest, mass-balance, traceability]

# Dependency graph
requires:
  - phase: 04-splitting-downstream-routing
    provides: "Role-gated Server Actions (splitCertificateAction, closeCertificateRemainderAction, getCertificateLineageAction), isomorphic quartzite yield/mass-balance validation (split.ts), and 5-role transfer helpers (transfer.ts)"
provides:
  - "/painel/desdobrar dynamic Server Component and BeneficiamentoSplitConsole client workbench (live Saldo do Bloco gauge, 1..N batch child builder with quartzite density check, 1 cm stamp slip, scrap remainder closeout modal, split_batch_id grouped ledger, and recursive lineage modal)"
  - "Generalized 5-role /painel/transferir Server Component and CustodyTransferConsole (forward skip-allowed routing, Beneficiamento raw-block protection, skipped-stage badges, two-party inbound confirm/reject)"
  - "Updated live-DB /painel dashboard with Beneficiamento /painel/desdobrar CTA, generalized /painel/transferir CTAs across downstream roles, active role capabilities, and Phase 4 split event metadata formatting"
affects: [phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 52334
  tasks: 3
  commits: 3
  plan_head_before: 2b990f77413e82945c9d8a1374b9d7add5848991
  plan_head_after: 733bfcfe6b4c4bb940d12dfab4100d5ca26ac457

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Stacked Saldo do Bloco mass-balance gauge driven continuously by computeBlockMassBalance over parent initial/allocated/waste weights and live batch draft inputs"
    - "Browser-safe client consoles verified by Vitest source-inspection assertions (no node: built-ins, server-only, or server/admin Supabase clients) and pinned America/Sao_Paulo Intl.DateTimeFormat"
    - "Explicit seeding of companyNamesById[ctx.company.id] before merging list_approved_counterparties({ p_roles: null }) so self-owned company metadata resolves identically across Server Components"

key-files:
  created:
    - "src/components/portal/BeneficiamentoSplitConsole.tsx"
    - "src/app/painel/desdobrar/page.tsx"
    - "src/components/portal/BeneficiamentoSplitConsole.test.tsx"
  modified:
    - "src/components/portal/CustodyTransferConsole.tsx"
    - "src/app/painel/transferir/page.tsx"
    - "src/components/portal/CustodyTransferConsole.test.tsx"
    - "src/app/painel/page.tsx"

key-decisions:
  - "Grouped certificate_splits rows by split_batch_id sorted newest batch first so batch_waste_weight_kg renders once per split batch alongside its child certificates"
  - "Maintained Mineradora-compatible select label ('Beneficiamento destinatário (aprovado)') when company.role === 'mineradora' while generalizing downstream roles to 'Empresa destinatária aprovada'"
  - "Disabled split submission inline whenever live Saldo do Bloco over-allocates or any child row with both areaM2 and thicknessMm violates [2200, 3100] kg/m3 quartzite density bounds while exempting Caco irregular entries missing thicknessMm"

patterns-established:
  - "Client-side batch split and transfer retries retain exact UUID v4 idempotencyKey across { ok: false } and rejected Promise errors and rotate solely on ok: true"
  - "Beneficiamento raw blocks (depth === 0) are filtered out of outbound transfer selects via isCertificateEligibleForOutboundTransfer and directed to /painel/desdobrar with an inline callout"

requirements-completed: [SPLIT-01, SPLIT-02, SPLIT-03, CHAIN-04]

coverage:
  - id: D1
    description: "/painel/desdobrar and BeneficiamentoSplitConsole with live Saldo do Bloco gauge, quartzite density validation, 1 cm child stamp slips, scrap remainder closeout, split_batch_id ledger, and lineage viewer"
    requirement: SPLIT-01
    verification:
      - kind: unit
        ref: "npx vitest run src/components/portal/BeneficiamentoSplitConsole.test.tsx (6/6 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Generalized 5-role /painel/transferir and CustodyTransferConsole with forward skip-allowed B2B routing, raw-block protection, skipped-stage badges, and inbound confirm/reject"
    requirement: CHAIN-04
    verification:
      - kind: unit
        ref: "npx vitest run src/components/portal/CustodyTransferConsole.test.tsx (9/9 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Updated /painel dashboard CTAs, active Phase 4 capabilities, split/closeout event summaries, and full production Next.js build verification"
    requirement: SPLIT-03
    verification:
      - kind: other
        ref: "npm test (25 files, 162/162 passed) && npm run typecheck && npm run lint && npm run build (.next/BUILD_ID present)"
        status: pass
    human_judgment: false

# Metrics
duration: 10 min
completed: 2026-11-26
status: complete
---

# Phase 4 Plan 03: Beneficiamento Splitting Console, 5-Role Downstream Transfer UI & Live /painel Summary

**Delivered `/painel/desdobrar` (`BeneficiamentoSplitConsole`), generalized 5-role `/painel/transferir` (`CustodyTransferConsole`) with forward skip-allowed routing and raw-block protection, updated `/painel` operational CTAs and split event summaries, and verified 25 Vitest suites (162/162 tests) plus production `next build`**

## Performance

- **Duration:** 10 min
- **Started:** 2026-11-26T00:43:33Z
- **Completed:** 2026-11-26T00:53:42Z
- **Tasks:** 3
- **Files modified:** 7 tracked files (3 created, 4 modified)
- **Realized diff size:** 52,334 tokens (`git diff 2b990f7..733bfcf -- ':!.planning'` chars/4 = `209338 / 4`)

## Accomplishments
- Created `BeneficiamentoSplitConsole.tsx` and `src/app/painel/desdobrar/page.tsx` (`force-dynamic`, gated by `requireApprovedCompany()` + `role === 'beneficiamento'`), supporting `1..50` batch child lots across *Serrada*, *Calibrada*, *Filete / Canjiquinha*, and *Caco irregular* presets, live stacked `Saldo do Bloco` balance gauge & metrics, live `[2200, 3100] kg/m³` quartzite density checking (with *Caco* exemption), preserved UUID `idempotencyKey` retries, 1-tap `XXX-XXX-XXXX` copy + printable **Ficha de Carimbo 1 cm**, highlighted `< 5%` or `< 50 kg` manual `"Encerrar saldo residual como perda"` modal, recursive lineage modal (`getCertificateLineageAction`), and `split_batch_id`-grouped split history showing `batch_waste_weight_kg` once per batch.
- Generalized `src/app/painel/transferir/page.tsx` and `CustodyTransferConsole.tsx` across all 5 company roles using `getAllowedTargetRoles`, `list_approved_counterparties({ p_roles: null })`, `isCertificateEligibleForOutboundTransfer`, and `describeSkippedStages` — blocking `Beneficiamento` unsplit raw blocks (`depth = 0`) from outbound transfers with a `/painel/desdobrar` callout, showing `"Etapas intermediárias opcionais — envio direto autorizado"` skipped-stage notices, generalizing inbound confirmation/rejection across `Beneficiamento`, `Importadora`, `Distribuidora`, and `Loja`, and removing all obsolete `"Fase 4"` placeholders.
- Updated `src/app/painel/page.tsx` with active Phase 4 role capabilities, `pt-BR` metadata formatting for `certificate_split`, `certificate_split_child_minted`, and `certificate_remainder_closed`, primary `/painel/desdobrar` CTA for `Beneficiamento`, and generalized `/painel/transferir` CTAs with `pendingInboundCount` badges while preserving all non-approved status gates.

## Task Commits

Each task was committed atomically on branch `gsd/phase-04-splitting-downstream-routing`:

1. **Task 1: Build BeneficiamentoSplitConsole + /painel/desdobrar page with live Saldo do Bloco, density validator, 1 cm child slip, scrap closeout, lineage viewer, and RTL tests** - `b55be21` (`feat`)
2. **Task 2: Generalize CustodyTransferConsole + /painel/transferir page for 5-role skip-allowed downstream routing and update RTL tests** - `5a131dd` (`feat`)
3. **Task 3: Update /painel dashboard with Beneficiamento /painel/desdobrar CTA, downstream /painel/transferir CTAs, split event summaries, and run full Phase 4 verification** - `733bfcf` (`feat`)

## Files Created/Modified
- `src/components/portal/BeneficiamentoSplitConsole.tsx` - Client-only Beneficiamento splitting workbench with live `Saldo do Bloco`, quartzite density check, Ficha de Carimbo 1 cm, scrap closeout modal, lineage modal, and `split_batch_id`-grouped split ledger
- `src/app/painel/desdobrar/page.tsx` - Force-dynamic Server Component enforcing `requireApprovedCompany()` + `beneficiamento` gate and seeding `companyNamesById[ctx.company.id]` before merging `list_approved_counterparties({ p_roles: null })`
- `src/components/portal/BeneficiamentoSplitConsole.test.tsx` - 693-line RTL + bundle-isolation Vitest suite (6 tests passing)
- `src/components/portal/CustodyTransferConsole.tsx` - Generalized 5-role two-party transfer console renamed to `outboundCounterparties`, enforcing raw-block protection and skipped-stage notices
- `src/app/painel/transferir/page.tsx` - Force-dynamic Server Component deriving `allowedTargetRoles` via `getAllowedTargetRoles(ctx.company.role)` and passing `outboundCounterparties`
- `src/components/portal/CustodyTransferConsole.test.tsx` - 718-line expanded RTL + bundle-isolation Vitest suite covering all 5 roles, raw-block guard, skipped stages, cancel/confirm/reject, and fallbacks (9 tests passing)
- `src/app/painel/page.tsx` - Updated live-DB `/painel` CTAs, active Phase 4 capabilities, and split/closeout `chain_events` summaries

## Decisions Made
- Grouped `certificate_splits` rows by `split_batch_id` (newest batch first) in `BeneficiamentoSplitConsole.tsx` so `batch_waste_weight_kg` appears once per batch alongside its child certificate rows rather than duplicating across every child entry.
- Preserved `"Beneficiamento destinatário (aprovado)"` field label for `mineradora` while using `"Empresa destinatária aprovada"` for downstream roles, keeping Phase 3 accessibility selectors intact alongside Phase 4 generalizations.

## Deviations from Plan

None - plan executed cleanly; aligned property references (`result.split` in `SplitActionResult` from `src/app/painel/desdobrar/actions.ts` and `balance.overAllocated` in `BlockMassBalanceResult` from `src/lib/validation/split.ts`) with actual Wave 2 contracts read before implementation.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Phase 4 is complete end-to-end across SQL migrations (`0007`–`0008`), role-gated Server Actions (`/painel/desdobrar`, `/painel/transferir`), and `pt-BR` operational UI routes (`/painel`, `/painel/desdobrar`, `/painel/transferir`).
- Verified `npm test` (25 files, 162/162 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (`.next/BUILD_ID` present).

## Self-Check: PASSED
- Verified all 7 created/modified files exist on disk and contain zero stubs or `Fase 4` placeholders.
- Verified all 3 task commits (`b55be21`, `5a131dd`, `733bfcf`) exist as ancestors of `HEAD` on `gsd/phase-04-splitting-downstream-routing`.
- Verified `npm test` (25 files, 162/162 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0, `.next/BUILD_ID` verified).

---
*Phase: 04-splitting-downstream-routing*
*Completed: 2026-11-26*
