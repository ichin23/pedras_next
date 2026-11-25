---
phase: 01-ocr-stamp-spike
plan: '01'
subsystem: infra
tags: [nextjs, react, tailwindcss, typescript, vitest, cdigit, damm, ocr-spike]

# Dependency graph
requires: []
provides:
  - "Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + ESLint + Vitest workspace scaffold"
  - "Dynamic pt-BR root layout and landing page gating /spike/ocr visibility per request"
  - "Configurable cdigit Damm check-digit validation, formatting, CSPRNG generation, candidate extraction, and Levenshtein module (src/lib/damm/damm.ts)"
affects: [01-02, 01-03, phase-2, phase-3, phase-4, phase-5, phase-6]

# Actuals (#2632)
actuals:
  tokens: 93493
  tasks: 3
  commits: 4
  plan_head_before: 3a64d8e93eaac0a0af32c35ffb864c66288934b2
  plan_head_after: de6321e6e624c9fd8f29c200a5b296bf91756b30

# Tech tracking
tech-stack:
  added:
    - "next@16.4.6"
    - "react@19.3.1"
    - "react-dom@19.3.1"
    - "tailwindcss@4.3.5"
    - "@tailwindcss/postcss@4.3.5"
    - "typescript@5.9.3"
    - "vitest@5.1.2"
    - "eslint@10.15.0"
    - "eslint-config-next@16.4.6"
    - "cdigit@5.0.1"
    - "zod@4.6.7"
    - "react-image-crop@11.1.2"
    - "@google/genai@3.6.1"
    - "tesseract.js@7.0.0"
    - "@tesseract.js-data/eng@1.0.0"
    - "lucide-react@1.80.0"
    - "sharp@0.34.5"
    - "tsx@4.23.15"
  patterns:
    - "Dynamic App Router landing page (export const dynamic = 'force-dynamic') evaluating ENABLE_OCR_SPIKE / NODE_ENV per request"
    - "Isomorphic Damm check-digit wrapper around cdigit with strict digits-only normalization, CERT_CODE_LENGTH parity checks, and Web Crypto CSPRNG generation"
    - "External server package isolation (serverExternalPackages: ['sharp', 'tesseract.js']) in next.config.ts"

key-files:
  created:
    - "package.json"
    - "package-lock.json"
    - "tsconfig.json"
    - "next.config.ts"
    - "vitest.config.ts"
    - "eslint.config.mjs"
    - ".env.example"
    - ".gitignore"
    - "postcss.config.mjs"
    - "src/app/layout.tsx"
    - "src/app/globals.css"
    - "src/app/page.tsx"
    - "src/lib/damm/damm.ts"
    - "src/lib/damm/damm.test.ts"
  modified: []

key-decisions:
  - "Used globalThis.crypto.getRandomValues with rejection sampling (< 250) instead of node:crypto in src/lib/damm/damm.ts so client bundling stays clean without modulo-10 bias"
  - "Ran isolated npm install with SHARP_IGNORE_GLOBAL_LIBVIPS=1 on Arch Linux (which ships global libvips 8.18.7) so sharp@0.34.5 installed its prebuilt binary instead of attempting a source build"
  - "Copied offline eng.traineddata.gz from node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz to gitignored public/tessdata/eng.traineddata.gz"

patterns-established:
  - "Certificate code lengths are parameterized via getCertCodeLength() (CERT_CODE_LENGTH / NEXT_PUBLIC_CERT_CODE_LENGTH, default 10) until Phase 3 SQL CHECK constraints lock the final value"
  - "extractDigitCandidates deduplicates and ranks Damm-valid candidates ahead of invalid ones without silently mutating invalid digits"

requirements-completed: [SPIKE-01, SPIKE-02]

