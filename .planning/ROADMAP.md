# Roadmap: Rastreamento Pedras de São Thomé

## Overview

*Rastreamento Pedras de São Thomé* delivers end-to-end origin certification and chain-of-custody traceability in `pt-BR` across six Vertical MVP slices. It begins by retiring the sole unverified empirical risk—1 cm ink-stamped rough quartzite camera OCR accuracy and physical stamp specification—before locking the database-first Supabase trust foundation (`Central Admin` company vetting and immutable `chain_events`), enabling `Mineradora` Damm-checked block minting and mandatory `Mineradora → Beneficiamento` handoffs, enforcing row-locked mass-conserving block splits and forward-only skip-allowed downstream routing, exposing zero-login `/verificar` provenance lookup with camera OCR and retroactive suspension warnings, and closing the loop with PIN-gated `Consumidor final` delivery claims, clone alerts, and printable PDF Origin Certificates.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike** - Benchmark smartphone OCR accuracy on >=30 real 1 cm quartzite edge photos and lock the physical ink-stamp spec (completed 2026-11-25)
- [x] **Phase 2: Company Onboarding, Auth Hardening & Central Admin Vetting** - Deliver DB-enforced company vetting, immutable `chain_events` ledger, and SSR session security (completed 2026-11-25)
- [x] **Phase 3: Quarry Origin Minting & Mandatory First-Hop Custody Handoff** - Enable `Mineradora` Damm-checked block minting, idempotent 3G RPCs, and two-party `Mineradora → Beneficiamento` handoffs (completed 2026-11-25)
- [x] **Phase 4: Parent-Child Lot Splitting, Mass Balance & Downstream Routing** - Enforce row-locked mass-conserving `Beneficiamento` splitting and forward-only skip-allowed B2B transfers (completed 2026-11-25)
- [x] **Phase 5: Public Provenance Verification, Camera OCR & Retroactive Warnings** - Launch zero-login `/verificar` lookup, spike-selected `/api/ocr` capture, receiving-dock OCR matching, and admin suspension warnings (completed 2026-11-26)
- [x] **Phase 6: Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF** - Enable PIN-gated consumer delivery locks, duplicate/clone banners, and printable `pt-BR` PDF Origin Certificates (completed 2026-11-26)

## Phase Details

### Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike
**Goal:** As a product team, I want to benchmark OCR engines and lock the 1 cm ink-stamp spec on real quartzite photos, so that production ID lengths and camera OCR work reliably in the field.
**Mode:** mvp
**Depends on**: Nothing (first phase)
**Requirements**: SPIKE-01, SPIKE-02
**Success Criteria** (what must be TRUE):
  1. Team can capture or upload smartphone photos of 1 cm ink-stamped *Pedra de São Thomé* edges across iOS Safari, Android Chrome, and WhatsApp WebView, crop a 1:6 ROI strip under 300 KB via `<canvas>` without memory crashes, and run side-by-side OCR benchmarks.
  2. Team obtains a recorded accuracy, latency, and cost benchmark across >=30 real rough/sawn, dry/wet/dusty, and shade/glare stone photos comparing Google Cloud Vision `TEXT_DETECTION`, Gemini 3.5 Flash-Lite, and preprocessed Tesseract.js, with a documented provider and fallback decision.
  3. Team locks the physical ink-stamp specification—fixed digit count (10 or 12 digits), open-aperture font, solvent ink contrast, and framing guidance—before production certificate IDs and OCR UI are built.
**Plans**: 3 plans
**UI hint**: no

Plans:
- [x] 01-01-PLAN.md — Next.js 16 workspace scaffold, Tailwind v4, Vitest, and configurable Damm check-digit module (`cdigit`)
- [x] 01-02-PLAN.md — `<canvas>` 1:6 cropper (`< 300 KB`), Tesseract adaptive preprocessor, and separated browser/Node `OcrProvider` adapters
- [x] 01-03-PLAN.md — `/api/spike/ocr`, mobile `/spike/ocr` workbench, 36-image synthetic benchmark, and provisional stamp/benchmark docs

