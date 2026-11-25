# Project Research Summary

**Project:** Rastreamento Pedras de São Thomé
**Domain:** Multi-actor origin certification & production-chain ornamental stone traceability (`pt-BR` mobile-responsive web app with 1 cm stone-edge photo OCR)
**Researched:** 2026-11-25
**Confidence:** **MEDIUM-HIGH** *(HIGH for Next.js/Supabase architecture, governance, mass-balance accounting, and Damm validation; LOW / UNRESOLVED for real-world 1 cm ink-stamped quartzite photo OCR accuracy pending empirical spike)*

---

## Executive Summary

*Rastreamento Pedras de São Thomé* is an origin-certification and anti-counterfeiting chain-of-custody platform tailored to Brazilian ornamental stone commerce (*Pedra de São Thomé*). Comparable to FSC/RSPO mass-balance governance, `iTraceiT` mineral custody workflows, and Brazilian Geographical Indication registries (*Origem Controlada*, *Café do Cerrado*), systems in this domain succeed when they prioritize **database-enforced participant vetting, two-party custody handoffs, and conservation-bounded lot splitting** over permissionless blockchains or self-service SaaS onboarding. The recommended approach is a **Database-First Trust Architecture** built on Next.js 16 (App Router) and Supabase PostgreSQL: company users hold `SELECT`-only Row-Level Security (RLS) access and execute all mutations exclusively through atomic `SECURITY DEFINER` PostgreSQL RPCs backed by an immutable, append-only `chain_events` ledger.

Physical marking and field usability impose non-negotiable engineering constraints. Because *Pedra de São Thomé* slabs and tiles have rough ~1 cm edges where QR codes lack area and contrast—and browser `BarcodeDetector` lacks Safari/Firefox support while Crockford Base32 causes `5/S`, `8/B`, `2/Z`, `0/D` OCR collisions—the system should mint **fixed-length (10 or 12 digits), non-sequential (Feistel-permuted) numeric-only IDs guarded by a trailing Damm check digit** (`cdigit` + mirrored PL/pgSQL `is_valid_damm`). On the public zero-login verification page (`/verificar`), **manual numeric input with instant Damm check-digit validation is the mandatory baseline**; mobile camera capture uses `<input type="file" accept="image/*" capture="environment">` (engaging native macro autofocus and functioning inside WhatsApp in-app WebViews) plus client `<canvas>` 1:6 strip cropping (`< 300 KB`) sent to a rate-limited server `/api/ocr` endpoint (**Google Cloud Vision `TEXT_DETECTION`** benchmarked against **Gemini 3.5 Flash-Lite**), **always requiring explicit 1-tap user confirmation** alongside the cropped stone photo before lookup.

The central unresolved risk is **empirical OCR read accuracy on real 1 cm ink-stamped rough quartzite edges** under quarry dust, crystalline specular glare, wet saws, and ink bleed. Vendor documentation cannot predict read rates on split-face stone, so **a physical stone-photo OCR spike is mandatory before locking digit count, stamp font/ink guidance, and the production OCR engine**. Other critical architectural risks—PostgREST `anon` table scraping, `Beneficiamento` concurrency double-splits and tonne-to-m² yield inflation, stale JWTs during mid-session company suspension, and preemptive consumer claim griefing—are well-understood and fully preventable in PostgreSQL schemas, RPC row locks (`SELECT ... FOR UPDATE`), live DB status checks, and Turnstile + seller-issued Delivery Claim PINs.

---

## Key Findings

### Recommended Stack

The stack pairs an opinionated Next.js 16 + Supabase SSR baseline with lightweight client image cropping, server-side scene-text OCR, and zero-exposure public rate limiting (detailed in [STACK.md](./STACK.md)).

