# Rastreamento Pedras de São Thomé

## What This Is

A mobile-responsive Portuguese (`pt-BR`) web application built with Next.js and Supabase for origin certification and end-to-end production-chain traceability of *Pedras de São Thomé*. It enables a central certifying authority to vet chain participants (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`), tracks stone blocks from quarry extraction through processing splits and downstream custody transfers, and lets final buyers verify authenticity and chain progress using a camera photo or manual entry of an ink-stamped certificate number on the stone's 1 cm edge.

## Core Value

A final consumer (`Consumidor final`) can verify that a physical stone genuinely originated from a vetted *Pedra de São Thomé* quarry (`Mineradora`) and trace its authentic, tamper-resistant progress through every link in the chain.

## Requirements

### Validated

- ✓ **Phase 2 — Company Vetting & Immutable Governance Ledger:** Central Admin can approve (with immutable role), reject (mandatory reason), suspend (mandatory reason), and reactivate companies across all 5 chain roles via `SECURITY DEFINER` PostgreSQL RPCs, `SELECT`-only RLS, live `companies.status = 'approved'` enforcement, `@supabase/ssr` + `src/proxy.ts` session hardening (`getUser()` in mutating actions), and append-only `chain_events` — Phase 2
- ✓ **Phase 3 — Quarry Minting & Mandatory First-Hop Custody Handoff:** Approved `Mineradora` can mint non-sequential Feistel + Damm numeric block IDs (`XXX-XXX-XXXX`), print 1 cm stamp slips, retry idempotently on 3G (`idempotency_key`), and execute two-party custody transfers exclusively to approved `Beneficiamento` companies (`confirm`/`reject`/`cancel`) — Phase 3
- ✓ **Phase 4 — Parent-Child Lot Splitting, Mass Balance & Downstream Routing:** Approved `Beneficiamento` can atomically batch-split blocks and sub-split child lots (`depth < 10`) under `SELECT ... FOR UPDATE` mass conservation and parameterized `[2200, 3100] kg/m³` quartzite density yield bounds (exempting irregular *caco*), inspect bounded `WITH RECURSIVE ... CYCLE` lineages, manually close out scrap remainders (`split_exhausted`), and execute forward skip-allowed B2B handoffs across `Beneficiamento`, `Importadora`, `Distribuidora`, and `Loja` while blocking unsplit raw quarry block transfers — Phase 4
- ✓ **Phase 5 — Public Provenance Verification, Camera OCR & Retroactive Warnings:** Zero-login `/verificar` and `/verificar/[code]` public provenance lookup with instant Damm validation, rate-limited `/api/public/lookup` & `/api/ocr` BFFs (`@upstash/ratelimit` + `service_role`-only `lookup_certificate_public`), `OCR_PRIMARY_PROVIDER` fallback chain (`google-vision -> gemini -> tesseract`), shared `StoneEdgeOcrCapture` (`1:6` `< 300 KB` + mandatory 1-tap confirmation) across `/verificar` and `Confirmar Recebimento` (`CHAIN-05`), transparent `"Venda direta nacional — etapas intermediárias não aplicáveis"` badges, and Central Admin `GOV-05` retroactive public suspension warnings on un-delivered lots — Phase 5
- ✓ **Phase 6 — Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF:** Approved `Beneficiamento`, `Distribuidora`, and `Loja` sellers can mint, re-issue, cancel (before claim), and WhatsApp-share one-time 6-digit Delivery Claim PINs (`pgcrypto` bcrypt) via `/painel/entregas`, consumers claim/lock certificates atomically via Cloudflare Turnstile + `POST /api/public/claim` (`UNIQUE (certificate_id)` in append-only `consumer_claims` with zero buyer PII), subsequent `/verificar` lookups raise high-visibility duplicate/cloning warning banners (*"Certificado já reivindicado em [data] — possível clonagem"*), and B2B/consumer actors download printable `pt-BR` PDF Origin Certificates via `pdf-lib` (`GET /api/public/certificate-pdf/[code]`) — Phase 6

### Active

- [x] Public verification page (`pt-BR`, no login required) lets a `Consumidor final` photograph the 1 cm ink-stamped certificate number (OCR) or type it manually (with instant Damm check-digit validation) to view authenticity, parent quarry lineage, verified companies, and chain progress
- [x] Central Admin can toggle retroactive public suspension warnings on active un-delivered lots linked to a suspended company without deleting or altering historical events
- [x] `Consumidor final` can claim/lock a certificate upon final delivery so subsequent lookups flag duplicate or cloned ink-stamped numbers and generate a downloadable `pt-BR` PDF Origin Certificate (`Certificado de Origem`)
- [x] Strict Supabase Row-Level Security (RLS) and append-only chain event audit trail covering splits, downstream routing, and public lookup/claim BFF endpoints

### Out of Scope

- Native iOS/Android mobile apps — web-first mobile-responsive Next.js app covers field camera capture and public lookup without app-store overhead
- QR-code-only verification — stones have an edge as thin as ~1 cm with ink stamping, leaving insufficient space/contrast for standard QR codes
- English / multi-language UI (i18n) — v1 targets `pt-BR`; international `Importadora`/buyer translations are deferred to v2
- ERP / Nota Fiscal Eletrônica (NF-e) / ANM government system integrations — deferred until core chain traceability and anti-cloning workflow are validated
- Payments, invoicing, or marketplace/e-commerce checkout — out of scope for traceability & certification

## Context

- **Domain Problem:** Dishonest manufacturers and resellers pass off look-alike stones as genuine *Pedra de São Thomé*. Origin certification anchored at vetted quarries plus visible downstream custody progress protects legitimate producers and end buyers.
- **Chain Flow:** `Mineradora` → `Beneficiamento` (mandatory first hop; parent block splits into linked child certificates) → flexible forward-only progression through `Importadora`, `Distribuidora`, `Loja`, and `Consumidor final` (intermediate stages like `Importadora` or `Distribuidora` may be skipped when not part of a sale).
- **Physical Marking Constraint:** Certificate numbers are ink-stamped onto the side edge of the stone (~1 cm height) on rough quartzite. Standard QR codes do not fit reliably; camera-photo OCR with manual confirmation/fallback is required.
- **Prior Exploration Artifacts:** See `.planning/notes/pedras-sao-thome-traceability.md`, `.planning/research/questions.md`, `.planning/phases/01-ocr-stamp-spike/01-BENCHMARK-REPORT.md`, and `.planning/phases/01-ocr-stamp-spike/01-STAMP-SPEC.md`. Real-world OCR read rates on 1 cm ink-stamped rough quartzite edges remain **pending physical field capture** (`01-BENCHMARK-REPORT.md` Section 2) after automated 36-fixture pipeline validation.

## Constraints

- **Tech stack:** Next.js + Supabase (PostgreSQL, Auth, RLS, Storage/Edge Functions) — mandated project architecture
- **Physical marking:** ~1 cm stone edge with ink stamp — prohibits QR-code-only flows; requires OCR-friendly numeric IDs and manual fallback
- **Code format:** Numeric-only certificate ID with Damm check digit — MDN/spec review refuted Crockford Base32 as fully OCR-safe (`5/S`, `8/B`, `2/Z`, `0/D` collisions) and refuted native Web `BarcodeDetector` cross-browser viability (no Safari/Firefox support)
- **Trust & Security:** Only Central Admin-approved companies may operate in the chain; every transfer uses two-party confirmation and append-only audit events enforced at the database layer (Supabase RLS + SQL constraints/triggers/RPCs)
- **Language:** Portuguese (`pt-BR`) UI in v1

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Central Admin vets every participating company | Prevents dishonest actors from self-registering as a fake `Mineradora` or `Beneficiamento` and minting counterfeit certificates | ✓ Good |
| Parent-to-child splitting at `Beneficiamento` with quantity/area/weight tracking | Tracks cut slabs/lots back to the originating quarry block while guarding against cloning one genuine block into unlimited fake children | ✓ Good |
| Mandatory `Mineradora → Beneficiamento`, flexible skip-allowed routing afterward | Matches real *Pedra de São Thomé* commerce where domestic sales skip `Importadora` or go direct to `Loja` / `Consumidor final` | ✓ Good |
| Two-party custody handoffs (sender initiates, receiver confirms) | Prevents unilateral false custody claims across company boundaries | ✓ Good |
| Numeric-only certificate ID + Damm check digit, ink-stamped on 1 cm stone edge | Fits narrow 1 cm edge, avoids alphanumeric OCR confusion (`5/S`, `8/B`, `2/Z`, `0/D`), and catches single-digit/transposition errors immediately | — Pending |
| Public lookup (no login) + `Consumidor final` claim/lock on delivery | Removes friction for buyer verification while flagging cloned ink-stamped numbers reused after delivery | ✓ Good |
| `pt-BR` UI only in v1 | Focuses v1 delivery on core local chain adoption; defer i18n to v2 | — Pending |
| Next.js 16 + Tailwind v4 + Vitest production workspace initialized in Phase 1 | Reuses `src/lib/damm/damm.ts`, `<canvas>` 1:6 cropper, and pluggable `OcrProvider` adapters directly across Phases 2–6 | ✓ Good |
| Provisional 10-digit Damm code (`XXX-XXX-XXXX`, parameterized via `CERT_CODE_LENGTH`) + pluggable `OcrProvider` adapters | Keeps OCR provider (`google-vision`, `gemini`, `tesseract`) and digit length swappable until physical quarry photo benchmark confirms accuracy | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-11-26 after Phase 6 completion (v1.0 complete)*