### Phase 2: Company Onboarding, Auth Hardening & Central Admin Vetting
**Goal:** As a Central Admin, I want to vet, approve, and suspend participating companies with DB-enforced roles and audit logging, so that only trusted actors can operate in the chain.
**Mode:** mvp
**Depends on**: Phase 1
**Requirements**: GOV-01, GOV-02, GOV-03, GOV-04, GOV-06
**Success Criteria** (what must be TRUE):
  1. A company representative can submit a `pt-BR` onboarding request (company name, CNPJ, municipality, desired chain role, credentials) and remains blocked from operational routes and chain mutations until approved.
  2. Authenticated user sessions persist across browser refreshes via `@supabase/ssr` and `src/proxy.ts` cookie sync, and every mutating Server Action re-verifies the user session via `getUser()`.
  3. Central Admin can review pending requests in `/admin/empresas` and approve (assigning an immutable role: `Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, or `Loja`) or reject each company.
  4. Central Admin can suspend or reactivate an existing company, immediately blocking new mints, splits, and outbound transfers via live PostgreSQL `companies.status = 'approved'` RLS/RPC checks.
  5. Every vetting and suspension mutation appends an immutable record to `chain_events` through `SECURITY DEFINER` PostgreSQL RPCs (`SELECT`-only table RLS, `UPDATE`/`DELETE` blocked via `REVOKE` + trigger).
**Plans**: 3 plans
**UI hint**: yes

Plans:
- [x] 02-01-PLAN.md — Supabase packages, Damm/RBAC/chain_events migrations (`0001`–`0004`), `seed.sql`, `pgTAP` & SQL parity tests
- [x] 02-02-PLAN.md — Strict DB types, Supabase SSR/admin clients, Next.js 16 `src/proxy.ts`, Auth DAL (`getUser()`), and CNPJ/governance schemas
- [x] 02-03-PLAN.md — Institutional `pt-BR` UI primitives, `/entrar`, `/cadastro-empresa`, `/painel` gate, and `/admin/empresas` vetting console

### Phase 3: Quarry Origin Minting & Mandatory First-Hop Custody Handoff
**Goal:** As a vetted Mineradora and Beneficiamento, I want to mint Damm-checked raw block IDs and execute confirmed first-hop transfers, so that stone custody enters the chain accurately.
**Mode:** mvp
**Depends on**: Phase 2
**Requirements**: MINT-01, MINT-02, MINT-03, CHAIN-01, CHAIN-02, CHAIN-03
**Success Criteria** (what must be TRUE):
  1. An approved `Mineradora` can register a raw stone block/lot (quarry location, stone variety, initial `weight_kg`, dimensions/area) and receive a unique non-sequential numeric certificate ID at the locked Phase 1 digit count with a trailing Damm check digit validated in browser (`cdigit`) and PostgreSQL (`is_valid_damm`).
  2. An approved `Mineradora` can view its minted blocks, copy/print formatted numeric IDs for 1 cm ink-stamping, inspect custody/split status, and retry submissions on rural 3G without creating duplicate blocks or transfers (`idempotency_key`).
  3. An approved `Mineradora` can initiate a custody transfer of a minted raw block **only** to an approved `Beneficiamento` (non-`Beneficiamento` targets rejected in PostgreSQL) and can cancel the pending transfer before confirmation, with at most one active pending transfer per certificate.
  4. The designated `Beneficiamento` can inspect incoming pending transfers and either confirm physical receipt (taking custody) or reject with a mandatory reason (returning custody to the `Mineradora`).
**Plans**: 3 plans
**UI hint**: yes

Plans:
- [x] 03-01-PLAN.md — Migrations `0005`–`0006` (`certificates`, `transfers`, `idempotency_keys`, Feistel+Damm, `SELECT`-only RLS, RPCs), `seed.sql`, `pgTAP` & SQL parity tests
- [x] 03-02-PLAN.md — Strict Phase 3 DB types, Zod v4 mint/transfer schemas, and Server Actions (`/painel/emitir`, `/painel/transferir`)
- [x] 03-03-PLAN.md — Lean 3G quarry minting console, 1 cm printable stamp slip, two-party transfer console, and live `/painel` dashboard

### Phase 4: Parent-Child Lot Splitting, Mass Balance & Downstream Routing
**Goal:** As a Beneficiamento and downstream seller, I want to split received blocks under mass conservation and forward child lots along valid routes, so that processed stone stays traced to its quarry.
**Mode:** mvp
**Depends on**: Phase 3
**Requirements**: SPLIT-01, SPLIT-02, SPLIT-03, CHAIN-04
**Success Criteria** (what must be TRUE):
  1. An approved `Beneficiamento` holding confirmed custody of a parent block can split it into linked child certificates, each minted with a fresh non-sequential numeric Damm-checked ID inheriting `parent_id` and materialized `root_id` (origin `Mineradora`).
  2. Splitting executes inside a single row-locked (`SELECT ... FOR UPDATE`) PostgreSQL transaction enforcing mass conservation (`sum(children_weight_kg) + declared_waste_kg <= parent_initial_weight_kg`) and quartzite density/thickness yield sanity bounds, rejecting concurrent double-splits or over-allocation.
  3. The `Beneficiamento` operator sees a live `Saldo do Bloco` gauge (`Alocado + Perda declarada vs. Capacidade`) during splitting and can explicitly close out negligible unmarketable scrap remainders.
  4. Approved `Beneficiamento`, `Importadora`, and `Distribuidora` companies can transfer processed child certificates forward via two-party handoffs to any vetted downstream role (`Importadora`, `Distribuidora`, or `Loja`), skipping inapplicable stages while PostgreSQL blocks backward stage jumps.
**Plans**: 3 plans
**UI hint**: yes

Plans:
- [x] 04-01-PLAN.md — Migrations `0007`–`0008` (`stone_yield_params`, `certificate_splits`, hardened `initiate_transfer`, `split_certificate`, `close_certificate_remainder`, `get_certificate_lineage`), `seed.sql` (`Importadora`), `pgTAP` & SQL invariant tests
- [x] 04-02-PLAN.md — `requireApprovedCompanyRole`, `database.types.ts`, isomorphic `split.ts` & `transfer.ts`, `/painel/desdobrar` & `/painel/transferir` Server Actions
- [x] 04-03-PLAN.md — `/painel/desdobrar` (`BeneficiamentoSplitConsole`), generalized 5-role `/painel/transferir` (`CustodyTransferConsole`), updated `/painel`, and RTL suites

### Phase 5: Public Provenance Verification, Camera OCR & Retroactive Warnings
**Goal:** As a consumer or dock operator, I want to look up certificates manually or via 1 cm stone-edge photo OCR, so that I can verify origin lineage and active alerts without logging in.
**Mode:** mvp
**Depends on**: Phase 1, Phase 4
**Requirements**: VERIF-01, VERIF-02, VERIF-03, VERIF-04, CHAIN-05, GOV-05
**Success Criteria** (what must be TRUE):
  1. An unauthenticated `Consumidor final` can open `/verificar` on mobile without logging in and type a numeric certificate ID (`inputMode="numeric"`) with instant client-side Damm check-digit feedback.
  2. Public lookups route exclusively through a rate-limited BFF (`/api/public/lookup`, zero `anon` PostgREST table access) and display authenticity status, origin `Mineradora`, parent-to-child lineage, verified company timeline, current custody stage, and clear badges for intentionally skipped domestic stages (*"Venda direta nacional — etapas intermediárias não aplicáveis"*).
  3. Central Admin can toggle a public retroactive suspension warning on active un-delivered lots linked to a suspended company without altering historical `chain_events`, and affected `/verificar` lookups surface that warning clearly.
  4. Both an unauthenticated consumer on `/verificar` and a receiving operator inside `Confirmar Recebimento` can photograph a 1 cm ink-stamped stone edge (iOS Safari, Android Chrome, WhatsApp WebView), have it cropped (`< 300 KB`) and extracted via the spike-selected `/api/ocr` provider, and confirm or edit the digits in 1 tap before lookup or receipt matching.
**Plans**: 4 plans
**UI hint**: yes

Plans:
- [x] 05-01-PLAN.md — Upstash rate-limiter deps, migration `0009` (`companies` retroactive warning columns, `admin_set_suspension_warning`, `service_role`-only `lookup_certificate_public`), `pgTAP` & SQL parity tests
- [x] 05-02-PLAN.md — `database.types.ts` update, isomorphic `public-lookup.ts`, server-only Upstash/in-memory `rate-limit.ts` & env-driven `OCR_PRIMARY_PROVIDER` `production.ts`, `POST /api/public/lookup` & `POST /api/ocr` BFF routes
- [x] 05-03-PLAN.md — Browser-only `StoneEdgeOcrCapture` (`1:6` `< 300 KB` + 1-tap confirm), `PublicVerificationConsole`, zero-login `/verificar` & `/verificar/[code]`, homepage `/` CTA, and `src/proxy.test.ts`
- [x] 05-04-PLAN.md — `GOV-05` `toggleSuspensionWarningAction` & `AdminCompaniesConsole` modal, `CHAIN-05` `CustodyTransferConsole` receiving-dock OCR match/mismatch + 1-tap rejection, and full `next build`

### Phase 6: Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF
**Goal:** As a final seller and Consumidor final, I want to lock delivered lots with a Claim PIN and download a PDF origin certificate, so that reused stamp numbers trigger clone warnings.
**Mode:** mvp
**Depends on**: Phase 5
**Requirements**: CLAIM-01, CLAIM-02, CLAIM-03, CLAIM-04
**Success Criteria** (what must be TRUE):
  1. A final B2B seller (`Beneficiamento`, `Distribuidora`, or `Loja` holding custody of a child certificate) can mark a lot ready for consumer delivery (`mark_ready_for_claim`), generating a one-time Delivery Claim PIN to share on a receipt/invoice or via WhatsApp.
  2. A `Consumidor final` can claim/lock a delivered certificate on `/verificar` by entering the seller-issued Delivery Claim PIN and passing Cloudflare Turnstile verification, transitioning it atomically (`UNIQUE` constraint) to `Reivindicado / Entregue`.
  3. Any subsequent public lookup of an already-claimed certificate displays a high-visibility duplicate/cloning warning banner (*"Certificado já reivindicado em [data] — possível clonagem"*).
  4. Verified B2B actors and consumers can download a printable `pt-BR` PDF Origin Certificate (`Certificado de Origem`) summarizing the certificate ID, quarry origin, parent block lineage, verified custodial timeline, and current status.
**Plans**: 3 plans
**UI hint**: yes

Plans:
- [x] 06-01-PLAN.md — Install `pdf-lib` & `@marsidev/react-turnstile`, migration `0010` (`consumer_claims`, `mark_ready_for_claim`, `cancel_ready_for_claim`, `claim_certificate_public`, extended `lookup_certificate_public`), `pgTAP` & SQL contract tests
- [x] 06-02-PLAN.md — `database.types.ts`, claim/PDF rate limits, Turnstile verifier, WinAnsi-safe `pdf-lib` generator, `POST /api/public/claim`, `GET /api/public/certificate-pdf/[code]`, and `/painel/entregas/actions.ts`
- [x] 06-03-PLAN.md — `/painel/entregas` (`ConsumerDeliveryConsole`), `/painel` & `/painel/transferir` CTAs, `/verificar` claim + Turnstile + `CLAIM-03` cloning banner + `CLAIM-04` PDF downloads, and full verification

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4 → 5 → 6

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike | 3/3 | Complete | 2026-11-25 |
| 2. Company Onboarding, Auth Hardening & Central Admin Vetting | 3/3 | Complete | 2026-11-25 |
| 3. Quarry Origin Minting & Mandatory First-Hop Custody Handoff | 3/3 | Complete | 2026-11-25 |
| 4. Parent-Child Lot Splitting, Mass Balance & Downstream Routing | 3/3 | Complete | 2026-11-25 |
| 5. Public Provenance Verification, Camera OCR & Retroactive Warnings | 4/4 | Complete | 2026-11-26 |
| 6. Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF | 3/3 | Complete | 2026-11-26 |
