---
phase: 01-ocr-stamp-spike
plan: '03'
subsystem: ui
tags: [nextjs, react, react-image-crop, ocr, tesseract, benchmark, damm, vitest]

# Dependency graph
requires:
  - phase: 01-ocr-stamp-spike
    provides: "Damm validator (src/lib/damm/damm.ts), 1:6 RGB cropper (crop.ts), adaptive preprocessor (preprocess.ts), OCR adapters & registry"
provides:
  - "Environment-gated POST /api/spike/ocr BFF Route Handler (<= 300 KB cap, MIME check, force-dynamic)"
  - "Mobile-first pt-BR /spike/ocr capture, 1:6 ReactCrop, side-by-side OCR comparison, and explicit 1-tap Damm confirmation UI"
  - "Deterministic 36-image synthetic stone-edge dataset generator, manifest.json, and CLI benchmark runner"
  - "01-BENCHMARK-REPORT.md (36 synthetic measurements + pending >=30 physical quarry checklist) and provisional 01-STAMP-SPEC.md"
affects: [phase-2, phase-3, phase-5]

# Actuals (#2632)
actuals:
  tokens: 28560
  tasks: 3
  commits: 3
  plan_head_before: 3e280fc3eb0df21689145f3771d24388f0812eca
  plan_head_after: 025db43a2f57860495c9331af85668d099a1ce47

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Environment-gated spike route & page (export const dynamic = 'force-dynamic'; 404/notFound() when disabled in production)"
    - "Browser-only capture workbench (<input capture=\"environment\"> + 1:6 ReactCrop + RGB/preprocessed strip preview + Promise.allSettled server/Worker OCR)"
    - "Explicit human-in-the-loop Damm confirmation ('Usar leitura' populates input only; never auto-submits)"
    - "Pure-Node deterministic PNG fixture generator (node:zlib + mulberry32 + cdigit) paired with sequential CLI benchmark runner"

key-files:
  created:
    - "src/app/api/spike/ocr/route.ts"
    - "src/app/api/spike/ocr/route.test.ts"
    - "src/app/spike/ocr/page.tsx"
    - "src/components/spike/OcrSpikeWorkbench.tsx"
    - "src/components/spike/OcrSpikeWorkbench.test.tsx"
    - "scripts/generate-synthetic-stones.mjs"
    - "scripts/ocr-benchmark.ts"
    - "spikes/ocr/dataset/manifest.json"
    - ".planning/phases/01-ocr-stamp-spike/01-BENCHMARK-REPORT.md"
    - ".planning/phases/01-ocr-stamp-spike/01-STAMP-SPEC.md"
  modified: []

key-decisions:
  - "Separated server cloud OCR dispatch (/api/spike/ocr running google-vision + gemini) from client Web Worker OCR (tesseract-browser.ts) via Promise.allSettled so browser bundles contain zero Node built-ins"
  - "Pinned deterministic generatedAt epoch in spikes/ocr/dataset/manifest.json so repeated npm run spike:generate checks stay byte-for-byte reproducible without dirtying git status"
  - "Kept Google Cloud Vision and Gemini as honest not_configured entries in 01-BENCHMARK-REPORT.md while gating production provider lock on the >=30-photo physical quarry Field Benchmark Checklist"

patterns-established:
  - "Non-auto-submit OCR confirmation pattern: cropped stone-edge strip displayed directly above inputMode='numeric' field with live Damm check and explicit submit action"
  - "Stratified synthetic + physical OCR manifest contract indexing surface/condition/lighting/device and groundTruthCode"

requirements-completed: [SPIKE-01, SPIKE-02]

coverage:
  - id: D1
    description: "Gated POST /api/spike/ocr Route Handler, dynamic pt-BR /spike/ocr shell, browser-pure OcrSpikeWorkbench, and 8 passing Node/RTL Vitest tests"
    requirement: "SPIKE-01"
    verification:
      - kind: unit
        ref: "npx vitest run src/app/api/spike/ocr/route.test.ts src/components/spike/OcrSpikeWorkbench.test.tsx (8/8 passed)"
        status: pass
      - kind: other
        ref: "npm run typecheck && npm run lint && npm run build"
        status: pass
    human_judgment: false
  - id: D2
    description: "Deterministic 36-image synthetic stone-edge dataset generator, manifest.json (36 items < 300 KB), and sequential CLI OCR benchmark runner"
    requirement: "SPIKE-01"
    verification:
      - kind: integration
        ref: "npm run spike:generate && npm run spike:benchmark (36/36 fixtures verified, 28/36 exact-match for preprocessed tesseract-node, 0 Damm FP)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Provisional 1 cm physical ink-stamp spec (01-STAMP-SPEC.md) and empirical benchmark report with pending >=30-photo quarry Field Benchmark Checklist (01-BENCHMARK-REPORT.md)"
    requirement: "SPIKE-02"
    verification:
      - kind: other
        ref: "test -s .planning/phases/01-ocr-stamp-spike/01-BENCHMARK-REPORT.md && test -s .planning/phases/01-ocr-stamp-spike/01-STAMP-SPEC.md"
        status: pass
    human_judgment: true
    rationale: "Physical >=30-photo quarry capture across iOS Safari, Android Chrome, and WhatsApp WebView with active Google Cloud Vision and Gemini API credentials remains a manual field step documented in 01-BENCHMARK-REPORT.md Section 2."