coverage:
  - id: D1
    description: "Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + ESLint + Vitest workspace scaffold, env template, offline tessdata copy, and .gitignore exclusions"
    requirement: "SPIKE-01"
    verification:
      - kind: other
        ref: "npm run typecheck && npm run lint && npm run build"
        status: pass
    human_judgment: false
  - id: D2
    description: "Dynamic pt-BR root layout (<html lang=\"pt-BR\">) and landing shell (src/app/page.tsx) gating /spike/ocr link dynamically"
    requirement: "SPIKE-01"
    verification:
      - kind: other
        ref: "npm run build (Route / rendered as dynamic)"
        status: pass
    human_judgment: false
  - id: D3
    description: "Configurable cdigit Damm domain module (src/lib/damm/damm.ts) and 14 passing Vitest unit tests (src/lib/damm/damm.test.ts)"
    requirement: "SPIKE-02"
    verification:
      - kind: unit
        ref: "npx vitest run src/lib/damm/damm.test.ts (14/14 passed)"
        status: pass
    human_judgment: false

# Metrics
duration: 14 min
completed: 2026-11-25
status: complete
---

# Phase 1 Plan 01: Workspace Scaffold & Configurable Damm Check-Digit Module Summary

**Next.js 16 + Tailwind v4 dynamic `pt-BR` workspace scaffold, offline tessdata setup, and `cdigit` Damm domain module with 14 passing Vitest unit tests**

## Performance

- **Duration:** 14 min
- **Started:** 2026-11-25T16:51:45Z
- **Completed:** 2026-11-25T17:05:48Z
- **Tasks:** 3 (Task 1a, Task 1b, Task 2)
- **Files modified:** 14 tracked files created (+ gitignored `public/tessdata/eng.traineddata.gz`)
- **Realized diff size:** 93,493 tokens total (`git diff` chars/4 including `package-lock.json`); 7,020 tokens excluding `package-lock.json`

## Accomplishments
- Initialized the Next.js `16.4.6` + React `19.3.1` + TypeScript `5.9.3` + Tailwind CSS `4.3.5` + ESLint `10.15.0` + Vitest `5.1.2` workspace with `package-lock.json`, strict `tsconfig.json`, `serverExternalPackages: ['sharp', 'tesseract.js']` in `next.config.ts`, `.env.example`, `.gitignore` exclusions, and local `public/tessdata/eng.traineddata.gz`.
- Built the dynamic `pt-BR` Walking Skeleton root layout (`src/app/layout.tsx`, `src/app/globals.css`) and `force-dynamic` landing page (`src/app/page.tsx`) gating `/spike/ocr` link visibility on `ENABLE_OCR_SPIKE === 'true' || process.env.NODE_ENV !== 'production'`.
- Implemented `src/lib/damm/damm.ts` via TDD wrapping `cdigit` `damm.generate` and `damm.validate` with `CERT_CODE_LENGTH` parameterization (default `10`, `XXX-XXX-XXXX`, supporting `12` as `XXXX-XXXX-XXXX`), unbiased Web Crypto CSPRNG code generation (`globalThis.crypto.getRandomValues`), bounded candidate extraction, and Levenshtein edit distance, verified by 14 passing Vitest assertions in `src/lib/damm/damm.test.ts`.

## Task Commits

Each task was committed atomically on branch `gsd/phase-01-ocr-stamp-spike`:

1. **Task 1a: Write package.json with STACK.md ranges, run isolated npm install, and configure toolchain + gitignore** - `ca50d8c` (`chore`)
2. **Task 1b: Create Tailwind v4 PostCSS config and dynamic pt-BR Walking Skeleton root shell** - `729c241` (`feat`)
3. **Task 2 (RED): Add failing Vitest suite for configurable cdigit Damm module** - `c333d08` (`test`)
4. **Task 2 (GREEN): Implement configurable cdigit Damm check-digit module** - `de6321e` (`feat`)

