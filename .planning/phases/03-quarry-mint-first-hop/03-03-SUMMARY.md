---
phase: 03-quarry-mint-first-hop
plan: '03'
subsystem: ui
tags: [nextjs, react, tailwind, rtl, vitest, print-css, idempotency, pt-br]

# Dependency graph
requires:
  - phase: 03-quarry-mint-first-hop
    provides: "Migrations 0005–0006, Database types, isomorphic mint/transfer Zod schemas, and getUser()-verified Server Actions (mintOriginBlockAction, initiateTransferAction, cancelTransferAction, confirmTransferAction, rejectTransferAction)"
provides:
  - "Print stylesheet rules (@media print) in src/app/globals.css isolating .stamp-slip-sheet for single-page Ficha de Carimbo 1 cm slips"
  - "Client-only MineradoraMintConsole + dynamic /painel/emitir route with lean 3G quarry form, preserved UUIDv4 idempotencyKey retries, 1-tap XXX-XXX-XXXX copy, and printable Ficha de Carimbo 1 cm modal"
  - "Client-only CustodyTransferConsole + dynamic /painel/transferir route with Beneficiamento-only outbound list, pending cancel, confirm receipt, mandatory >=5-char reject modal, per-transfer Record<string, string> idempotency keys, and safe undefined lookup fallbacks"
  - "Updated dynamic /painel dashboard with live RLS-scoped minted/custody/transfer metrics, approved-only role CTAs to /painel/emitir and /painel/transferir, and merged governance + certificate chain_events"
  - "RTL + client-isolation Vitest suites (MineradoraMintConsole.test.tsx & CustodyTransferConsole.test.tsx, 10 new assertions) and clean Next.js 16 production build"