**Core technologies:**
- **Next.js `16.4.6` + React `19.3.1` + TypeScript (`^5.9` / `7.0.2`) + Tailwind CSS `4.3.5`:** App Router SSR public pages, Route Handlers as BFF security boundaries, `src/proxy.ts` (replacing `middleware.ts`) for `@supabase/ssr` cookie sync, and Turbopack default bundling.
- **Supabase (`@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`, `supabase@3.1.0`):** PostgreSQL 15+ (RLS, `SECURITY DEFINER` RPCs, `pgTAP` tests via `supabase test db`), Auth (`getClaims()` in `proxy.ts`, `getUser()` in critical Server Actions), and private Storage buckets with signed upload URLs (`createSignedUploadUrl`).
- **Damm Check Digit (`cdigit@5.0.1` + PL/pgSQL `is_valid_damm(text)`):** Numeric-only validation catching 100% of single-digit substitutions and adjacent transpositions across browser UI, Route Handlers, and Postgres `CHECK` constraints.
- **OCR Candidates (Pending Field Spike — UNRESOLVED):** **Google Cloud Vision `TEXT_DETECTION`** (REST `v1` / `@google-cloud/vision@6.2.0`) as deterministic scene-text baseline, benchmarked side-by-side against **Gemini 3.5 Flash-Lite (`@google/genai@3.1.0`, `responseJsonSchema`)** for noisy quartzite textures. **`tesseract.js@7.0.0`** is spike/fallback-only (excluded from default v1 bundle due to global Otsu texture failure and ~2–4 MB `.traineddata` rural 3G lag); `opencv.js` is explicitly avoided.
- **Client UI, Validation & Security Helpers:** `shadcn/ui` (pin `@base-ui/react@1.9.0` default or `radix-ui@1.8.1`), `react-hook-form@7.92.0`, `zod@4.6.7`, `react-image-crop@11.1.2`, `@tanstack/react-table@9.3.1`, `date-fns@4.4.0` (`pt-BR`), `sonner@2.0.8`, `@upstash/ratelimit@2.2.0` + `@upstash/redis@1.41.0`, and Cloudflare Turnstile (`@marsidev/react-turnstile` + `siteverify`).
- **Testing & Tooling:** `Vitest@5.1.1` + RTL for unit/domain logic (`Damm`, Zod, yield math); `Playwright@1.65.1` for async Server Components, `proxy.ts` auth flows, and multi-actor E2E; `pgTAP` for SQL RLS/concurrency invariants.

### Expected Features

Chain credibility depends on closing every laundering and spoofing loophole before polishing convenience features (detailed in [FEATURES.md](./FEATURES.md)).

