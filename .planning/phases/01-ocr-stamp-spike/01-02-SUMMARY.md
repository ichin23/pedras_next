---
phase: 01-ocr-stamp-spike
plan: '02'
subsystem: ocr
tags: [canvas, adaptive-threshold, tesseract.js, sharp, google-cloud-vision, gemini, zod, vitest]

# Dependency graph
requires:
  - phase: 01-ocr-stamp-spike
    provides: "Next.js 16 + Vitest workspace and configurable Damm module (src/lib/damm/damm.ts)"
provides:
  - "Memory-safe 1:6 RGB JPEG canvas cropper (< 300 KB, <= 1200x200px, ImageBitmap.close + 1x1 canvas teardown) in src/lib/ocr/crop.ts"
  - "Isomorphic Rec.601 grayscale, percentile contrast stretch, and Bradley integral-image adaptive thresholding preprocessor for Tesseract only in src/lib/ocr/preprocess.ts"
  - "Isomorphic OcrProvider contract, BRL/1k cost estimator, and Damm-prioritized candidate ranking in src/lib/ocr/types.ts"
  - "Server/CLI OCR adapters (Google Cloud Vision TEXT_DETECTION REST, Gemini Flash-Lite @google/genai, sharp-backed tesseract-node.ts) and browser-pure tesseract-browser.ts"
  - "Env-gated OcrProvider registry (src/lib/ocr/registry.ts) running tesseract locally with zero keys"
affects: [01-03, phase-3, phase-5]

# Actuals (#2632)
actuals:
  tokens: 21573
  tasks: 2
  commits: 4
  plan_head_before: 3492a2a674eea63358a3f06807853e7abb410d75
  plan_head_after: bf84db75dc89611f4201a141846f8f13542ce2c8

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "RGB JPEG < 300 KB strip cropper (Vision/Gemini) isolated from Tesseract-only grayscale + percentile contrast stretch + Bradley integral-image adaptive thresholding"
    - "Physical separation of browser-pure tesseract-browser.ts (zero Node built-ins) from sharp + node:fs/node:path tesseract-node.ts"
    - "Runtime typeof window !== 'undefined' guard across cloud/Node OCR adapters and registry (without importing 'server-only' so CLI tsx scripts execute cleanly)"

key-files:
  created:
    - "src/lib/ocr/crop.ts"
    - "src/lib/ocr/preprocess.ts"
    - "src/lib/ocr/crop.test.ts"
    - "src/lib/ocr/preprocess.test.ts"
    - "src/lib/ocr/types.ts"
    - "src/lib/ocr/providers/google-vision.ts"
    - "src/lib/ocr/providers/gemini.ts"
    - "src/lib/ocr/providers/tesseract-browser.ts"
    - "src/lib/ocr/providers/tesseract-node.ts"
    - "src/lib/ocr/registry.ts"
    - "src/lib/ocr/ocr-providers.test.ts"
  modified: []

key-decisions:
  - "Typed registry env argument as Record<string, string | undefined> rather than NodeJS.ProcessEnv because Next.js global.d.ts requires NODE_ENV on ProcessEnv, allowing clean getEnabledOcrProviders({}) env-gating calls"
  - "Configured cacheMethod: 'none' in tesseract-node.ts so local public/tessdata/eng.traineddata.gz runs never write stray eng.traineddata files into the repository working directory"
  - "Used dependency-injected createBitmap/createCanvas hooks in crop.ts and preprocess.ts alongside browser defaults so jsdom Vitest tests deterministically exercise adaptive fallback compression and finally memory teardown"

patterns-established:
  - "Never auto-mutate invalid Damm candidates: buildProviderResult ranks valid candidates ahead of invalid ones while preserving rawText and all candidate validity flags"
  - "Always run ImageBitmap.close() + 1x1 canvas teardown and Tesseract worker.terminate() inside finally blocks"

requirements-completed: [SPIKE-01, SPIKE-02]

coverage:
  - id: D1
    description: "Memory-safe 1:6 RGB JPEG cropper (< 300 KB, <= 1200x200px, adaptive quality/scale fallback, finally teardown) and 7 passing Vitest assertions"
    requirement: "SPIKE-02"
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/ocr/crop.test.ts (7/7 passed)"
        status: pass
    human_judgment: false
  - id: D2
    description: "Isomorphic Rec.601 grayscale, percentile contrast stretch, and Bradley integral-image adaptive thresholding preprocessor for Tesseract only with 8 passing Vitest assertions"
    requirement: "SPIKE-01"
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/ocr/preprocess.test.ts (8/8 passed)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Pluggable OcrProvider contract, Cloud Vision TEXT_DETECTION, Gemini Flash-Lite @google/genai, isolated browser/Node Tesseract adapters, and env-gated registry with 10 passing Node-env Vitest assertions"
    requirement: "SPIKE-01"
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/ocr/ocr-providers.test.ts (10/10 passed)"
        status: pass
    human_judgment: false