# Metrics
duration: 8 min
completed: 2026-11-25
status: complete
---

# Phase 1 Plan 03: Gated `/spike/ocr` Workbench, Synthetic Benchmark & Stamp Spec Summary

**Environment-gated `POST /api/spike/ocr` + `/spike/ocr` mobile capture/comparison workbench (`OcrSpikeWorkbench.tsx`), deterministic `36`-image synthetic stone-edge generator & CLI benchmark (`28/36 = 77.8%` preprocessed Tesseract, `0` Damm FP), `01-BENCHMARK-REPORT.md`, and provisional `01-STAMP-SPEC.md`**

## Performance

- **Duration:** 8 min
- **Started:** 2026-11-25T17:18:34Z
- **Completed:** 2026-11-25T17:26:12Z
- **Tasks:** 3 (Task 1 tracer, Task 2 auto, Task 3 auto)
- **Files modified:** 10 tracked files created (+ gitignored `spikes/ocr/dataset/images/*.png` and `spikes/ocr/results/latest-benchmark.json`)
- **Realized diff size:** 28,560 tokens (`114,241` chars / 4 across `3e280fc..025db43`)

## Accomplishments
- Implemented `src/app/api/spike/ocr/route.ts` (`force-dynamic`, runtime `ENABLE_OCR_SPIKE` / non-production gate returning `404`, MIME validation returning `415`, `<= 307,200` byte guard returning `413`, and `runOcrBenchmarkForImage` for `google-vision` + `gemini`), `src/app/spike/ocr/page.tsx`, and browser-pure `src/components/spike/OcrSpikeWorkbench.tsx` with `<input type="file" accept="image/*" capture="environment">`, `1:6` `ReactCrop`, RGB + preprocessed strip previews, parallel server/Worker OCR comparison cards, and non-auto-submit 1-tap confirmation (**"Confirmar código manualmente"**), verified by 8 new Vitest tests (`47/47` total across 6 test files).
- Built `scripts/generate-synthetic-stones.mjs` (pure Node `node:zlib` + `mulberry32` + `cdigit` generating `36` deterministic `720×120 px` `< 300 KB` quartzite edge PNGs across `rough`/`sawn` × `dry`/`wet`/`dusty` × `shade`/`glare` × `ios`/`android`/`whatsapp` plus `spikes/ocr/dataset/manifest.json`) and `scripts/ocr-benchmark.ts` computing exact-match rate, Damm-valid rate, Damm false-positive count, edit-distance `<= 1` rate, `p50`/`p95` latency, BRL/1k cost, and stratified breakdowns.
- Ran the full verification pipeline (`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run spike:generate`, `npm run spike:benchmark`) and published `01-BENCHMARK-REPORT.md` (recording exact measured synthetic results: Tesseract `28/36 = 77.8%`, `p50 = 395 ms`, `p95 = 440 ms`, `0` Damm FP, `rough = 10/18 (55.6%)` vs `sawn = 18/18 (100.0%)`; Vision/Gemini `not_configured`, separated honestly from the `>= 30`-photo quarry `Field Benchmark Checklist`) and provisional `01-STAMP-SPEC.md` (`10` digits `XXX-XXX-XXXX`, `OCR-B` / `DIN 1451`, solvent black pigment ink, `15–20 cm` framing).

## Task Commits

Each task was committed atomically on branch `gsd/phase-01-ocr-stamp-spike`:

1. **Task 1: Implement gated POST /api/spike/ocr Route Handler and mobile-first pt-BR /spike/ocr capture/comparison workbench** - `6d8287a` (`feat`)
2. **Task 2: Build deterministic 36-image synthetic stone-edge dataset generator and CLI benchmark runner** - `5603fbd` (`feat`)
3. **Task 3: Execute full test/typecheck/lint/build/benchmark pipeline and author 01-BENCHMARK-REPORT.md and 01-STAMP-SPEC.md** - `025db43` (`docs`)

## Files Created/Modified
- `src/app/api/spike/ocr/route.ts`, `src/app/api/spike/ocr/route.test.ts` - `force-dynamic` BFF endpoint gating spike access, enforcing MIME & `<= 300 KB` caps, and 5 Node-env Vitest tests
- `src/app/spike/ocr/page.tsx` - Dynamic `pt-BR` Server Component mounting `/spike/ocr` (`notFound()` when disabled in production)
- `src/components/spike/OcrSpikeWorkbench.tsx`, `src/components/spike/OcrSpikeWorkbench.test.tsx` - Browser-pure mobile capture, `1:6` `ReactCrop`, RGB + thresholded strip previews, side-by-side comparison cards, explicit 1-tap manual confirmation UI, and 3 RTL Vitest tests
- `scripts/generate-synthetic-stones.mjs`, `spikes/ocr/dataset/manifest.json` - Deterministic 36-image synthetic quartzite edge generator (`720×120 px` RGB PNGs with OCR-B-inspired SDF glyphs) and indexed manifest
- `scripts/ocr-benchmark.ts` - Sequential CLI benchmark runner emitting `spikes/ocr/results/latest-benchmark.json` (gitignored) and stdout summary tables
- `.planning/phases/01-ocr-stamp-spike/01-BENCHMARK-REPORT.md` - Exact measured synthetic benchmark report + pending `>= 30`-photo physical quarry `Field Benchmark Checklist`
- `.planning/phases/01-ocr-stamp-spike/01-STAMP-SPEC.md` - Provisional 10-digit (`XXX-XXX-XXXX`), `OCR-B` / `DIN 1451`, solvent black pigment ink, pre-saw arrival photo, and `15–20 cm` camera framing specification