## Files Created/Modified
- `package.json`, `package-lock.json` - Project scripts and explicit `^major` dependency lockfile (without `@playwright/test`)
- `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `eslint.config.mjs`, `postcss.config.mjs` - Strict TypeScript, Next.js external packages, Vitest jsdom, ESLint 10 flat config, and Tailwind v4 PostCSS configuration
- `.env.example`, `.gitignore` - Provisional environment defaults and exclusions for `.env*`, `public/tessdata/*.traineddata.gz`, `spikes/ocr/dataset/images/*.png`, and `spikes/ocr/results/*.json`
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` - `pt-BR` App Router root layout, daylight theme CSS tokens, and dynamic landing page linking to `/spike/ocr`
- `src/lib/damm/damm.ts`, `src/lib/damm/damm.test.ts` - Isomorphic Damm check-digit validator/generator/candidate-extractor and 14-case Vitest unit suite

## Decisions Made
- Relied strictly on `globalThis.crypto.getRandomValues` with `< 250` rejection sampling in `src/lib/damm/damm.ts` (avoiding `node:crypto` imports) so browser Client Components bundle without Node polyfills.
- Located `eng.traineddata.gz` inside `node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz` (the package's exported `langPath`) and copied it to `public/tessdata/eng.traineddata.gz`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Set `SHARP_IGNORE_GLOBAL_LIBVIPS=1` for standalone `npm install` on Arch Linux**
- **Found during:** Task 1a (standalone `npm install`)
- **Issue:** Initial `npm install` failed inside `sharp@0.34.5` (`node install/check.js || npm run build`) because the host Arch Linux environment provides global `vips-cpp 8.18.7` via `pkg-config`, causing `sharp`'s install script to reject prebuilt binaries and attempt a `node-gyp` source build without `node-addon-api`.
- **Fix:** Ran the standalone `npm install` command with `SHARP_IGNORE_GLOBAL_LIBVIPS=1` so `sharp@0.34.5` installed its prebuilt `@img/sharp-linux-x64` binary cleanly; verified `require('sharp')` succeeds at runtime.
- **Files modified:** None (`package.json` retained `"sharp": "^0.34"` per plan acceptance criteria; `package-lock.json` generated normally).
- **Verification:** `node -e "const s=require('sharp'); console.log('sharp ok:', typeof s, s.versions)"` succeeded (`sharp: '0.34.5'`, `vips: '8.17.3'`).
- **Committed in:** `ca50d8c` (part of Task 1a commit)

---

**Total deviations:** 1 auto-fixed (1 blocking environment issue)
**Impact on plan:** Required only for prebuilt `sharp@0.34.5` installation on a host with system `libvips`; no scope or dependency range changes.

## Issues Encountered
- Initial Vitest run flagged two `extractDigitCandidates` test assertions where concatenated multi-token digit strings (`${invalid} ${valid}` and `'1234567890'.repeat(10)${valid}`) happened to contain accidental 10-digit cross-boundary substrings passing Damm parity (`0375248291` and `0718293045`); updated those test assertions to check relative Damm ranking and presence of the exact valid candidate, after which all 14 tests passed.
- Note for Wave 1+ execution on hosts with system `libvips >= 8.17.3`: clean `npm install` / `npm ci` runs require `SHARP_IGNORE_GLOBAL_LIBVIPS=1` while `sharp@^0.34` is pinned.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Workspace foundation, Vitest harness, `pt-BR` root shell, and `src/lib/damm/damm.ts` are verified and ready for Wave 2 (`01-02-PLAN.md`: 1:6 `<canvas>` cropper, Tesseract preprocessor, OCR provider adapters, and env-gated registry).

## Self-Check: PASSED
- Verified all 14 tracked files and gitignored `public/tessdata/eng.traineddata.gz` exist on disk.
- Verified all 4 commits (`ca50d8c`, `729c241`, `c333d08`, `de6321e`) exist as ancestors of `HEAD` on `gsd/phase-01-ocr-stamp-spike`.
- Verified `npm test` (14/14 passed), `npm run typecheck` (exit 0), `npm run lint` (exit 0), and `npm run build` (exit 0, `.next/BUILD_ID`: `K5PuKF96npjmEZdteH8x-`).

---
*Phase: 01-ocr-stamp-spike*
*Completed: 2026-11-25*