# Metrics
duration: 9 min
completed: 2026-11-25
status: complete
---

# Phase 1 Plan 02: OCR Cropper, Preprocessor, Provider Adapters & Registry Summary

**Memory-safe 1:6 RGB `<canvas>` cropper (`< 300 KB`), Bradley adaptive-threshold Tesseract preprocessor, Google Vision / Gemini Flash-Lite / separated browser & Node Tesseract adapters, and env-gated `OcrProvider` registry with 25 new passing Vitest tests (39 total)**

## Performance

- **Duration:** 9 min
- **Started:** 2026-11-25T17:08:05Z
- **Completed:** 2026-11-25T17:16:38Z
- **Tasks:** 2 (TDD RED -> GREEN per task)
- **Files modified:** 11 created
- **Realized diff size:** 21,573 tokens (`86,292` chars / 4 across `3492a2a..bf84db7`)

## Accomplishments
- Implemented `src/lib/ocr/crop.ts` (`ROI_ASPECT_RATIO = 6`, `MAX_STRIP_WIDTH = 1200`, `MAX_STRIP_HEIGHT = 200`, `DEFAULT_JPEG_QUALITY = 0.85`, `MAX_OCR_PAYLOAD_BYTES = 307200`) producing full-color RGB JPEGs via adaptive `[0.85, 0.72, 0.58, 0.45]` quality and `[1, 0.8, 0.6]` scale fallback while guaranteeing `ImageBitmap.close()` and `1x1` canvas teardown inside `finally`.
- Implemented `src/lib/ocr/preprocess.ts` (zero Node built-ins) performing Rec.601 luminance conversion (`toGrayscale`), NaN-safe percentile clipping (`stretchContrast`), and Bradley integral-image local mean thresholding (`adaptiveThreshold`) that preserves dark digits across both shaded and sunlit glare stone halves (`preprocessRgbaForTesseract` + `preprocessBlobForTesseract`).
- Implemented `src/lib/ocr/types.ts`, `google-vision.ts`, `gemini.ts`, browser-pure `tesseract-browser.ts` (zero Node built-ins or `sharp`), `sharp`-backed `tesseract-node.ts` (using local `public/tessdata/eng.traineddata.gz` + `cacheMethod: 'none'`), and `src/lib/ocr/registry.ts` with `typeof window !== 'undefined'` runtime guards, verified by 39 passing Vitest tests, `tsc --noEmit`, and `eslint .`, plus a real `npx tsx` end-to-end smoke check of `recognizeWithTesseractNode` on an in-memory PNG.

## Task Commits

Each TDD phase was committed atomically on branch `gsd/phase-01-ocr-stamp-spike`:

1. **Task 1 (RED): Add failing Vitest suites for 1:6 cropper and Tesseract preprocessor** - `35998ec` (`test`)
2. **Task 1 (GREEN): Implement 1:6 RGB canvas cropper and adaptive-threshold preprocessor** - `9e409cb` (`feat`)
3. **Task 2 (RED): Add failing Node-env Vitest tests for OCR adapters and registry** - `25f975a` (`test`)
4. **Task 2 (GREEN): Implement OCR provider adapters, separated Tesseract workers, and registry** - `bf84db7` (`feat`)

## Files Created/Modified
- `src/lib/ocr/crop.ts`, `src/lib/ocr/crop.test.ts` - 1:6 ROI strip clamping, target scaling, `< 300 KB` adaptive RGB JPEG compression, `finally` teardown, and 7 unit tests (`268` test lines)
- `src/lib/ocr/preprocess.ts`, `src/lib/ocr/preprocess.test.ts` - Rec.601 grayscale, percentile contrast stretch, Bradley integral-image adaptive thresholding, browser PNG helper, and 8 unit tests including glare-gradient verification (`265` test lines)
- `src/lib/ocr/types.ts` - Isomorphic `OcrProvider` types, BRL/1k cost estimation (`OCR_COST_BRL_PER_1K`, `getUsdToBrlRate`), and Damm-ranked candidate builder (`buildProviderResult`)
- `src/lib/ocr/providers/google-vision.ts` - Server-guarded REST `TEXT_DETECTION` adapter with 15s `AbortSignal.timeout` and graceful HTTP error capture
- `src/lib/ocr/providers/gemini.ts` - Server-guarded `@google/genai` `gemini-3.5-flash-lite` structured JSON adapter (`temperature: 0`, `z.toJSONSchema(...)`)
- `src/lib/ocr/providers/tesseract-browser.ts` - Browser-pure Web Worker wrapper importing only `tesseract.js`, `@/lib/ocr/types`, and `@/lib/ocr/preprocess` (`PSM.SINGLE_LINE`, `/tessdata`, `worker.terminate()` in `finally`)
- `src/lib/ocr/providers/tesseract-node.ts` - Server/CLI `sharp` raw RGBA -> `preprocessRgbaForTesseract` -> PNG -> local `public/tessdata` `tesseract.js` adapter (`worker.terminate()` in `finally`)
- `src/lib/ocr/registry.ts` - Env-gated `OcrProvider` registry returning `tesseract` with zero keys and structured disabled entries when `includeDisabled: true`
- `src/lib/ocr/ocr-providers.test.ts` - `// @vitest-environment node` unit suite covering env gating, Vision/Gemini/Tesseract mocks, browser isolation, and `window` guards (`461` lines, 10 tests)