## Decisions Made
- Kept `OcrSpikeWorkbench.tsx` strictly browser-safe by dispatching `google-vision` and `gemini` via `POST /api/spike/ocr` in parallel (`Promise.allSettled`) with client-side `recognizeWithTesseractBrowser`, verified by static source check and Next.js Turbopack production build.
- Pinned a deterministic `generatedAt` timestamp in `spikes/ocr/dataset/manifest.json` so re-running `npm run spike:generate` during verification does not dirty tracked files.
- Reported `google-vision` and `gemini` honestly as `not_configured` without API keys in sandbox, keeping final production OCR engine lock gated on the `>= 30`-photo quarry `Field Benchmark Checklist`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Broadened `isBlobLike` parameter type in `route.ts` to `unknown`**
- **Found during:** Task 1 (`npm run typecheck`)
- **Issue:** `tsc --noEmit` rejected `value is Blob` predicate on `FormDataEntryValue | null` (`TS2677` because `Blob` lacks `File`-specific `name`/`lastModified` properties).
- **Fix:** Changed `isBlobLike(value: unknown): value is Blob` while retaining runtime `arrayBuffer` and `size` duck-type checks.
- **Files modified:** `src/app/api/spike/ocr/route.ts`
- **Verification:** `npm run typecheck` and `route.test.ts` passed (`5/5`).
- **Committed in:** `6d8287a` (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 TypeScript type-predicate fix)
**Impact on plan:** Trivial type-safety fix required for strict TypeScript compilation; no scope or behavior change.

## Issues Encountered
- Initial `01-BENCHMARK-REPORT.md` draft cited `422/510 ms` from the pre-report benchmark run; Task 3's final `npm run spike:benchmark` pass measured `395/440 ms` (`executedAt: 2026-11-25T17:25:18.255Z`), so `01-BENCHMARK-REPORT.md` was synced verbatim to `spikes/ocr/results/latest-benchmark.json` and `npm test && npm run typecheck && npm run lint && npm run build && npm run spike:generate` was re-verified before committing.

## User Setup Required
To benchmark cloud OCR adapters against real stamped stones (`01-BENCHMARK-REPORT.md` Section 2):
- Configure server-only `.env.local` values: `ENABLE_OCR_SPIKE=true`, `GOOGLE_CLOUD_VISION_API_KEY=...`, `GEMINI_API_KEY=...`.
- Capture `>= 30` real 1 cm stone-edge photos via `/spike/ocr` and run `npm run spike:benchmark -- --manifest <field-manifest.json>`.

## Next Phase Readiness
- Phase 1 Walking Skeleton and spike workbench are complete (`47/47` Vitest tests, `tsc --noEmit`, `eslint .`, `next build`, `spike:generate`, and `spike:benchmark` all passing).
- Ready for Phase 2 (`Company Onboarding, Auth Hardening & Central Admin Vetting`) while keeping `CERT_CODE_LENGTH` parameterized until the physical quarry field checklist signs off on `10` vs. `12` digits and the production OCR engine prior to Phase 3 SQL lock and Phase 5 `/api/ocr`.

## Self-Check: PASSED
- Verified all 10 created tracked files (`src/app/api/spike/ocr/route.ts`, `src/app/api/spike/ocr/route.test.ts`, `src/app/spike/ocr/page.tsx`, `src/components/spike/OcrSpikeWorkbench.tsx`, `src/components/spike/OcrSpikeWorkbench.test.tsx`, `scripts/generate-synthetic-stones.mjs`, `scripts/ocr-benchmark.ts`, `spikes/ocr/dataset/manifest.json`, `01-BENCHMARK-REPORT.md`, `01-STAMP-SPEC.md`) exist on disk.
- Verified gitignored `spikes/ocr/dataset/images/stone-01.png..stone-36.png` and `spikes/ocr/results/latest-benchmark.json` exist locally and remain untracked in git.
- Verified all 3 task commits (`6d8287a`, `5603fbd`, `025db43`) exist as ancestors of `HEAD` on `gsd/phase-01-ocr-stamp-spike`.
- Verified `npm test` (`6` files, `47/47` passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), `npm run build` (exit 0), `npm run spike:generate` (36/36), and `npm run spike:benchmark` (36/36).

---
*Phase: 01-ocr-stamp-spike*
*Completed: 2026-11-25*