**Must have (table stakes for v1):**
- **Central Admin Company Vetting & Role Lifecycle (`pt-BR`):** Closed onboarding where only Central Admin approves, suspends, or revokes companies and assigns exact single roles (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`).
- **Origin Block Minting (`Mineradora`) & Mandatory First Hop:** Generate non-sequential Damm-checked numeric IDs with quarry metadata, enforcing `Mineradora → Beneficiamento` as the mandatory first custody hop.
- **Two-Party Custody Handoff Protocol:** Explicit `Initiate → Confirm / Reject / Cancel` state transitions blocking unilateral custody attribution and double-transfers.
- **Parent-Child Lot Splitting + Mass-Balance Accounting (`Beneficiamento`):** Split confirmed blocks into linked child certificates capped by parent capacity and cutting waste (`weight_kg` conservation + physical yield bounds).
- **Flexible Forward-Only Stage Routing:** Skip-allowed progression from `Beneficiamento` to `Importadora`, `Distribuidora`, or `Loja` (preventing backward jumps).
- **Zero-Login Public Verification (`pt-BR`) + Manual Damm Baseline:** Instant mobile-first provenance lookup (`Mineradora` origin, lineage, current custody state, skipped-stage explanation badges) anchored by a numeric Damm keypad.
- **Camera Photo OCR Lookup (Post-Spike, User-Confirmed):** 1 cm strip capture + OCR pre-filling the editable numeric field with explicit 1-tap confirmation.
- **Anti-Griefing Consumer Claim/Lock & Duplicate Alerts:** Seller-authorized delivery Claim PIN locking the lot as `Reivindicado / Entregue` and surfacing high-visibility clone warnings on subsequent lookups.
- **Append-Only `chain_events` Ledger & Strict DB RLS:** Non-editable, non-deletable audit trail for every mint, split, transfer, suspension, and claim.

**Should have (differentiators — phase into v1 where cheap or v1.x):**
- Stone-specific cutting yield & waste bands (`~26–32 m²/m³` / `~18–19 m²/tonne` calibrated flooring norms) preventing both false rejections and yield inflation (*in v1 splitting*).
- Skipped-stage transparency badges (*"Venda direta nacional — etapas intermediárias não aplicáveis"*) (*in v1 public timeline*).
- Pre-saw arrival evidence photo at `Beneficiamento` gate + optional quarry/slab photos (*v1 / v1.x*).
- Retroactive company suspension warnings flagging un-delivered descendant lots publicly (*v1 / v1.x*).
- Damm-assisted OCR candidate repair chips alongside zoomed edge crop (*v1.x or v1 post-spike*).
- Multi-operator sub-accounts per company, public registry of certified companies (`Empresas Credenciadas`), lookup velocity/geo anomaly alerts, receiving-dock OCR matching, and printable PDF certificates (*v1.x*).

**Defer (v2+ / Anti-Features to Avoid):**
- Permissionless blockchains/NFTs, QR-code-only marking, self-service unvetted signup, consumer lookup login walls, unilateral transfers, many-to-many parent merging/blending, silent admin history edits, zero-confirmation OCR auto-submit, multi-language (`en`/`es`) UI, native iOS/Android apps, and `NF-e` / `ANM` integrations.

### Architecture Approach

The architecture separates public anonymous interaction from database internals using Next.js BFF Route Handlers and treats PostgreSQL as an authoritative transactional state machine (detailed in [ARCHITECTURE.md](./ARCHITECTURE.md)).

**Major components:**
1. **Public Verification Client (`/verificar`, `/verificar/[code]`):** Mobile-first `pt-BR` Client Components capturing a guided 15–20 cm camera shot via `<input capture="environment">` / fallback `<video>`, cropping a 1:6 strip on `<canvas>` (`<= 1200px`, `< 300 KB`) with strict WebKit bitmap/canvas memory disposal, running Turnstile, and displaying Damm-checked manual/OCR entry plus lineage and clone warnings.
2. **Public BFF Route Handlers (`/api/ocr`, `/api/public/lookup`, `/api/public/claim`):** Server-only firewall (`import 'server-only'`) holding OCR credentials and `SUPABASE_SERVICE_ROLE_KEY`; validates Damm syntax in memory before touching DB/OCR, enforces Upstash IP rate limits and Turnstile `siteverify`, and calls restricted `service_role`-only Postgres RPCs.
3. **Company & Admin Portal (`/painel`, `/admin`):** Authenticated Next.js Server Components + Client Forms + Server Actions (`getUser()` check) driving Central Admin vetting, `Mineradora` minting, two-party transfers, `Beneficiamento` batch splitting, and direct browser-to-Storage signed uploads (`stone-evidence` private bucket).
4. **Network Proxy (`src/proxy.ts`):** Next.js 16 replacement for `middleware.ts`; refreshes `@supabase/ssr` cookies and checks `getClaims()` optimistically for UX redirects (never relied upon as sole authorization).
5. **PostgreSQL Domain Engine (RLS + `SECURITY DEFINER` RPCs):** Enforces live `companies.status = 'approved'` inside `(SELECT auth.uid())` `InitPlan` helpers, generates Feistel-permuted Damm codes, guards transfers via a partial unique index (`WHERE status = 'pending'`) and forward-only matrix (`is_valid_b2b_transition`), executes row-locked (`FOR UPDATE`) splits, stores both `parent_id` and materialized `root_id` (O(1) origin lookup + `SECURITY DEFINER` `WITH RECURSIVE ... CYCLE` traversal), and locks `chain_events` via `REVOKE` + trigger.

### Critical Pitfalls

Eight domain and implementation pitfalls govern the build sequence (detailed in [PITFALLS.md](./PITFALLS.md)); the top five critical clusters are:

1. **Public PostgREST Table Exposure & Sequential ID Enumeration (P1):** Granting `anon` `SELECT` on `certificates` lets attackers scrape every unclaimed ID via `/rest/v1/certificates`; sequential IDs let attackers enumerate valid Damm codes offline. *Avoidance:* `REVOKE ALL` from `anon`, route lookups exclusively through rate-limited BFF RPCs returning sanitized provenance only, and generate >=10-digit non-sequential Feistel/CSPRNG IDs.
2. **Beneficiamento Split Race Conditions & Mass-Balance Unit Inflation (P2):** Separate JS `SELECT` + `INSERT` splits double-allocate on concurrent taps, while unconstrained `tonne → m²` splits allow laundering uncertified rock. *Avoidance:* Run `split_certificate` inside one PL/pgSQL transaction with `SELECT ... FOR UPDATE`, conserve mass in `weight_kg` (`allocated + waste <= initial`), enforce quartzite density/area sanity bounds (~2,650 kg/m³) against declared thickness, and auto-close negligible remainders.
3. **Consumer Claim Spoofing, Griefing & Naive "Valid" Badges (P3):** An open public "Claim" button lets showroom passersby or bots lock honest sellers' inventory, while a binary green badge misleads buyers if stone is still digitally at `Mineradora`. *Avoidance:* Gate claims behind seller-initiated `ready_for_claim` + one-time Delivery Claim PIN + Turnstile, render full custody stage context, and log lookup velocity/distinct-session anomaly alerts.
4. **Stale Suspension JWTs, `user_metadata` Spoofing & Middleware Bypass (P4 + P5):** Checking `auth.jwt()` claims lets suspended companies keep minting for up to 1 hour, `user_metadata` is user-writable, and RLS inside `WITH RECURSIVE` causes timeouts/infinite recursion. *Avoidance:* Check live `companies.status = 'approved'` in DB helpers/RPCs, use `getUser()` in Server Actions (`CVE-2025-29927` defense), set `SET search_path = ''` + `REVOKE EXECUTE FROM PUBLIC, anon` on RPCs, store materialized `root_id`, and run bounded recursive CTEs inside `SECURITY DEFINER` functions with `CYCLE`.
5. **1 cm Rough Quartzite OCR Failure, Camera Blur, WhatsApp WebView & 3G Dropouts (P6 + P7 + P8):** Phone cameras blur at < 8 cm macro distance, WhatsApp in-app browsers break `getUserMedia()`, raw uploads hit Next.js 1 MB Server Action caps, wet diamond saws wash off parent block ink, and rural 3G retries duplicate RPCs. *Avoidance:* Run the **Phase 1 real-stone OCR spike** first; frame at 15–20 cm with `<input capture="environment">` fallback and strict `createImageBitmap` + `1x1` canvas purge; require explicit user confirmation (never silent Damm auto-correct); attach `idempotency_key` UUIDs to all quarry/sawmill RPCs; enforce `cancel`/`reject` transfer escapes and pre-saw arrival photo uploads.

---

## Implications for Roadmap

Based on database trust dependencies, physical-to-digital risk retirement, and the pitfall-to-phase mapping, a **6-phase roadmap** is recommended:

### Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike *(Risk Gate)*
**Rationale:** Real-world OCR read accuracy on dusty, sunlit, 1 cm ink-stamped *Pedra de São Thomé* edges is currently **unresolved / unverifiable** from documentation. Retiring this risk first prevents building the wrong OCR provider, choosing an unreadable font/ink spec, or hardcoding a fragile digit length.
**Delivers:** Benchmark report across >=30 real smartphone photos (rough/sawn, dry/wet/dusty, shade/glare, iOS Safari + Android Chrome + WhatsApp WebView) comparing Google Cloud Vision `TEXT_DETECTION` vs. Gemini 3.5 Flash-Lite vs. Canvas-preprocessed Tesseract.js; locked physical stamp spec (ink type, font, exact fixed digit count: 10 vs. 12 digits); validated `<canvas>` 1:6 ROI cropper prototype (`< 300 KB` payload, WebKit canvas cleanup).
**Addresses:** Unresolved OCR & physical stamp design questions from `questions.md` and `FEATURES.md`.
**Uses:** `react-image-crop`, HTML5 `<canvas>` / `createImageBitmap`, REST Cloud Vision, `@google/genai` (`gemini-3.5-flash-lite`), `tesseract.js` (benchmark only).
**Avoids:** Pitfall 6 (camera macro blur, iOS canvas OOM, WhatsApp WebView breakage) and Pitfall 7 (untested quartzite OCR assumptions).

### Phase 2: Database Trust Foundation, Auth Hardening & Central Admin Vetting
**Rationale:** Every downstream chain link depends on vetted company identities, immutable role assignments, non-sequential Damm ID math, and instant DB-level suspension enforcement.
**Delivers:** Next.js 16 + Tailwind v4 + `shadcn/ui` (`pt-BR`) scaffold with `src/proxy.ts` (`getClaims()`), `@supabase/ssr` client/server utilities, Supabase migrations for `is_valid_damm(text)` + Feistel ID generator + `companies` / `company_members` / `platform_admins` + live-status `InitPlan` RLS helpers, `pgTAP` negative-path security test suite, `/cadastro-empresa` onboarding request flow, and `/admin/empresas` vetting console (approve/suspend/reactivate).
**Addresses:** Central Admin Company Vetting & Role Lifecycle; Damm check-digit shared primitive (`src/lib/damm/damm.ts`).
**Uses:** Next.js `16.4.6`, `@supabase/ssr@0.12.7`, `cdigit@5.0.1`, `zod@4.6.7`, `@tanstack/react-table@9.3.1`, `supabase` CLI + `pgTAP`.
**Avoids:** Pitfall 1 (`anon` table exposure & sequential IDs), Pitfall 4 (stale JWTs on suspension, `user_metadata` escalation, middleware-only auth), and Pitfall 5 (unwrapped `auth.uid()` RLS scans).

### Phase 3: Origin Block Minting, Immutable Audit Ledger & Mandatory First-Hop Handoff
**Rationale:** Once vetted companies exist, `Mineradora` must mint root blocks and transfer custody exclusively to `Beneficiamento` using two-party confirmation and idempotent, append-only audit events before any splitting can occur.
**Delivers:** Migrations & `SECURITY DEFINER` RPCs for root `certificates`, immutable `chain_events` (`REVOKE` + trigger), `transfers` (partial unique index on `pending`, `initiate`/`confirm`/`reject`/`cancel`), `idempotency_key` deduplication, Supabase Storage private bucket (`stone-evidence`) signed upload flow for pre-saw arrival photos, and `/painel` workflows for `Mineradora` minting + `Mineradora → Beneficiamento` handoffs.
**Addresses:** Origin Block Registration & Damm ID Minting; Mandatory First-Hop `Mineradora → Beneficiamento` Enforcement; Two-Party Custody Handoff; Append-Only Audit Trail.
**Implements:** Database-First Trust Model (`SELECT`-only RLS + atomic RPCs), Storage signed evidence pattern.
**Avoids:** Pitfall 8 (quarry 3G double-taps, deadlocked `IN_TRANSIT` transfers without `cancel`/`reject`, wet-saw erasure of parent block IDs before arrival photo capture).

### Phase 4: Parent-Child Lot Splitting, Stone Mass Balance & Downstream Skip Routing
**Rationale:** Splitting cannot ship without row-locked mass-balance conservation and physical yield validation; downstream routing shares the same two-party transfer protocol with skip-allowed forward transitions.
**Delivers:** `certificate_splits` ledger, atomic `split_certificate` RPC (`SELECT ... FOR UPDATE`, `weight_kg` conservation, quartzite density/thickness yield sanity bounds, batch child minting UX for sawmill floors), materialized `root_id` + bounded `SECURITY DEFINER` `WITH RECURSIVE ... CYCLE` lineage query, `is_valid_b2b_transition` matrix enforcing forward-only skip-allowed transfers (`Beneficiamento → Importadora | Distribuidora | Loja`), and `/painel/desdobrar` + downstream transfer UIs.
**Addresses:** Parent-Child Lot Splitting (`Beneficiamento`); Mass-Balance & Stone Conversion Factor Accounting; Flexible Forward-Only Stage Routing.
**Avoids:** Pitfall 2 (concurrent TOCTOU double-splits, `tonne → m²` yield inflation, salami-slicing scrap balances) and Pitfall 5 (RLS recursion timeouts on lineage trees).

### Phase 5: Zero-Login Public Verification, Empirical Camera OCR & Anti-Griefing Claim
**Rationale:** With authentic multi-hop lineages populated and Phase 1 OCR empirical parameters locked, expose public provenance lookup anchored on manual Damm validation, layer in the spike-validated OCR pipeline, and close the chain with seller-authorized consumer claiming.
**Delivers:** `/verificar` & `/verificar/[code]` (`pt-BR`, zero login, high-contrast daylight UI), manual numeric Damm keypad + instant check-digit validation, spike-selected OCR integration (`POST /api/ocr` with `<canvas>` ROI strip crop, Damm candidate chips, and mandatory 1-tap user confirmation), `POST /api/public/lookup` (Upstash Redis rate limiting, O(1) `root_id` + lineage timeline with skipped-stage badges, retroactive suspension banners, lookup telemetry), and `POST /api/public/claim` (Cloudflare Turnstile + `mark_ready_for_claim` seller Delivery Claim PIN + `UNIQUE` `consumer_claims` lock + clone/duplicate warning banner).
**Addresses:** Zero-Login Public Verification (`pt-BR`), Manual Entry Fallback, Camera Photo OCR Lookup, Skipped-Stage Transparency UX, Final Consumer Claim/Lock with Anti-Griefing Guard & Duplicate Warnings.
**Uses:** `@upstash/ratelimit`, `@marsidev/react-turnstile`, spike-verified OCR engine (`@google-cloud/vision` / `@google/genai`).
**Avoids:** Pitfall 1 (public PostgREST scraping), Pitfall 3 (claim griefing/squatting & binary "Autêntico" confusion), Pitfall 6 (WhatsApp WebView / Server Action 1 MB 413 errors), and Pitfall 7 (silent Damm auto-correction).

### Phase 6: Security Hardening, Concurrency Verification & Field Pilot Readiness
**Rationale:** Multi-party anti-counterfeiting systems fail silently when edge-case concurrency, RLS leaks, or field-device glitches go untested until launch.
**Delivers:** Complete `pgTAP` negative-test & parallel `FOR UPDATE` split concurrency verification, `supabase db advisors` audit clearance, Playwright E2E coverage across `Mineradora → Beneficiamento → (skip) → Loja → Consumidor final`, Upstash/GCP billing & rate-limit load checks, and physical mobile walkthrough (`iOS Safari`, `Android Chrome`, `WhatsApp WebView`) covering all items in the PITFALLS "Looks Done But Isn't" checklist.
**Addresses:** End-to-end verification of security, anti-cloning, and quarry/sawmill ergonomics before production pilot.

### Phase Ordering Rationale

- **Risk-First Spike Gate (Phase 1):** Phase 1 resolves the sole **unverified empirical unknown** (1 cm quartzite OCR readability and optimal digit length/font/ink) *before* Phase 3 locks production stamp codes and Phase 5 implements camera OCR UX. *(Note: Phase 2's DB/Auth/Admin foundation has zero dependency on OCR provider choice and may execute in parallel with Phase 1 so long as `certificate_code` accepts `10..12` digits until Phase 1 settles the exact length.)*
- **Trust Boundary Before Domain Flows (Phases 2 → 3 → 4):** Enforcing closed company vetting, live-status RLS, and `SECURITY DEFINER` RPCs in Phase 2 prevents having to retrofit security over permissive PostgREST tables later. Splitting (Phase 4) strictly follows confirmed `Mineradora → Beneficiamento` arrival (Phase 3) because blocks in transit cannot legally be sawn.
- **Manual Verification Baseline Decouples Chain from OCR (Phase 5):** Building `/verificar` around manual Damm-checked numeric input first guarantees the certification chain works end-to-end even if field OCR requires ongoing physical stamp iteration.

### Research Flags

Phases needing deeper research / empirical validation during planning:
- **Phase 1 (CRITICAL — Mandatory Empirical Spike):** Real-world smartphone photo OCR accuracy on 1 cm ink-stamped *Pedra de São Thomé* edges (Cloud Vision vs. Gemini 3.5 Flash-Lite vs. preprocessed Tesseract.js), plus physical ink/font/digit-count testing. Cannot be resolved via documentation.
- **Phase 4 (Moderate Domain Calibration):** Exact São Thomé sawing waste percentages and minimum marketable scrap closeout thresholds across *Serrada*, *Calibrada*, *Filete*, and *Caco* product classes should be confirmed with local *Beneficiamento* operators during planning.
- **Phase 5 (Moderate UX Validation):** Validate final `Loja → Consumidor final` Delivery Claim PIN ergonomics (printed receipt code vs. WhatsApp link/OTP) and whether `10` vs. `12` digits feels manageable under manual entry fallback.

Phases with standard, well-documented patterns (skip research-phase):
- **Phase 2 (DB Trust Layer, Auth & Admin Vetting):** Standard `@supabase/ssr` + Next.js 16 `proxy.ts`, `(SELECT auth.uid())` RLS, and `pgTAP` testing are thoroughly documented.
- **Phase 3 (Minting, Ledger & Two-Party Handoffs):** Deterministic state-machine SQL, partial unique indexes, and signed Storage uploads follow established PostgreSQL/Supabase patterns.
- **Phase 6 (Hardening & E2E Verification):** Standard Playwright, Vitest, `pgTAP`, and `supabase db advisors` practices.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| **Stack** | **MEDIUM-HIGH** | **HIGH** for Next.js `16.4.6`, React `19.3.1`, Tailwind `4.3.5`, Supabase SSR/RLS/Storage, Damm (`cdigit`), Upstash, and testing tools (verified against official docs and npm registry on 2026-11-25). **MEDIUM** for Cloud Vision / Gemini API mechanics; **LOW** for real quartzite OCR performance. |
| **Features** | **HIGH** | Strong convergence across GS1 EPCIS, FSC/RSPO suspension & mass-balance policies, `iTraceiT`/Everledger custody locks, Brazilian IG precedents (*Origem Controlada*), and project constraints. OCR ergonomics remain **MEDIUM** pending physical stone test. |
| **Architecture** | **HIGH** | Database-First Trust Model, `parent_id` + `root_id` `WITH RECURSIVE ... CYCLE`, row-locked `FOR UPDATE` splits, Next.js 16 `proxy.ts`, and isolated BFF `/api/public/*` boundaries are verified against official PostgreSQL, Supabase, Next.js, and Turnstile docs. |
| **Pitfalls** | **HIGH** *(Technical/Fraud)* / **MEDIUM-LOW** *(OCR Field Read Rate)* | Supabase RLS/JWT/CVE-2025-29927, WebKit canvas/camera limits, CETEM stone recovery baselines, and Damm mathematical limits are well-sourced; physical 1 cm stone-edge OCR read accuracy remains empirically untested. |

**Overall confidence:** **MEDIUM-HIGH** *(Ready to plan Phases 1–4 immediately; Phase 5 OCR engine selection awaits Phase 1 spike evidence).*

### Gaps to Address (Unresolved / Pending Spike Verification)

- **GAP 1 — 1 cm Ink-Stamped Rough Quartzite Photo OCR Accuracy *(UNRESOLVED / PENDING SPIKE)*:** Vendor docs confirm Tesseract's Otsu thresholding struggles on noisy textures and Cloud Vision `TEXT_DETECTION` / Gemini VLMs target scene text, but actual read rates under São Thomé quartz sparkle, quarry dust, glare, wet cutting, and ink bleed are **unknown**. *Action:* Execute Phase 1 empirical spike with >=30 real stone photos before selecting the production OCR engine or finalizing `DammCandidatePicker` heuristics.
- **GAP 2 — Physical Ink-Stamp Specification *(UNRESOLVED / PENDING SPIKE)*:** Optimal fixed digit length (10 vs. 12 digits), font geometry (open-aperture sans-serif such as OCR-B / DIN 1451), waterproof solvent pigment ink contrast, and physical stamp dimensions for a 1 cm edge must be validated physically alongside Phase 1 OCR captures.
- **GAP 3 — Regional *Beneficiamento* Yield & Waste Parameters *(NEEDS CALIBRATION)*:** CETEM and stone-trade references establish ~40% quarry extraction recovery, ~2,600–2,700 kg/m³ quartzite density, and ~18–19 m²/tonne calibrated slab norms, but exact upper/lower tolerance bands for irregular *caco* vs. calibrated *serrada/filete* cuts should be parameterized in a config table and calibrated during Phase 4 planning.
- **GAP 4 — Delivery Claim PIN Operational Friction *(NEEDS UX VALIDATION)*:** Validate with pilot `Loja` / `Distribuidora` operators whether generating a short Claim PIN on dispatch/invoice integrates cleanly into Brazilian point-of-sale / WhatsApp delivery workflows.

---

## Sources

### Primary (HIGH confidence)
- **Next.js 16 Official Docs & Security Advisories** (`nextjs.org/docs`, `CVE-2025-29927`) — `proxy.ts` Node.js boundary replacing `middleware.ts`, async `cookies()`/`params`, Server Action `1 MB` `bodySizeLimit`, ESLint 10 flat config, Defense-in-Depth DAL (`getUser()`), Vitest vs. Playwright Server Component guidance.
- **Supabase Official Docs** (`supabase.com/docs`) — `@supabase/ssr` `getClaims()` vs. `getUser()` vs. `getSession()`, RLS `(SELECT auth.uid())` `InitPlan`, `SECURITY DEFINER` `SET search_path = ''` + `REVOKE EXECUTE FROM PUBLIC, anon`, `security_invoker` views, Storage signed upload URLs + `storage.objects` RLS, `pgTAP` (`supabase test db`), Database Advisors.
- **PostgreSQL Official Docs** (`postgresql.org/docs`) — `WITH RECURSIVE ... CYCLE` (PG 14+), `SELECT ... FOR UPDATE`, deterministic lock ordering, `statement_timeout`.
- **npm Registry & UI/Validation Docs** (`npmjs.com`, `ui.shadcn.com`, `tailwindcss.com`, `zod.dev`, `react-hook-form.com`) — Exact package versions verified 2026-11-25 (`next@16.4.6`, `react@19.3.1`, `@supabase/supabase-js@2.119.2`, `@supabase/ssr@0.12.7`, `zod@4.6.7`, `cdigit@5.0.1`, etc.).
- **Damm Quasigroup & Browser Specs** (`Damm 2007, doi:10.1016/j.disc.2006.05.033`, `crockford.com/base32.html`, `developer.mozilla.org`) — Damm 10×10 error-detection envelope, Crockford Base32 OCR ambiguities (`5/S`, `8/B`, `2/Z`, `0/D`), lack of Safari/Firefox `BarcodeDetector`, iOS Safari `playsinline`/canvas/WebView constraints.
- **Cloudflare Turnstile Docs** (`developers.cloudflare.com/turnstile`) — Server-side `siteverify` token verification.

### Secondary (MEDIUM confidence)
- **Google Cloud Vision & Gemini API Docs/Pricing** (`cloud.google.com/vision/docs`, `ai.google.dev/gemini-api/docs`) — `TEXT_DETECTION` scene-text pricing/behavior, `@google/genai` `gemini-3.5-flash-lite` structured JSON schema (`z.toJSONSchema()`), deprecation of `gemini-2.5-flash`. *(API behavior HIGH; stone-surface accuracy LOW until spike.)*
- **Chain-of-Custody & Ornamental Stone Standards** (`fsc.org`, `rspo.org`, `iscc-system.org`, `gs1.org`, `itraceit.io`, `everledger.io`, `sourcemap.com`, `cetem.gov.br`, `agenciasebrae.com.br`, `cnabrasil.org.br`) — Two-party handoffs, retroactive suspension propagation, mass-balance conversion factors, CETEM São Thomé quartzite recovery (~40%) and slab density/area ratios, Brazilian IG traceability precedents.

### Tertiary / Unresolved (LOW confidence — requires empirical validation)
- **Tesseract.js vs. Cloud Vision vs. Gemini on 1 cm Ink-Stamped Rough Quartzite** ([questions.md](./questions.md), `tesseract-ocr.github.io/tessdoc/ImproveQuality`) — Architectural limits of Otsu thresholding are established, but **actual field photo read rates under São Thomé quarry dust, glare, and ink bleed remain unverified pending the Phase 1 physical spike**.

---
*Research completed: 2026-11-25*
*Ready for roadmap: yes*