affects: [phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 35477
  tasks: 3
  commits: 3
  plan_head_before: 6e216632f3d01b97022e3d87786c5a6a1e249b0f
  plan_head_after: f476b3f7fc6fa1e48e1fee61cc72f378f24684c3

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Browser-safe createIdempotencyKey() using crypto.randomUUID() with RFC 4122 v4 crypto.getRandomValues fallback; MineradoraMintConsole rotates only on ok: true while CustodyTransferConsole tracks per-operation Record<string, string> entries keyed by ${operation}:${transferId} plus a dedicated outbound key"
    - "Safe optional dictionary lookups with clean pt-BR fallback labels when companyNamesById[id] or certificatesById[id] is undefined (suspended counterparties or post-rejection/cancellation RLS visibility)"
    - "Dedicated .stamp-slip-overlay / .stamp-slip-sheet modal paired with .print-hidden chrome wrapper and @media print rules for clean 1 cm ink-stamp slips via window.print()"

key-files:
  created:
    - "src/components/portal/MineradoraMintConsole.tsx"
    - "src/components/portal/MineradoraMintConsole.test.tsx"
    - "src/app/painel/emitir/page.tsx"
    - "src/components/portal/CustodyTransferConsole.tsx"
    - "src/components/portal/CustodyTransferConsole.test.tsx"
    - "src/app/painel/transferir/page.tsx"
  modified:
    - "src/app/globals.css"
    - "src/app/painel/page.tsx"

key-decisions:
  - "Seeded per-transfer client idempotency keys in a Record<string, string> keyed by ${operation}:${transferId} (plus an independent outbound initiation key) and rotated strictly the succeeded entry on ok: true so flaky 3G retries on one transfer never perturb sibling pending transfers"
  - "Wrapped MineradoraMintConsole's non-modal UI in .print-hidden only while the Ficha de Carimbo 1 cm slip modal is open and placed .print-hidden on /painel/emitir chrome + modal action buttons so window.print() isolates the 1 cm stamp sheet"
  - "Resolved missing companyNamesById[id] and certificatesById[id] references via explicit pt-BR fallback labels so post-rejection/cancellation transfer history (where receiver RLS no longer exposes the certificate) and suspended counterparties render gracefully"

patterns-established:
  - "All 'use client' operational consoles under src/components/portal/ remain free of server-only, @/lib/supabase/(server|admin), and Node built-ins, verified by source-inspection Vitest assertions"
  - "Every Intl.DateTimeFormat('pt-BR', ...) call pins timeZone: 'America/Sao_Paulo' for deterministic Brasília timestamps"

requirements-completed: [MINT-01, MINT-02, MINT-03, CHAIN-01, CHAIN-02, CHAIN-03]

coverage:
  - id: D1
    description: "Print CSS (@media print), MineradoraMintConsole, and dynamic Mineradora-gated /painel/emitir route with 3G idempotency retry safety, 1-tap XXX-XXX-XXXX copy, and Ficha de Carimbo 1 cm slip"
    requirement: MINT-02
    verification:
      - kind: unit
        ref: "npx vitest run src/components/portal/MineradoraMintConsole.test.tsx (5/5 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "CustodyTransferConsole and dynamic /painel/transferir route enforcing Beneficiamento-only outbound list, pending cancel, confirm receipt, mandatory >=5-char reject modal, per-transfer idempotencyKey state, and undefined lookup fallbacks"
    requirement: CHAIN-02
    verification:
      - kind: unit
        ref: "npx vitest run src/components/portal/CustodyTransferConsole.test.tsx (5/5 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Live RLS-scoped operational metrics, approved-only role CTAs, and merged governance + certificate chain_events on /painel with full Phase 3 verification"
    requirement: CHAIN-03
    verification:
      - kind: other
        ref: "npm test (21 files, 130/130 passed) && npm run typecheck && npm run lint && npm run build (PHASE3_BUILD_OK)"
        status: pass
    human_judgment: false

# Metrics
duration: 7 min
completed: 2026-11-25
status: complete
---

# Phase 3 Plan 03: Quarry Minting UI, First-Hop Custody Transfer UI & Operational Dashboard Summary

**Delivered the mobile-responsive `pt-BR` operational UI for Phase 3 across `/painel`, `/painel/emitir`, and `/painel/transferir`, featuring 3G-safe `idempotencyKey` retries, 1-tap `XXX-XXX-XXXX` copying, printable `@media print` "Ficha de Carimbo 1 cm" slips, mandatory `Mineradora -> Beneficiamento` two-party handoffs, and 10 new RTL/isolation assertions passing alongside `next build`**

## Performance

- **Duration:** 7 min
- **Started:** 2026-11-25T21:59:55Z
- **Completed:** 2026-11-25T22:07:19Z
- **Tasks:** 3
- **Files modified:** 8 tracked files (6 created, 2 modified)
- **Realized diff size:** 35,477 tokens (`git diff 6e21663..f476b3f` chars/4 = `141911 / 4`)

## Accomplishments
- Appended `@media print` rules to `src/app/globals.css`, created `'use client'` `src/components/portal/MineradoraMintConsole.tsx` (907 lines) and `export const dynamic = 'force-dynamic'` `src/app/painel/emitir/page.tsx` enforcing `requireApprovedCompany()` + `role === 'mineradora'`, implementing lean 3G quarry entry (preset/custom variety, quarry lot ref, weight, collapsible optional area/dimensions/notes), UUIDv4 `idempotencyKey` preservation across failures with `crypto.getRandomValues` fallback, 1-tap formatted clipboard copy, and the printable **"Ficha de Carimbo 1 cm"** slip (`window.print()`, OCR-B/DIN 1451 & solvent-ink guidance).
- Created `'use client'` `src/components/portal/CustodyTransferConsole.tsx` (1,215 lines) and `export const dynamic = 'force-dynamic'` `src/app/painel/transferir/page.tsx` enforcing `requireApprovedCompany()` and `list_approved_counterparties`, restricting `Mineradora` outbound transfers strictly to approved `Beneficiamento` companies, supporting pending outbound cancellation, `Beneficiamento` physical receipt confirmation, mandatory `>= 5`-char rejection modal (`role="alert"` inline guard), per-transfer `Record<string, string>` idempotency keys (`${operation}:${transferId}`), and safe `pt-BR` fallbacks when counterparty/certificate lookups are undefined.
- Updated `src/app/painel/page.tsx` keeping all `pending`/`rejected`/`suspended` gates locked out while surfacing live PostgreSQL RLS counts (*Blocos Emitidos*, *Em Custódia*, *Envios Pendentes*, *Recebimentos Pendentes*), role-aware CTAs to `/painel/emitir` and `/painel/transferir`, active capability descriptions, and merged `company` + `certificate` `chain_events` timelines using `CERTIFICATE_EVENT_LABELS` and `formatCertificateCode`.
- Authored `MineradoraMintConsole.test.tsx` (360 lines, 5/5 passing) and `CustodyTransferConsole.test.tsx` (402 lines, 5/5 passing), passing all 21 Vitest files (130/130 tests), `tsc --noEmit`, `eslint .`, and `next build` (`PHASE3_BUILD_OK`).

## Task Commits

Each task was committed atomically on branch `gsd/phase-03-quarry-mint-first-hop`:

1. **Task 1 (tracer): Add @media print CSS, build MineradoraMintConsole + /painel/emitir page with 3G idempotency retry & 1 cm Ficha de Carimbo slip, and pass RTL tests** - `c9a25d9` (`feat`)
2. **Task 2: Build CustodyTransferConsole + /painel/transferir page for mandatory Mineradora -> Beneficiamento two-party handoffs and pass RTL tests** - `ba24a52` (`feat`)
3. **Task 3: Wire live custody/transfer counts, operational links, and certificate chain_events into /painel and run full Phase 3 verification** - `f476b3f` (`feat`)

## Files Created/Modified
- `src/app/globals.css` - Appended `@media print` rules hiding chrome/navigation/toasters and formatting `.stamp-slip-overlay` + `.stamp-slip-sheet`
- `src/components/portal/MineradoraMintConsole.tsx` - Client quarry minting console with preserved UUIDv4 3G retry keys, custom variety toggle, 1-tap `XXX-XXX-XXXX` copy, and Ficha de Carimbo 1 cm print modal
- `src/components/portal/MineradoraMintConsole.test.tsx` - RTL + source-isolation Vitest suite testing formatting, retry key preservation/rotation, `getRandomValues` fallback, clipboard copy, `window.print()`, and `America/Sao_Paulo` pinning
- `src/app/painel/emitir/page.tsx` - `force-dynamic` Server Component guarding `/painel/emitir` with `requireApprovedCompany()` + `role === 'mineradora'`
- `src/components/portal/CustodyTransferConsole.tsx` - Client two-party first-hop console with `Beneficiamento`-only selector, pending cancel, confirm receipt, mandatory-reason reject modal, `Record<string, string>` per-transfer keys, and undefined lookup fallbacks
- `src/components/portal/CustodyTransferConsole.test.tsx` - RTL + source-isolation Vitest suite testing outbound filtering, retry key preservation, cancel/confirm/reject flows, suspended/post-rejection fallbacks, and `America/Sao_Paulo` pinning
- `src/app/painel/transferir/page.tsx` - `force-dynamic` Server Component loading RLS-scoped certificates/transfers and `list_approved_counterparties`
- `src/app/painel/page.tsx` - Updated live-DB `/painel` with operational counts, approved-only role CTAs, and merged governance + certificate `chain_events`

## Decisions Made
- Applied all checker advisories directly: per-transfer UUIDv4 keys stored in `Record<string, string>` (`${operation}:${transferId}`) with `crypto.getRandomValues` fallback and single-entry rotation on `ok: true`; safe optional lookups on `companyNamesById` and `certificatesById` with clean `pt-BR` fallback labels; and strict `timeZone: 'America/Sao_Paulo'` pinning and zero server/Node imports in client components.
- Kept `lastMinted` highlighted in a dedicated result banner with immediate copy/print/transfer actions while delegating authoritative minted list updates to `router.refresh()`.

## Deviations from Plan

None - plan executed exactly as written (with all Wave 3 checker advisories incorporated cleanly).

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Phase 3 (`03-01`, `03-02`, `03-03`) is implementation-complete and verified end-to-end (`npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` all pass on `gsd/phase-03-quarry-mint-first-hop`), ready for orchestrator Phase 3 verification (`03-VERIFICATION.md`), tracking updates, and fast-forward merge before Phase 4 (`Parent-Child Lot Splitting, Mass Balance & Downstream Routing`).

## Self-Check: PASSED
- Verified all 8 created/modified files exist on disk (`src/app/globals.css`, `src/components/portal/MineradoraMintConsole.tsx`, `src/components/portal/MineradoraMintConsole.test.tsx`, `src/app/painel/emitir/page.tsx`, `src/components/portal/CustodyTransferConsole.tsx`, `src/components/portal/CustodyTransferConsole.test.tsx`, `src/app/painel/transferir/page.tsx`, `src/app/painel/page.tsx`).
- Verified zero stub markers (`TODO`, `FIXME`, `coming soon`, `not available`, empty UI data placeholders) in created/modified files.
- Verified all 3 task commits (`c9a25d9`, `ba24a52`, `f476b3f`) are ancestors of `HEAD` on `gsd/phase-03-quarry-mint-first-hop` (`git rev-list --count 6e216632f3d01b97022e3d87786c5a6a1e249b0f..HEAD` = `3`).
- Verified `npm test` (21 files, 130/130 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0 with `.next/BUILD_ID`, building `/painel`, `/painel/emitir`, and `/painel/transferir`).

---
*Phase: 03-quarry-mint-first-hop*
*Completed: 2026-11-25*
