# Stack Research

**Domain:** Origin certification & production-chain traceability (*Pedras de São Thomé*) with 1 cm ink-stamped stone-edge photo OCR (`pt-BR` mobile-responsive web app)
**Researched:** 2026-11-25
**Confidence:** **MEDIUM-HIGH overall** — **HIGH** for Next.js + Supabase + UI + Damm + testing stack (verified against current official docs and npm registry); **MEDIUM** for server-side OCR provider baseline; **LOW (requires field spike)** for real-world OCR read rates on 1 cm ink-stamped rough quartzite edges under quarry dust and glare.

---

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| **Next.js** (App Router) | `16.4.6` | Full-stack React framework, SSR public lookup pages, Route Handlers, `proxy.ts` network boundary | **[HIGH]** Mandated architecture. Next.js 16 stabilizes Turbopack as the default bundler, introduces `proxy.ts` (Node.js runtime by default, replacing `middleware.ts`) for lightweight auth cookie refresh/redirects, and keeps API keys (OCR, Supabase service role if ever needed) off the client via App Router Route Handlers. |
| **React & React DOM** | `19.3.1` | UI rendering & Client/Server Components | **[HIGH]** Required peer for Next.js `16.4.6` and modern `shadcn/ui` React 19 component patterns (no `forwardRef` boilerplate). |
| **TypeScript** | `^5.9` / `7.0.2` (pin `create-next-app` baseline or `7.0.2`) | End-to-end static typing across DB types, Zod schemas, Damm validator, and API payloads | **[HIGH]** Next.js 16 requires TypeScript `>= 5.1.0`. Pair strict mode with `supabase gen types typescript --local` so PostgreSQL table/RPC contracts break at compile time on schema changes. |
| **Tailwind CSS** | `4.3.5` | Mobile-first responsive styling (`@theme` CSS-first tokens) | **[HIGH]** Standard pairing with Next.js 16 and `shadcn/ui`. CSS-first configuration eliminates `tailwind.config.js` drift and compiles rapidly under Turbopack. |
| **Supabase (`@supabase/supabase-js` + `@supabase/ssr`)** | `2.119.2` / `0.12.7` | PostgreSQL DB, Auth, RLS, Storage, Edge Functions | **[HIGH]** Mandated backend. `@supabase/ssr` handles Next.js 16 async `cookies()` across Server Components, Route Handlers, and `proxy.ts`. Use `supabase.auth.getClaims()` with asymmetric JWT signing keys (JWKS) for fast verification at the `proxy.ts` boundary, and enforce company vetting/suspension + chain rules directly in PostgreSQL RLS and atomic RPCs (`SELECT ... FOR UPDATE`). |
| **Google Cloud Vision API** (`TEXT_DETECTION` via REST `fetch` or `@google-cloud/vision`) | REST `v1` / `6.2.0` | Deterministic baseline OCR for cropped 1 cm stone-edge photos | **[MEDIUM — API verified HIGH; real stone read-rate LOW until spike]** Trained on sparse scene text on physical objects (unlike Tesseract's document-scan focus), returns bounding boxes and symbol text in ~300–600 ms without LLM digit hallucination, includes 1,000 free images/mo ($1.50/1,000 after), and works via lightweight `fetch` without gRPC cold-start bloat. |
| **Google Gemini API (`@google/genai`)** (`gemini-3.5-flash-lite`) | `3.1.0` | Secondary / challenger multimodal VLM OCR for noisy/faded stone textures | **[MEDIUM — API verified HIGH; real stone read-rate LOW until spike]** Benchmark side-by-side against Cloud Vision in the mandatory stone-photo spike. VLMs filter chaotic quartzite grain and uneven shadows markedly better than literal CV detectors, support strict Zod `responseJsonSchema` JSON output, and cost fractions of a cent per cropped strip ($0.30/1M input, $2.50/1M output). Must be paired with Damm check-digit verification + user confirmation so guesses are never auto-trusted. |
| **Damm Check Digit (`cdigit` + PostgreSQL PL/pgSQL)** | `5.0.1` | Numeric-only check digit generation, client/server validation, DB `CHECK` integrity | **[HIGH]** Numeric-only IDs avoid alphanumeric OCR confusion (`5/S`, `8/B`, `2/Z`, `0/D` in Crockford Base32). Damm's 10×10 quasigroup catches 100% of single-digit substitutions and adjacent transpositions without needing a letter `X` check digit (unlike Mod-11). Mirroring a ~25-line `IMMUTABLE` PL/pgSQL `is_valid_damm(text)` function in Postgres guarantees invalid certificate numbers cannot be inserted even outside the UI. |

---

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **shadcn/ui** (`@base-ui/react` or `radix-ui`) | CLI `latest` (`@base-ui/react@1.9.0` default / `radix-ui@1.8.1` via `-b radix`) | Accessible mobile-responsive UI primitives (`Field`, `Dialog`, `Sheet`, `Badge`, `Card`, `Table`) | **[HIGH]** Copy-owned primitives tailored to `pt-BR` operational dashboards (Admin vetting, `Beneficiamento` split forms, public timeline). Pin **one** primitive backend at `init` (`base-ui` default or `-b radix`) — do not mix both. |
| **Lucide React** (`lucide-react`) | `1.80.0` | Crisp UI & camera/chain status icons | **[HIGH]** Standard tree-shakeable icon set used by `shadcn/ui`. |
| **Sonner** (`sonner`) | `2.0.8` | Toast notifications (`pt-BR` handoff/claim feedback) | **[HIGH]** Official `shadcn/ui` toast standard (replaces deprecated `toast` component). |
| **React Hook Form** (`react-hook-form`) + **`@hookform/resolvers`** | `7.92.0` / `7.0.9` | Performant client form state paired with `shadcn` `<Field />` + `<Controller />` | **[HIGH]** Essential for complex multi-field forms (company onboarding, `Beneficiamento` parent-to-child split mass-balance inputs, two-party custody confirmation). |
| **Zod** (`zod`) | `4.6.7` | Shared runtime validation (`pt-BR` error messages, Damm schema refinement, API & Gemini JSON schema) | **[HIGH]** Single source of truth across React Hook Form (`zodResolver`), Next.js Route Handlers, and `@google/genai` (`z.toJSONSchema()`). |
| **React Image Crop** (`react-image-crop`) | `11.1.2` | Freeform rectangular crop UI over `<canvas>` to isolate the 1 cm stamped stone-edge strip | **[HIGH]** Unlike fixed-aspect crop widgets, `react-image-crop` lets a mobile user drag a wide, thin horizontal strip around just the 1 cm ink-stamped number before uploading, dramatically reducing background stone-grain noise and OCR payload size. |
| **TanStack Table** (`@tanstack/react-table`) | `9.3.1` | Sortable/filterable operational tables | **[HIGH]** Use in Central Admin vetting queue, `Mineradora` lot ledger, and `Beneficiamento` child-certificate split history (skip on the public consumer page). |
| **date-fns** | `4.4.0` | `pt-BR` timestamp formatting (`dd/MM/yyyy HH:mm`) and relative chain durations | **[HIGH]** Ships native `date-fns/locale/pt-BR` alongside `Intl.NumberFormat('pt-BR')` for `kg` / `m²` formatting. |
| **Upstash Ratelimit & Redis** (`@upstash/ratelimit` + `@upstash/redis`) | `2.2.0` / `1.41.0` | IP/sliding-window throttling on unauthenticated public `/api/ocr` & lookup endpoints | **[HIGH]** Crucial cost/abuse control because `Consumidor final` verification requires no login, while `/api/ocr` triggers paid Cloud Vision / Gemini calls. |
| **Tesseract.js** (`tesseract.js`) *(Spike-Only / Deferred)* | `7.0.0` | Client-side WASM OCR (`tessedit_char_whitelist: '0123456789'`) | **[LOW for rough stone]** **Do not ship in v1 production bundle** unless the stone-photo spike demonstrates acceptable accuracy with lightweight Canvas adaptive thresholding without `opencv.js` bloat. |

---

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| **Supabase CLI** (`supabase` `3.1.0`) + **Docker** | Local Postgres, Auth, Storage, Edge Functions, migrations, typegen, and **pgTAP** RLS tests | **[HIGH]** Run `supabase start`, `supabase gen types typescript --local > src/types/database.types.ts`, and `supabase test db` in CI before merging any RLS/RPC change. |
| **Vitest** (`5.1.1`) + **`@vitejs/plugin-react`** (`6.3.0`) + **`jsdom`** (`31.0.1`) + **`@testing-library/react`** (`16.3.3`) | Unit & component testing (Damm check digit, OCR candidate recovery, Zod schemas, mass-balance rules, Client Components) | **[HIGH]** Official Next.js docs note Vitest does **not** render async Server Components — keep Vitest focused on domain logic, Route Handler unit tests, and interactive Client Components. |
| **Playwright** (`@playwright/test` `1.65.1`) | E2E tests for async Server Components, `proxy.ts` redirects, mobile viewports, and multi-actor custody handoffs | **[HIGH]** Official Next.js recommendation for testing async Server Components, cookie sessions, and full end-to-end production flows (`Mineradora` → `Beneficiamento` → `Loja` → `Consumidor final`). |
| **ESLint** (`10.15.0`) + **`eslint-config-next`** (`16.4.6`) + **Prettier** (`3.10.1`) | Flat-config linting (`eslint.config.mjs`) and deterministic formatting | **[HIGH]** Next.js 16 deprecates `next lint` in favor of direct ESLint CLI (`eslint .`); ESLint 10 requires flat config (`eslint.config.mjs`). |

---

## Installation

```bash
# 1. Scaffold Next.js 16 (App Router, TypeScript, Tailwind CSS v4, ESLint)
npx create-next-app@latest rastreamento-pedras --typescript --tailwind --eslint --app --src-dir --import-alias "@/*"

# 2. Core Supabase, Validation, UI & Domain Utilities
npm install @supabase/supabase-js@2.119.2 @supabase/ssr@0.12.7 \
  zod@4.6.7 react-hook-form@7.92.0 @hookform/resolvers@7.0.9 \
  cdigit@5.0.1 lucide-react@1.80.0 sonner@2.0.8 date-fns@4.4.0 \
  react-image-crop@11.1.2

# 3. Supporting (Server OCR, Admin Tables, Public OCR Rate Limiting)
npm install @google/genai@3.1.0 @google-cloud/vision@6.2.0 \
  @tanstack/react-table@9.3.1 @upstash/ratelimit@2.2.0 @upstash/redis@1.41.0

# 4. Initialize shadcn/ui (choose ONE primitive backend and keep it consistent)
npx shadcn@latest init
# (Or `npx shadcn@latest init -b radix` if preferring unified radix-ui@1.8.1 over default Base UI)
npx shadcn@latest add button card field input textarea badge dialog sheet table sonner

# 5. Dev dependencies (Testing, Supabase CLI, Formatting)
npm install -D supabase@3.1.0 \
  vitest@5.1.1 @vitejs/plugin-react@6.3.0 jsdom@31.0.1 \
  @testing-library/react@16.3.3 @testing-library/dom @testing-library/jest-dom @testing-library/user-event \
  @playwright/test@1.65.1 prettier@3.10.1 eslint-config-prettier
```

*(Note: If you call Google Cloud Vision via pure REST `fetch('https://vision.googleapis.com/v1/images:annotate?key=...')` instead of `@google-cloud/vision`, you can omit `@google-cloud/vision@6.2.0` entirely to eliminate gRPC dependencies and keep compatibility across both Next.js Route Handlers and Deno 2 Supabase Edge Functions.)*

---

## Alternatives Considered

### 1. OCR Engine for 1 cm Ink-Stamped Rough Quartzite

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **Server Cloud Vision `TEXT_DETECTION` + Gemini 3.5 Flash-Lite benchmarked in Phase 1 spike** | **Browser `tesseract.js@7.0.0` + `opencv.js` adaptive thresholding** | Only if an air-gapped offline scanning mode were required — which is **not** viable here because authenticity & anti-cloning lookup already require live Supabase PostgreSQL queries. Tesseract's global Otsu binarization degrades on uneven stone grain/shadows (`tesseract-ocr.github.io/tessdoc/ImproveQuality`), and `opencv.js` adds ~8–9 MB uncustomized (~3–4 MB custom-trimmed) WASM plus Emscripten `Mat.delete()` leak risks on mobile Safari. |
| **Google Cloud Vision `TEXT_DETECTION` (REST `v1`)** | **Gemini 3.5 Flash-Lite (`@google/genai`)** | Choose **Gemini 3.5 Flash-Lite** as primary if the field photo spike shows rough quartzite grain/pitting causes Cloud Vision to insert stray punctuation or miss low-contrast ink stamps; choose **Cloud Vision** as primary if stamp contrast is clean and deterministic bounding boxes + zero generative hallucination outweigh VLM texture tolerance. |
| **Next.js Route Handler (`app/api/ocr/route.ts`)** | **Supabase Edge Function (`supabase/functions/ocr`)** | Use a Supabase Edge Function (Deno 2 + REST `fetch`) only if you later split OCR into a standalone microservice consumed by non-Next.js clients (e.g., future native scanner or WhatsApp bot). Keeping OCR in a Next.js Route Handler avoids extra CORS/cold-start hops while protecting API secrets identically on the server. |

### 2. Mobile Camera Capture UX

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **`<input type="file" accept="image/*" capture="environment">` + Canvas crop (`react-image-crop`)** | **Live `navigator.mediaDevices.getUserMedia()` viewfinder** | On iOS Safari (iPhone 13 Pro+), `<input capture="environment">` launches the native Camera app, automatically engaging hardware autofocus and ultra-wide **macro lens switching** needed to focus sharply on a **1 cm** stone edge at close range. Use `getUserMedia` only as an optional secondary live-overlay mode on Android/desktop, never as the sole capture path. |

### 3. UI Primitive Backend & Damm Implementation

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **`shadcn/ui` default (`@base-ui/react@1.9.0`)** | **`shadcn/ui` with Radix (`radix-ui@1.8.1` via `-b radix`)** | Use `-b radix` if the team already knows Radix patterns (`asChild`, Radix Dialog/Select APIs) and wants mature third-party ecosystem compatibility; otherwise use shadcn's current Base UI default (`render` prop, actively favored in new shadcn releases since July 2026). |
| **`cdigit@5.0.1` + PL/pgSQL `is_valid_damm(text)`** | **Zero-dep ~25-line TS Damm module + PL/pgSQL** | If minimizing npm packages is preferred, a self-contained ~25-line Damm module using Damm's 2004/2007 totally anti-symmetric 10×10 quasigroup matrix is trivial to audit and test alongside the identical Postgres `CHECK` function; `cdigit@5.0.1` is equally lightweight and battle-tested. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| **Browser `BarcodeDetector` API** | Zero support in Safari (iOS/macOS) or Firefox per MDN; fails the core mobile-responsive consumer requirement. | Numeric ink-stamped ID + server Cloud OCR + Damm check-digit validation + manual numeric keypad. |
| **Crockford Base32 certificate codes** | Excludes only `I/L/O/U`, retaining OCR-ambiguous pairs `5/S`, `8/B`, `2/Z`, `0/D`, and appends `*~$=U` for mod-37 check characters. | **Numeric-only digits (`0–9`) + trailing Damm check digit**, paired with mobile `inputMode="numeric"` fallback. |
| **`tesseract.js` + prebuilt `opencv.js` on the critical mobile path** | Combined WASM + `traineddata` download (~15–20 MB) stalls mobile field connections, and Otsu thresholding fails on textured stone without heavy adaptive preprocessing. | Client `<canvas>` strip crop + JPEG compression (~150–300 KB) → Server Cloud Vision / Gemini Flash-Lite. |
| **Raw camera uploads via Next.js Server Actions** | Next.js Server Actions default to a strict **1 MB** `bodySizeLimit` (`413 Payload Too Large` on smartphone 4–10 MB JPEGs/HEICs) and serialize invocations. | Crop & resize to JPEG on `<canvas>` (< 350 KB) and POST `FormData` to a **Route Handler** (`/api/ocr`), or upload stored evidence directly via **Supabase Storage signed upload URLs**. |
| **`supabase.auth.getSession()` on server / `proxy.ts`** | Reads cookies without cryptographic JWT verification; explicitly unsafe for server authorization in Supabase SSR docs. | `supabase.auth.getClaims()` (with asymmetric JWT/JWKS) in `proxy.ts`, plus `getUser()` or DB company-status checks inside RLS/RPCs so suspended companies are blocked immediately. |
| **Legacy `middleware.ts` & `next lint`** | Renamed/removed conventions in Next.js 16 (`proxy.ts` replaces `middleware.ts`; ESLint CLI replaces `next lint`). | `src/proxy.ts` exporting `proxy()`, and `eslint.config.mjs` with `eslint-config-next@16.4.6`. |
| **Deprecated `@google/generative-ai` SDK or `gemini-2.5-flash` model string** | `@google/generative-ai` is legacy; `gemini-2.5-flash` is deprecated and routes to newer Flash-Lite models with changed parameters. | `@google/genai@3.1.0` targeting `gemini-3.5-flash-lite` (if VLM OCR is used). |
| **Deprecated `shadcn/ui` `toast` component** | Officially deprecated in favor of Sonner. | `sonner@2.0.8` via `npx shadcn@latest add sonner`. |
| **`next-intl` / `i18next` in v1** | `PROJECT.md` explicitly scopes v1 to `pt-BR` only; i18n routing adds complexity to public URLs without v1 value. | Clean centralized `pt-BR` copy/constants module + `Intl.NumberFormat('pt-BR')` + `date-fns/locale/pt-BR`. |

---

## Stack Patterns by Variant

**If the mandatory pre-build stone-photo spike shows Cloud Vision `TEXT_DETECTION` achieves high read accuracy on 1 cm ink-stamped quartzite:**
- Keep **Google Cloud Vision `TEXT_DETECTION`** (via REST `fetch` in `/api/ocr`) as the sole OCR backend for deterministic bounding boxes, low latency, and 1,000 free reads/month.
- Use **Gemini 3.5 Flash-Lite** only as an optional fallback when Cloud Vision returns zero Damm-valid candidates.

**If the field spike shows rough quartzite grain, dust, or ink bleed breaks Cloud Vision `TEXT_DETECTION`:**
- Promote **Gemini 3.5 Flash-Lite (`@google/genai` + `responseJsonSchema`)** to primary OCR on the cropped horizontal strip with `temperature: 0`, asking for top numeric candidates (`{ candidates: string[], confidence: "high" | "medium" | "low" }`), and **always** require Damm check-digit validation + explicit user tap/confirm on the numeric input before executing lookup.
- Simultaneously re-evaluate physical stamp specs (ink contrast, block sans-serif font, minimum character height inside 1 cm edge, or compact GS1 DataMatrix label where adhesive/laser marking is physically viable).

**If a Central Admin suspends a participating company mid-session:**
- Do **not** rely solely on `getClaims()` JWT validation in `proxy.ts` (an issued JWT stays valid until expiry).
- Enforce `companies.status = 'approved'` inside **PostgreSQL RLS policies** and **`SECURITY DEFINER` / `INVOKER` mutation RPCs** (wrapping `(SELECT auth.uid())` with B-tree indexes on `company_id` / `user_id`) so any suspended operator is blocked instantaneously at the database layer.

**If stone-edge verification photos or split/delivery evidence must be persisted for audit:**
- Never route full photos through Next.js Server Actions. Generate a short-lived signed upload URL in a Server Action (`supabase.storage.from('evidence').createSignedUploadUrl(path)`), upload the Canvas-normalized JPEG directly from the browser (`uploadToSignedUrl`), and enforce private bucket RLS on `storage.objects`.
- If OCR is purely transient (public consumer verification without saving photos), skip Storage upload during lookup and send only the Canvas-cropped strip directly to `/api/ocr`.

---

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| `next@16.4.6` | `react@19.3.1`, `react-dom@19.3.1`, `typescript@>=5.1.0` | Next.js 16 requires async `await params` / `await searchParams` / `await cookies()`. Verify `tsc --noEmit` cleanly if opting into `typescript@7.0.2` vs `create-next-app` default `^5.x`. |
| `eslint-config-next@16.4.6` | `eslint@10.15.0` (or `eslint@^9`) | Requires ESLint flat config (`eslint.config.mjs`); Node.js `>=20.19.0`, `>=22.13.0`, or `>=24` (`v26.13.1` verified locally). Note some transitive plugins may emit peer warnings under ESLint 10. |
| `zod@4.6.7` | `@hookform/resolvers@7.0.9`, `react-hook-form@7.92.0` | Zod v4 separates input/output types strictly; use `import * as z from "zod"` and `@hookform/resolvers/zod` with `v7.x`. Zod v4 also provides native `z.toJSONSchema()` for `@google/genai@3.1.0`. |
| `tailwindcss@4.3.5` | `shadcn` (`@base-ui/react@1.9.0` or `radix-ui@1.8.1`) | Uses CSS-first `@import "tailwindcss"` and `@theme inline` with OKLCH variables in `src/app/globals.css`. |
| `@supabase/ssr@0.12.7` | `@supabase/supabase-js@2.119.2`, `next@16.4.6` | Use `createServerClient` with `getAll`/`setAll` over `await cookies()` in Server Components and `request.cookies`/`response.cookies` in `src/proxy.ts`. |
| `vitest@5.1.1` | `@vitejs/plugin-react@6.3.0`, `@testing-library/react@16.3.3`, `jsdom@31.0.1` | Requires `@testing-library/dom` peer dependency for RTL v16+. Use `@playwright/test@1.65.1` for async Server Components and cookie-based auth tests. |

---

## Sources

- **Next.js 16 Docs & Releases** (`nextjs.org/docs`, `nextjs.org/blog`): `proxy.ts` Node.js default replacing `middleware.ts`, async `params`/`cookies()`, Turbopack default, `serverActions.bodySizeLimit` 1 MB default, ESLint 10 flat-config support, Vitest vs Playwright async Server Component guidance — **[HIGH]**
- **Supabase Official Docs** (`supabase.com/docs`): `@supabase/ssr` `createServerClient`, `getClaims()` asymmetric JWKS vs `getUser()`/`getSession()`, RLS `(SELECT auth.uid())` + B-tree index + `SECURITY DEFINER` `STABLE` patterns, Storage signed upload URLs, `supabase test db` pgTAP testing, Edge Functions Deno 2 — **[HIGH]**
- **shadcn/ui & Tailwind CSS v4** (`ui.shadcn.com`, `tailwindcss.com`): Tailwind v4 `@theme` CSS-first setup, `<Field />` + React Hook Form `<Controller />`, Sonner replacing deprecated `toast`, Base UI default vs `-b radix` unified `radix-ui` — **[HIGH]**
- **React Hook Form & Zod v4** (`react-hook-form.com`, `zod.dev`): Zod v4 compatibility with `@hookform/resolvers` and `useForm` type inference — **[HIGH]**
- **Tesseract OCR Docs** (`tesseract-ocr.github.io/tessdoc/ImproveQuality`) & **OpenCV.js / Adaptive Thresholding**: Global Otsu binarization failure on uneven lighting/textured backgrounds, ~8–9 MB full OpenCV WASM footprint — **[HIGH for architectural limits]**
- **Google Cloud Vision Docs & Pricing** (`cloud.google.com/vision/docs/ocr`, `cloud.google.com/vision/pricing`): `TEXT_DETECTION` for physical scene text, 1,000 free units/mo, $1.50 per 1,000 units (1k–5M tier) — **[HIGH for API/pricing; LOW for unverified quartzite photo read-rate]**
- **Google Gemini API Docs & Pricing** (`ai.google.dev/gemini-api/docs/models`, `ai.google.dev/gemini-api/docs/pricing`, `ai.google.dev/gemini-api/docs/structured-output`): `@google/genai`, `gemini-3.5-flash-lite` ($0.30/1M input, $2.50/1M output), deprecation of `gemini-2.5-flash`, `responseJsonSchema` with `z.toJSONSchema()` — **[HIGH for API/pricing; LOW for unverified quartzite photo read-rate]**
- **MDN & Crockford Base32 & Damm** (`developer.mozilla.org`, `crockford.com/base32.html`, Damm 2007 `doi:10.1016/j.disc.2006.05.033`): Lack of Safari/Firefox `BarcodeDetector` support; `5/S`, `8/B`, `2/Z`, `0/D` collisions in Crockford Base32; Damm quasigroup properties — **[HIGH]**
- **npm Registry** (`npmjs.com`): Exact current versions verified on 2026-11-25 (`next@16.4.6`, `react@19.3.1`, `@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`, `supabase@3.1.0`, `tailwindcss@4.3.5`, `zod@4.6.7`, `react-hook-form@7.92.0`, `@hookform/resolvers@7.0.9`, `cdigit@5.0.1`, `lucide-react@1.80.0`, `sonner@2.0.8`, `date-fns@4.4.0`, `react-image-crop@11.1.2`, `@google/genai@3.1.0`, `@google-cloud/vision@6.2.0`, `@tanstack/react-table@9.3.1`, `@upstash/ratelimit@2.2.0`, `@upstash/redis@1.41.0`, `tesseract.js@7.0.0`, `vitest@5.1.1`, `@vitejs/plugin-react@6.3.0`, `jsdom@31.0.1`, `@testing-library/react@16.3.3`, `@playwright/test@1.65.1`, `eslint@10.15.0`, `eslint-config-next@16.4.6`, `prettier@3.10.1`, `typescript@7.0.2`, `radix-ui@1.8.1`, `@base-ui/react@1.9.0`) — **[HIGH]**

---
*Stack research for: Origin certification & traceability web app (`Pedras de São Thomé`)*
*Researched: 2026-11-25*
