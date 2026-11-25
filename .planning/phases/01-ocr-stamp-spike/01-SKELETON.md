# Walking Skeleton — Rastreamento Pedras de São Thomé

**Phase:** 1
**Generated:** 2026-11-25
**Plans:** `01-01-PLAN.md` (Wave 1), `01-02-PLAN.md` (Wave 2), `01-03-PLAN.md` (Wave 3)

## Capability Proven End-to-End

A mobile or desktop user can capture or upload a 1 cm stone-edge photo on `/spike/ocr`, crop a 1:6 ROI strip (`< 300 KB`) via `<canvas>`, run side-by-side OCR comparisons across `/api/spike/ocr` (enabled cloud adapters) and a local preprocessed `tesseract.js` Web Worker (`tesseract-browser.ts` + `preprocess.ts`), and confirm or edit the extracted 10-digit certificate number with live Damm check-digit validation.

## Phase 1 Execution Plan Sequence

- **`01-01-PLAN.md` (Wave 1):** Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + ESLint + Vitest workspace scaffold, `pt-BR` root layout & dynamic landing shell, and configurable `cdigit` Damm module (`src/lib/damm/damm.ts`).
- **`01-02-PLAN.md` (Wave 2):** Memory-safe 1:6 RGB `<canvas>` cropper (`src/lib/ocr/crop.ts`), deterministic Tesseract grayscale/contrast-stretch/adaptive-threshold preprocessor (`src/lib/ocr/preprocess.ts`), pluggable `OcrProvider` contracts (`google-vision.ts`, `gemini.ts`, browser-pure `tesseract-browser.ts`, `sharp`-backed `tesseract-node.ts`), and env-gated registry (`src/lib/ocr/registry.ts`).
- **`01-03-PLAN.md` (Wave 3):** Gated `POST /api/spike/ocr` BFF Route Handler, mobile-first `pt-BR` `/spike/ocr` capture/comparison workbench (`OcrSpikeWorkbench.tsx`), deterministic 36-image synthetic stone-edge dataset + CLI benchmark runner (`scripts/generate-synthetic-stones.mjs`, `scripts/ocr-benchmark.ts`), `01-BENCHMARK-REPORT.md`, and `01-STAMP-SPEC.md`.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Next.js 16 (`^16`) App Router + React 19 (`^19`) + TypeScript (`^5`) + Tailwind CSS v4 (`^4`) | Enables SSR public verification pages (`/verificar`), Route Handler BFF boundaries (`/api/*`), Turbopack bundling, and mobile-first `pt-BR` UI. |
| Data layer | Phase 1: file-backed synthetic manifest (`spikes/ocr/dataset/manifest.json`) & domain modules; Phase 2+: Supabase PostgreSQL (`SELECT`-only RLS, `SECURITY DEFINER` RPCs `SET search_path = ''`, append-only `chain_events`, `FOR UPDATE` mass-balance splits) | Retires 1 cm quartzite OCR uncertainty before locking production DB constraints and migrations; Phase 2 introduces authoritative PostgreSQL trust boundaries. |
| Auth | Phase 1: environment-gated spike (`ENABLE_OCR_SPIKE=true` or non-production `NODE_ENV`, enforced with `force-dynamic`); Phase 2+: `@supabase/ssr` with `src/proxy.ts` (`getClaims()`) and `getUser()` re-verification in mutating Server Actions | Keeps API keys strictly server-side from day one while deferring company onboarding and Central Admin vetting to Phase 2. |
| Certificate ID & Physical Marking | Provisional 10-digit numeric-only code (`9` non-sequential payload digits + `1` trailing Damm check digit via `cdigit`, formatted `XXX-XXX-XXXX`, parameterized via `CERT_CODE_LENGTH`); OCR-B / DIN 1451 open-aperture solvent black pigment ink on ~1 cm stone edge | Numeric-only Damm codes prevent Crockford Base32 OCR collisions (`5/S`, `8/B`, `2/Z`, `0/D`), catch 100% of single-digit/transposition errors, and fit ~1 cm stone edges without QR space/contrast failure. |
| OCR & Camera Capture Boundary | Pluggable `OcrProvider` interface (`Google Cloud Vision TEXT_DETECTION` REST, `Gemini Flash-Lite` `@google/genai`, local `tesseract.js` split into browser-pure `tesseract-browser.ts` and Node `tesseract-node.ts` + `sharp` + `preprocess.ts`), `<input type="file" accept="image/*" capture="environment">`, `react-image-crop` 1:6 `<canvas>` strip `<= 1200x200px` JPEG `< 300 KB` with `ImageBitmap.close()` + `1x1` teardown, mandatory 1-tap confirmation | Works across iOS Safari, Android Chrome, and WhatsApp WebView; keeps Node built-ins out of browser bundles; feeds RGB JPEG to Vision/Gemini and adaptive-thresholded strips to Tesseract; prevents iOS canvas OOM, Server Action 1 MB 413 failures, and silent wrong-stone Damm auto-submit. |
| Deployment target | Next.js App Router runtime (`npm run dev` / `npm run build` + `npm run start`), Vitest unit test runner (`npm test`), and CLI benchmark runner (`npm run spike:benchmark`) | Exercises the full client-canvas -> Route Handler -> OCR adapter -> Damm validation stack locally and on serverless/Node deployments. |
| Directory layout | `src/app/` (routes & BFF APIs), `src/components/` (`spike/` UI), `src/lib/` (`damm/`, `ocr/` crop/preprocess/adapters), `scripts/` (synthetic generator & CLI benchmark), `spikes/ocr/` (dataset manifest & benchmark artifacts) | Establishes the shared production repository structure consumed directly by Phases 2–6 without throwaway refactoring. |

