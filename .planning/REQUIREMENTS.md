# Requirements: Rastreamento Pedras de São Thomé

**Defined:** 2026-11-25
**Core Value:** A final consumer (`Consumidor final`) can verify that a physical stone genuinely originated from a vetted *Pedra de São Thomé* quarry (`Mineradora`) and trace its authentic, tamper-resistant progress through every link in the chain.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### OCR & Physical Stamp Validation

- [x] **SPIKE-01**: Team can benchmark OCR accuracy across `>= 30` real smartphone photos of 1 cm ink-stamped *Pedra de São Thomé* edges (comparing Google Cloud Vision `TEXT_DETECTION`, Gemini 3.5 Flash-Lite, and preprocessed Tesseract.js across iOS Safari, Android Chrome, and WhatsApp WebView) and document the selected provider/fallback
- [x] **SPIKE-02**: Team can validate and lock the physical ink-stamp specification (fixed digit count of 10 or 12 digits, open-aperture font, solvent ink contrast, and `<canvas>` 1:6 ROI strip crop `< 300 KB`) before locking production OCR UI

### Authentication & Governance

- [x] **GOV-01**: Company representative can submit a registration request (company name, CNPJ, municipality, desired chain role, credentials) without gaining active chain permissions until Central Admin approval
- [x] **GOV-02**: Authenticated user session persists across browser refreshes via `@supabase/ssr` with Next.js `src/proxy.ts` cookie sync and `getUser()` verification on mutating Server Actions
- [x] **GOV-03**: Central Admin can review pending company requests and approve or reject each company with an immutable assigned chain role (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`)
- [x] **GOV-04**: Central Admin can suspend or reactivate an existing company, immediately blocking new mints, splits, and outbound transfers via live PostgreSQL `companies.status = 'approved'` RLS/RPC checks
- [x] **GOV-05**: Central Admin can toggle a public retroactive suspension warning on active un-delivered lots associated with a suspended company without deleting or altering historical events
- [x] **GOV-06**: Every chain mutation (vetting, mint, transfer, split, claim, suspension) appends an immutable record to `chain_events` (`UPDATE`/`DELETE` blocked via `REVOKE` + trigger) executed exclusively through `SECURITY DEFINER` PostgreSQL RPCs with `SELECT`-only table RLS

### Origin Minting

- [x] **MINT-01**: Approved `Mineradora` can register a raw stone block/lot (quarry location, stone variety, initial `weight_kg`, dimensions/area) and receive a unique non-sequential numeric certificate ID with a trailing Damm check digit validated in both browser (`cdigit`) and PostgreSQL (`is_valid_damm`)
- [x] **MINT-02**: Approved `Mineradora` can view its minted blocks, copy/print formatted numeric IDs for 1 cm ink-stamping, and inspect current custody and split status
- [x] **MINT-03**: Quarry and sawmill mutating RPCs accept a client-generated `idempotency_key` so rural 3G retries and double-taps cannot create duplicate blocks, splits, or transfers

### Custody Handoffs & Routing

- [x] **CHAIN-01**: Approved `Mineradora` can initiate a custody transfer of a minted raw block **only** to an approved `Beneficiamento` company (mandatory `Mineradora → Beneficiamento` first hop enforced in PostgreSQL)
- [x] **CHAIN-02**: Current custodian can initiate a two-party transfer (`pending_transfer`) to a vetted downstream company and cancel it while pending, with at most one active pending transfer per certificate
- [x] **CHAIN-03**: Designated receiving company can inspect incoming pending transfers and either confirm physical receipt (taking custody) or reject with a mandatory reason (returning custody to sender)
- [x] **CHAIN-04**: Approved `Beneficiamento`, `Importadora`, and `Distribuidora` companies can transfer processed child certificates forward to any vetted downstream role (`Importadora`, `Distribuidora`, `Loja`), skipping inapplicable stages while blocking backward stage jumps in PostgreSQL
- [x] **CHAIN-05**: Receiving company operator can photograph the 1 cm ink-stamped certificate number inside `Confirmar Recebimento` (reusing the camera OCR + manual confirmation component) to verify physical stone identity against the incoming pending transfer

### Lot Splitting & Mass Balance

- [x] **SPLIT-01**: Approved `Beneficiamento` holding confirmed custody of a parent block can split it into one or more linked child certificates, each minted with a fresh non-sequential numeric Damm-checked ID inheriting `parent_id` and materialized `root_id` (origin `Mineradora`)
- [x] **SPLIT-02**: Lot splitting executes inside a single row-locked (`SELECT ... FOR UPDATE`) PostgreSQL transaction enforcing mass conservation (`sum(children_weight_kg) + declared_waste_kg <= parent_initial_weight_kg`) and physical quartzite density/thickness yield sanity bounds, rejecting concurrent double-splits or over-allocation
- [x] **SPLIT-03**: `Beneficiamento` operator sees a live `Saldo do Bloco` gauge (`Alocado + Perda declarada vs. Capacidade`) during splitting and can explicitly close out negligible unmarketable scrap remainders

### Public Verification & Camera OCR

- [x] **VERIF-01**: Unauthenticated `Consumidor final` can open a mobile-first `pt-BR` public lookup page (`/verificar`) without logging in and type a numeric certificate ID (`inputMode="numeric"`) with instant client-side Damm check-digit feedback
- [x] **VERIF-02**: Public lookup queries exclusively through a rate-limited Next.js BFF Route Handler (`/api/public/lookup` with Upstash rate limiting and zero `anon` PostgREST table access) and displays authenticity status, origin `Mineradora`, parent-to-child lineage, verified company timeline, current custody stage, and any active retroactive suspension warning
- [x] **VERIF-03**: Public provenance timeline labels intentionally skipped domestic stages (*"Venda direta nacional — etapas intermediárias não aplicáveis"*) so direct sales read clearly as valid rather than incomplete
- [x] **VERIF-04**: Unauthenticated `Consumidor final` can capture or upload a photo of the 1 cm ink-stamped stone edge (`<input accept="image/*" capture="environment">` compatible with iOS Safari, Android Chrome, and WhatsApp WebView), crop it to a 1:6 strip on `<canvas>` (`< 300 KB` with canvas cleanup), send it to a rate-limited `/api/ocr` endpoint using the spike-selected OCR provider, and explicitly confirm/edit the extracted digits in 1 tap before lookup

### Consumer Claim, Anti-Cloning & Provenance Document

- [x] **CLAIM-01**: Final B2B seller (`Beneficiamento`, `Distribuidora`, or `Loja` holding custody of a child certificate) can mark a lot as ready for consumer delivery (`mark_ready_for_claim`), generating a one-time Delivery Claim PIN to share on the receipt/invoice or via WhatsApp
- [x] **CLAIM-02**: `Consumidor final` can claim/lock a delivered certificate on `/verificar` by entering the seller-issued Delivery Claim PIN and passing Cloudflare Turnstile verification, transitioning it atomically (`UNIQUE` constraint) to `Reivindicado / Entregue`
- [x] **CLAIM-03**: Any subsequent public lookup of an already-claimed certificate displays a high-visibility duplicate/cloning warning banner (*"Certificado já reivindicado em [data] — possível clonagem"*)
- [x] **CLAIM-04**: Verified B2B actors and consumers can download a printable `pt-BR` PDF Origin Certificate (`Certificado de Origem`) summarizing the certificate ID, quarry origin, parent block lineage, verified custodial timeline, and current status

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Governance & Operations

- **DIR-01**: Public searchable registry of certified companies (`Empresas Credenciadas`)
- **AUTH-V2-01**: Multi-operator staff sub-accounts managed by each approved company
- **EVID-01**: Optional quarry block and pre-saw arrival reference photo gallery in Supabase Storage
- **OPS-01**: Automated timeout reminders for stale `pending_transfer` handoffs (>72h)
- **OPS-02**: Multi-lot shipment manifests grouping multiple child IDs onto one transport load without merging certificates

### Verification & Integrations

- **OCR-V2-01**: Damm-assisted OCR candidate repair chips alongside zoomed edge crop
- **SEC-V2-01**: Lookup velocity and geographic clone-anomaly telemetry alerts in Central Admin dashboard
- **I18N-01**: Multi-language (`en`/`es`) UI localization for international `Importadora` partners and buyers
- **INT-01**: External ERP, Nota Fiscal Eletrônica (`NF-e`), and `ANM` integrations

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Permissionless blockchain / smart contracts / NFTs | Adds wallet/key-recovery friction without solving physical-to-digital origin truth; Central Admin vetting + append-only Postgres ledger is stronger |
| QR-code-only physical marking | Stone edge can be ~1 cm wide with ink stamping, lacking reliable area/contrast for standard QR codes |
| Self-service unvetted company signup | Defeats core anti-counterfeiting guarantee by allowing fake `Mineradora` accounts |
| Login wall for consumer verification | Causes >90% consumer drop-off at point of sale / construction site |
| Unilateral custody transfers | Enables phantom inventory dumping onto reputable downstream companies |
| Unlimited splitting without mass-balance caps | Enables laundering counterfeit stone behind one genuine quarry block |
| Many-to-many lot merging / blending in v1 | Dilutes clear 1-parent quarry attribution and adds DAG complexity |
| Silent admin editing or deleting of historical events | Destroys audit trail evidentiary integrity under dispute |
| Zero-confirmation OCR auto-submit | Multi-digit rough-stone OCR misreads can occasionally pass 1-digit Damm check (~10%) and validate the wrong lot |
| Native iOS / Android mobile apps | Web-first mobile-responsive Next.js app covers camera capture and public lookup without app-store overhead |
| Payments / invoicing / e-commerce checkout | Outside traceability and origin certification scope |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| SPIKE-01 | Phase 1 | Complete (provisional — field checklist in 01-BENCHMARK-REPORT.md) |
| SPIKE-02 | Phase 1 | Complete (provisional — field checklist in 01-BENCHMARK-REPORT.md) |
| GOV-01 | Phase 2 | Complete |
| GOV-02 | Phase 2 | Complete |
| GOV-03 | Phase 2 | Complete |
| GOV-04 | Phase 2 | Complete |
| GOV-05 | Phase 5 | Complete |
| GOV-06 | Phase 2 | Complete |
| MINT-01 | Phase 3 | Complete |
| MINT-02 | Phase 3 | Complete |
| MINT-03 | Phase 3 | Complete |
| CHAIN-01 | Phase 3 | Complete |
| CHAIN-02 | Phase 3 | Complete |
| CHAIN-03 | Phase 3 | Complete |
| CHAIN-04 | Phase 4 | Complete |
| CHAIN-05 | Phase 5 | Complete |
| SPLIT-01 | Phase 4 | Complete |
| SPLIT-02 | Phase 4 | Complete |
| SPLIT-03 | Phase 4 | Complete |
| VERIF-01 | Phase 5 | Complete |
| VERIF-02 | Phase 5 | Complete |
| VERIF-03 | Phase 5 | Complete |
| VERIF-04 | Phase 5 | Complete |
| CLAIM-01 | Phase 6 | Complete |
| CLAIM-02 | Phase 6 | Complete |
| CLAIM-03 | Phase 6 | Complete |
| CLAIM-04 | Phase 6 | Complete |

**Coverage:**
- v1 requirements: 27 total
- Mapped to phases: 27
- Unmapped: 0 ✓

---
*Requirements defined: 2026-11-25*
*Last updated: 2026-11-26 after Phase 6 completion*