## Decisions Made
- Typed `registry.ts` `env` helper parameters as `Record<string, string | undefined>` instead of `NodeJS.ProcessEnv` because Next.js's global `ProcessEnv` augmentation requires `NODE_ENV`, allowing clean zero-key `getEnabledOcrProviders({})` invocations without casts.
- Passed `cacheMethod: 'none'` in `tesseract-node.ts` so CLI/Node runs reading local `public/tessdata/eng.traineddata.gz` never write untracked `eng.traineddata` cache files to the workspace root.
- Kept dependency injection hooks (`createBitmap`, `createCanvas`, `fetchFn`, `createWorkerFn`, `preprocessBlobFn`) optional on helpers so jsdom/Node tests verify real error and `finally` teardown paths deterministically.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Broadened `registry.ts` env parameter type from `NodeJS.ProcessEnv` to `Record<string, string | undefined>`**
- **Found during:** Task 2 (`npm run typecheck` after GREEN implementation)
- **Issue:** Next.js `node_modules/next/types/global.d.ts` requires `readonly NODE_ENV` on `NodeJS.ProcessEnv`, causing TypeScript `TS2345` errors on `getEnabledOcrProviders({})` and `runOcrBenchmarkForImage(..., { env: {} })`.
- **Fix:** Exported `type OcrEnv = Record<string, string | undefined>` in `src/lib/ocr/registry.ts` and used it for `getOcrProviders`, `getEnabledOcrProviders`, and `RunOcrBenchmarkOptions.env`.
- **Files modified:** `src/lib/ocr/registry.ts`
- **Verification:** `npm run typecheck` exited 0 with zero errors.
- **Committed in:** `bf84db7` (Task 2 GREEN commit)

---

**Total deviations:** 1 auto-fixed (1 TypeScript compatibility bug)
**Impact on plan:** Necessary for strict TypeScript compilation against Next.js `ProcessEnv` globals while matching `getEnabledOcrProviders({})` from the plan specification.

## Issues Encountered
- In `ocr-providers.test.ts`, concatenating `${INVALID_CODE}` and `${VALID_CODE}` inside `rawText` produced an incidental valid 10-digit cross-boundary Damm substring (`0482507391`), matching the ~10% Damm density on arbitrary 10-digit substrings previously seen in `01-01`; adjusted the assertion to verify `VALID_CODE` ranks first, `INVALID_CODE` remains unmutated with `validDamm: false`, and all `validDamm: true` candidates precede all invalid ones.
- `tesseract-node.ts` end-to-end smoke check via `npx tsx` successfully recognized `123-456-7894` from an in-memory PNG using `sharp` + `preprocessRgbaForTesseract` + local `public/tessdata/eng.traineddata.gz` with zero stray cache files left on disk.

## User Setup Required
None - optional `GOOGLE_CLOUD_VISION_API_KEY` and `GEMINI_API_KEY` env vars remain unconfigured; local preprocessed `tesseract.js` runs with zero keys.

## Next Phase Readiness
- Wave 2 OCR image processing and provider primitives (`crop.ts`, `preprocess.ts`, `types.ts`, `providers/*`, `registry.ts`) are verified and ready for Wave 3 (`01-03-PLAN.md`: `POST /api/spike/ocr`, `/spike/ocr` UI, synthetic dataset generator, CLI benchmark runner, and reports).

## Self-Check: PASSED
- Verified all 11 planned files exist on disk (`crop.ts`, `preprocess.ts`, `crop.test.ts`, `preprocess.test.ts`, `types.ts`, `providers/google-vision.ts`, `providers/gemini.ts`, `providers/tesseract-browser.ts`, `providers/tesseract-node.ts`, `registry.ts`, `ocr-providers.test.ts`).
- Verified all 4 commits (`35998ec`, `9e409cb`, `25f975a`, `bf84db7`) are ancestors of `HEAD` on `gsd/phase-01-ocr-stamp-spike`.
- Verified `npm test` (4 files, 39/39 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `tesseract-browser.ts` contains zero Node built-ins.

---
*Phase: 01-ocr-stamp-spike*
*Completed: 2026-11-25*