## Stack Touched in Phase 1

- [ ] Project scaffold (`01-01-PLAN.md` — Next.js 16, React 19, TypeScript, Tailwind CSS v4, ESLint flat config, Vitest, Damm module)
- [ ] OCR domain primitives (`01-02-PLAN.md` — 1:6 RGB `<canvas>` cropper, RGBA adaptive-threshold preprocessor for Tesseract, Google Vision / Gemini / `tesseract-browser.ts` / `tesseract-node.ts` adapters, env-gated registry)
- [ ] Routing & UI (`01-03-PLAN.md` — `/`, `/spike/ocr`, `POST /api/spike/ocr`, mobile-first `pt-BR` capture, 1:6 `react-image-crop` strip cropper, side-by-side OCR cards, explicit 1-tap Damm confirmation)
- [ ] Data & Benchmark (`01-03-PLAN.md` — deterministic 36-image synthetic manifest `spikes/ocr/dataset/manifest.json`, CLI runner `scripts/ocr-benchmark.ts`, `01-BENCHMARK-REPORT.md`, `01-STAMP-SPEC.md`) *(Supabase PostgreSQL deferred to Phase 2)*
- [ ] Verification (`01-03-PLAN.md` — `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run spike:generate`, `npm run spike:benchmark`)

## Out of Scope (Deferred to Later Slices)

- Supabase project migrations, `is_valid_damm` PL/pgSQL function, `@supabase/ssr`, `src/proxy.ts` session sync, company onboarding, and Central Admin vetting (Phase 2)
- `Mineradora` origin block minting, `idempotency_key` deduplication, and mandatory `Mineradora -> Beneficiamento` handoffs (Phase 3)
- `Beneficiamento` `SELECT ... FOR UPDATE` mass-balance lot splitting and forward-only skip-allowed B2B transfers (Phase 4)
- Zero-login `/verificar` provenance lookup, Upstash Redis rate limiting, retroactive suspension warnings, and `Confirmar Recebimento` OCR matching (Phase 5)
- Seller-issued Delivery Claim PIN, Cloudflare Turnstile `siteverify`, anti-cloning warning banners, and printable `pt-BR` PDF Origin Certificates (Phase 6)
- Field capture of `>= 30` real quarry *Pedra de São Thomé* stone-edge photos (documented as an explicit field-benchmark checklist in `01-BENCHMARK-REPORT.md`)

## Subsequent Slice Plan

Each later phase adds one vertical MVP slice on top of this skeleton without altering its architectural decisions:

- **Phase 2:** Company onboarding (`/cadastro-empresa`), `@supabase/ssr` + `src/proxy.ts` session hardening, and Central Admin company vetting/suspension (`/admin/empresas`) backed by `SELECT`-only RLS and `SECURITY DEFINER` RPCs.
- **Phase 3:** `Mineradora` Damm-checked origin block minting, rural 3G `idempotency_key` deduplication, and two-party `Mineradora -> Beneficiamento` custody handoffs with immutable `chain_events`.
- **Phase 4:** Row-locked (`FOR UPDATE`) mass-conserving parent-to-child splitting at `Beneficiamento` (`Saldo do Bloco`) and forward-only skip-allowed downstream routing.
- **Phase 5:** Zero-login `/verificar` lookup via `/api/public/lookup`, spike-selected `/api/ocr` production wiring, `Confirmar Recebimento` OCR matching, and Central Admin retroactive suspension warnings.
- **Phase 6:** Seller-authorized Delivery Claim PIN (`mark_ready_for_claim`), Turnstile-protected consumer lock (`/api/public/claim`), duplicate/cloning alert banners, and `pt-BR` PDF Origin Certificate download.
