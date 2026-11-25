# Feature Research

**Domain:** Ornamental Stone Origin Certification & Anti-Counterfeiting Production-Chain Traceability (*Pedras de São Thomé*)
**Researched:** 2026-11-25
**Confidence:** HIGH (governance, chain-of-custody, mass-balance, two-party handoffs, anti-cloning claim locks); MEDIUM (1 cm rough quartzite ink-stamp photo OCR ergonomics — pending field photo spike per `questions.md`)

## Feature Landscape

### Table Stakes (Users Expect These)

Features required for the certification system to be credible, tamper-resistant, and usable across all chain links (`Mineradora` through `Consumidor final`). Missing any of these renders the origin claim bypassable or unusable in real commerce.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Central Admin Company Vetting & Role Lifecycle** | Without central gating (analogous to FSC/RSPO Certification Bodies or AMIST's governance of the INPI *Denominação de Origem* Pedra São Tomé), counterfeiters self-register as fake quarries and mint "authentic" certificates for inferior stone. | MEDIUM | Admin approves/rejects/suspends companies; assigns exact role (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`), CNPJ, city/IG-zone metadata, and active status. Must gate all write RPCs via Supabase RLS. |
| **Origin Block Registration & Numeric Damm-Checked ID Minting** | A vetted `Mineradora` needs to register extracted stone blocks/lots and obtain a short, stampable ID to ink-stamp on a ~1 cm rough stone edge before shipping. | LOW | Numeric-only ID + Damm check digit avoids Crockford Base32 (`5/S`, `8/B`, `2/Z`, `0/D`) OCR collisions and catches 100% of single-digit and adjacent-transposition errors. Captures origin quarry, date, rough volume/weight/area (`m³`/`kg`/`m²`), and stone variety. |
| **Mandatory First-Hop `Mineradora → Beneficiamento` Enforcement** | Raw quarry blocks cannot enter retail directly as finished tiles/slabs without cutting/beneficiation; bypassing `Beneficiamento` breaks block-to-slab lineage. | LOW | Enforced at PostgreSQL state-machine/RPC level: only `Mineradora` can mint parent certificates, and a parent certificate's first custody transfer target *must* be a vetted `Beneficiamento`. |
| **Two-Party Custody Handoff (Initiate → Confirm / Reject)** | Unilateral transfers allow a dishonest sender to dump custody onto a reputable `Loja` on paper without physical delivery, or a receiver to claim unshipped inventory. Standard across GS1 EPCIS and `iTraceiT`. | MEDIUM | State machine: `in_custody` → `pending_transfer` (sender specifies vetted receiver + lot/qty) → `in_custody` at receiver upon explicit confirmation, or reverted upon receiver `reject` (with reason) or sender `cancel`. Prevents moving a lot while `pending_transfer`. |
| **Parent-Child Lot Splitting (`Beneficiamento`)** | One raw quarry block is sawn into many slabs/tile pallets sold to different buyers; each downstream lot needs its own stampable ID linked back to the parent block and `Mineradora`. | MEDIUM | `Beneficiamento` receives a confirmed parent block and spawns child certificates (each with a fresh Damm-checked numeric ID and `parent_certificate_id`). Children inherit `origin_mineradora_id` and quarry provenance automatically. |
| **Mass-Balance Accounting on Lot Splits** | Splitting without quantity/area/weight caps enables "stone laundering"—turning one genuine block into unlimited counterfeit child lots (the core fraud risk in FSC/RSPO/ISCC mass-balance chains). | MEDIUM | Track parent input capacity minus cumulative child allocations and declared cutting waste (`perda de serragem/aparas`). Hard-block splits that exceed remaining parent balance (accounting for real stone cutting yields/waste; see Differentiators). |
| **Flexible Forward-Only Stage Routing (Skip-Stage State Machine)** | Domestic *Pedra de São Thomé* commerce routinely skips `Importadora` (or sells direct from `Beneficiamento` to `Loja` or `Consumidor final`). A rigid linear workflow causes immediate operator workarounds. | MEDIUM | Extended finite state machine allowing forward-only transitions from `Beneficiamento` to any downstream vetted role (`Importadora`, `Distribuidora`, `Loja`, or final delivery), blocking backward jumps (`Loja → Beneficiamento`) and role impersonation in SQL/RLS. |
| **Zero-Login Public Verification Lookup (`pt-BR`)** | Anti-counterfeiting apps with login walls suffer >90% consumer abandonment. Homebuyers, architects, and builders at a showroom or construction site expect instant browser lookup. | LOW | Public Next.js route (`pt-BR`), mobile-first, no auth required. Returns clear status badge, origin `Mineradora`, parent block lineage, processing date, verified custodial chain, and current state. |
| **Manual ID Entry Fallback + Instant Damm Check-Digit Validation** | Rough quartzite, quarry dust, glare, or smudged ink on a 1 cm edge will defeat camera OCR in some field conditions; manual typing is the guaranteed safety net. | LOW | `<input inputmode="numeric">` with instant client-side Damm check-digit validation rejecting typos/OCR misreads before querying the DB, giving clear `pt-BR` guidance. |
| **Camera Photo Capture + Edge OCR Lookup (with User Confirmation)** | Typing 10–14 digits from a dusty stone edge on a job site creates friction; mobile browser camera capture makes verification approachable for non-technical buyers. | HIGH | Viewfinder targeting strip (~1 cm edge aspect ratio), photo upload/capture fallback, preprocessing + OCR returning editable digits in the manual field for **explicit 1-tap user confirmation** before lookup (pending field photo spike for accuracy). |
| **Final Consumer Delivery Lock / Claim & Duplicate-Lookup Warning** | A valid static number stamped on a stone can be copied onto counterfeit pallets unless post-delivery lookups flag reuse. | MEDIUM | Transitions certificate to `Reivindicado / Entregue` upon final delivery/claim. Any subsequent public lookup changes from green *"Autêntico"* to a high-visibility warning (*"Certificado já reivindicado em [data] — possível clonagem"*) with lookup count. |
| **Append-Only Audit Trail & Database-Level RLS** | If operators or compromised client code can overwrite or delete custody events, chain integrity fails under dispute. | MEDIUM | Immutable `chain_events` log (insert-only, no `UPDATE`/`DELETE` policies) recording actor, role, timestamp, event type, and quantities; all state transitions executed inside atomic PostgreSQL RPCs. |

### Differentiators (Competitive Advantage)

Features that go beyond baseline traceability to solve real *Pedra de São Thomé* physical, commercial, and anti-fraud realities.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Stone-Specific Conversion Factor & Waste-Tolerance Accounting** | Natural stone gang-sawing loses ~15–25% to kerf/slurry dust and ~10–15% to outer trimmings/fissures (typical block yield: ~26–32 m² of 2–3 cm slabs per m³). Naive 1:1 mass conservation breaks legitimate cutters; modeling expected yield bands + declared scrap blocks *both* false errors and over-allocation fraud. | MEDIUM | Parent split UI displays a live `Saldo do Bloco` gauge (`Alocado + Perda declarada vs. Capacidade`). Flags or requires Admin/justification note if yield exceeds physical upper bounds (e.g., >35 m²/m³ or declared output > input) while permitting realistic cutting losses. |
| **Anti-Griefing Claim Lock (Seller-Authorized Delivery PIN / Proof Token)** | In naive claim-lock apps, any passerby who reads a code on a showroom display or guesses a valid ID can maliciously "claim" and lock inventory before the real buyer receives it. | MEDIUM | Separate **public read-only lookup** (open) from **claim/lock** (gated): when the final B2B seller (`Loja`/`Distribuidora`/`Beneficiamento`) logs `Entrega ao Consumidor Final`, the system generates a one-time short Claim PIN/link (printed on receipt/invoice or sent via WhatsApp/SMS), or verifies buyer-supplied delivery code so only the actual recipient locks the certificate. |
| **Skipped-Stage Transparency UX in Public Timeline** | When `Importadora` or `Distribuidora` is skipped in domestic sales, naive steppers show gray/incomplete stages that confuse consumers into thinking the chain is broken. | LOW | Public timeline explicitly renders actual verified hops with timestamps and company names, plus a clear badge (*"Venda direta nacional — etapas intermediárias não aplicáveis"*), turning direct quarry-to-store routing into a positive authenticity signal. |
| **OCR Candidate Repair Hints via Damm Check Digit** | When rough-edge ink yields an OCR read that fails the Damm check, users do not know *which* digit misread (`3` vs `8`, `1` vs `7`, `5` vs `6`). Suggesting single-digit Damm-valid candidates next to the cropped photo cuts re-typing friction. | MEDIUM | Client-side helper checks single-digit substitutions/transpositions on low-confidence OCR characters, displays only Damm-valid candidates alongside the zoomed edge crop for human visual verification—never auto-submits without user confirmation. |
| **Quarry Block & Lot Reference Photos in Public Lineage** | Proving digital provenance is stronger when paired with physical visual proof (as used in luxury stone/gemstone traceability); seeing the original quarry block or cut pallet builds instant buyer and architect confidence. | LOW | Optional Supabase Storage photo upload at `Mineradora` extraction and `Beneficiamento` split (compressed WebP), surfaced on the public verification card. |
| **Retroactive Company Suspension & Tainted-Lot Propagation Warnings** | Standard registries just hide suspended members; FSC/RSPO best practice requires surfacing suspension status to downstream buyers within hours so tainted or revoked lots cannot be resold as clean. | MEDIUM | If Central Admin suspends/revokes a company for fraud, new mints/splits/outbound transfers are immediately blocked via RLS, and an Admin decision toggle flags either *all active un-delivered lots* or *specific audited lots* with a public warning banner on lookup without erasing historical records. |
| **Receiving-Dock Camera OCR / Handoff Verification** | Handoff errors happen at dusty unloading docks too; letting `Beneficiamento` and `Loja` operators scan incoming stone edges to match pending handoffs eliminates wrong-lot confirmations. | LOW | Reuses the public OCR + Damm input component inside the authenticated `Confirmar Recebimento` modal to verify the physical ink-stamped ID matches the digital `pending_transfer` lot. |
| **Public Registry of Certified Companies (`Empresas Credenciadas`)** | Architects, engineers, and homeowners verifying a supplier before purchasing want to confirm whether a quarry or store is actively approved (similar to FSC Certificate Search or NSI Registry). | LOW | Public read-only searchable list (name, municipality, role, status `Ativa`/`Suspensa`, certification date) pulling only non-sensitive public company profile columns. |
| **Lookup Velocity & Geographic Anomaly Telemetry (Backend)** | Even before a consumer locks a lot, if one child certificate ID is looked up 30 times across multiple cities within days, it signals probable stamp cloning on counterfeit pallets. | MEDIUM | Log anonymized lookup telemetry (`certificate_id`, timestamp, hashed IP/region bucket, user-agent class) on public verification calls; surface anomaly alerts in Central Admin dashboard and optional soft warning on public lookup. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that frequently appear in RFPs or stakeholder wishlists for traceability apps, but introduce severe complexity, security holes, or adoption failure in the *Pedra de São Thomé* context.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **Permissionless Blockchain / Smart Contracts / NFTs** | Buzzword appeal ("immutable decentralized ledger") for anti-counterfeiting. | Adds wallet UX friction, gas/RPC latency, key-recovery disasters for small quarries, and fails the "garbage in, garbage out" rule (cryptography cannot stop a corrupt quarry from logging fake rocks—central vetting does). High-profile projects like TradeLens failed from coordination/complexity overhead. | Use Supabase PostgreSQL append-only `chain_events` + strict RLS + Central Admin vetting + atomic RPCs. Revisit cryptographic timestamp anchoring only if third-party audit regulation demands it. |
| **QR-Code-Only or Standard 1D Barcode Physical Marking** | Standard pattern in retail/apparel traceability apps. | *Pedra de São Thomé* slabs/tiles can have ~1 cm rough quartzite edges where QR codes lack area/contrast and fail with ink stamping; native Web `BarcodeDetector` also lacks Safari (iOS) and Firefox support. | Numeric-only Damm-checked ID ink-stamped on the 1 cm edge, read via photo OCR + instant manual confirmation fallback. (Compact DataMatrix can be evaluated separately only if flat-surface or tag labeling is adopted later.) |
| **Self-Service Unvetted Company Registration** | Reduces admin workload and feels like standard SaaS onboarding. | Directly defeats the core anti-counterfeiting guarantee: dishonest manufacturers outside the São Thomé/Luminárias zone could sign up as a `Mineradora` and mint legitimate-looking certificates for fake stone. | Closed onboarding: companies submit an application/request, and only **Central Admin** activates accounts and assigns roles after verifying CNPJ and provenance eligibility. |
| **Login Wall / Mandatory Account Creation for Consumer Lookup** | Marketing teams want consumer emails/leads before showing verification results. | Causes >90% drop-off at point of sale or job site; consumers and tilers simply skip verification, neutralizing crowd-sourced anti-cloning deterrence. | Public, zero-login verification lookup; use optional lightweight PIN/contact confirmation *only* for the final `Reivindicar / Travar` delivery action. |
| **Unilateral Custody Transfers (Single-Party Push)** | "Fewer clicks" for quarry/factory dispatchers. | Allows a bad actor to attribute custody to a reputable `Loja` without physical delivery or verification, creating phantom inventory and broken legal accountability. | Mandatory two-party handshake (sender initiates → receiver confirms physical receipt or rejects with reason). |
| **Unlimited Lot Splitting Without Mass-Balance Accounting** | "Let the cutter print as many child IDs as needed without measuring waste." | Turns one authentic quarry block into an unlimited laundering shield for uncertified stone ("over-allocation fraud"). | Enforce capacity tracking (`parent capacity - child allocations - declared waste`) with realistic stone conversion tolerances. |
| **Many-to-Many Parent Merging / Bulk Blending in v1** | "What if a distributor packs leftover stones from 3 quarry blocks onto 1 pallet?" | Requires a complex directed acyclic graph (DAG) with fractional lineage percentages, diluting single-quarry attribution and massively complicating mass-balance UI/SQL. | Keep v1 strictly hierarchical (`1 parent block → N child lots`). Mixed pallets carry each child lot's stamped ID (or use a v1.x multi-lot shipment manifest wrapper without merging certificates). |
| **Silent Admin Editing or Deletion of Historical Events** | "Fix an operator's typo in last month's transfer." | Destroys evidentiary credibility of the audit trail (`chain_events`); if admins can silently mutate history, certificates lose trust under dispute. | Keep historical events immutable. Provide safe pre-acceptance `cancel`/`reject` flows for pending handoffs and explicit append-only `administrative_correction` / `revocation` events with logged reason. |
| **Zero-Confirmation Auto-Submitting OCR** | "Point camera and instantly open result without tapping." | On rough dusty quartzite, double-digit OCR misreads can occasionally pass a 1-digit Damm check (~10% random multi-error collision) or pick up an adjacent date/measurement string, silently validating the wrong stone. | Pre-fill the input box from OCR alongside the captured image and require explicit 1-tap visual confirmation (`Verificar certificado`). |
| **Native iOS/Android Apps & ERP/NF-e/ANM Integrations in v1** | Stakeholders ask for App Store presence and automated Brazilian fiscal/mining (`NF-e`, `ANM`) sync. | Delays validation of core traceability and OCR viability by months; Brazilian fiscal/ANM APIs carry heavy credentialing/compliance overhead while mobile web covers camera capture cleanly. | Web-first mobile-responsive Next.js PWA-ready UI in v1; store optional `NF-e` invoice number as a plain metadata reference string until v2. |

## Feature Dependencies

```
[Central Admin Company Vetting & Roles]
    │
    ├──requires──> [Append-Only Event Ledger & Supabase RLS]
    │
    ├──enables──> [Origin Block Registration + Damm ID Minting (Mineradora)]
    │                  │
    │                  └──requires──> [Mandatory Mineradora → Beneficiamento Two-Party Handoff]
    │                                      │
    │                                      └──enables──> [Parent-Child Lot Splitting + Mass-Balance Accounting]
    │                                                        │
    │                                                        └──enables──> [Flexible Forward-Only Downstream Routing]
    │                                                                           │
    │                                                                           └──enables──> [Two-Party Handoffs (Importadora / Distribuidora / Loja)]
    │                                                                                              │
    │                                                                                              └──enables──> [Seller-Authorized Final Delivery & Claim PIN]
    │                                                                                                                 │
    │                                                                                                                 └──requires──> [Final Consumer Claim / Lock & Duplicate Warning]
    │
    └──enhances──> [Retroactive Suspension Flagging] ──enhances──> [Public Verification Lookup (pt-BR)]

[Numeric Damm Check-Digit Validator]
    ├──enables──> [Manual ID Entry Fallback Lookup] ──enables──> [Public Verification Lookup (pt-BR)]
    ├──enhances──> [Camera Photo OCR Lookup + Candidate Repair Hints] ──enhances──> [Public Verification Lookup (pt-BR)]
    └──enhances──> [Receiving-Dock Camera OCR Handoff Check]

[QR-Code-Only Marking] ──conflicts──> [1 cm Ink-Stamped Rough Stone Edge Constraint]
[Self-Service Signup] ──conflicts──> [Central Admin Vetting Trust Model]
[Consumer Lookup Login Wall] ──conflicts──> [Zero-Friction Public Verification]
[Many-to-Many Lot Merging] ──conflicts──> [Clear 1-Parent Quarry Lineage in v1]
```

### Dependency Notes

- **Vetting + RLS + Append-Only Ledger must come first:** Every downstream feature assumes authenticated users map to a Central Admin-approved `company_id` with an immutable role and that state changes cannot bypass SQL guards.
- **Damm ID Validator is a shared cross-cutting primitive:** Needed simultaneously by `Mineradora` minting, `Beneficiamento` child splitting, B2B receiving confirmations, and client-side validation on the public lookup page.
- **Mandatory `Mineradora → Beneficiamento` Handoff blocks Parent-Child Splitting:** A `Beneficiamento` cannot legitimately split a parent block until the `Mineradora` has initiated the transfer and the `Beneficiamento` has confirmed physical receipt.
- **Mass-Balance Accounting must ship *inside* Parent-Child Splitting:** Launching splitting without mass-balance caps invites immediate over-allocation loopholes; both belong together in the same milestone phase.
- **Manual Lookup is the baseline; Photo OCR enhances it:** Because field OCR accuracy on 1 cm rough quartzite is still unverified (pending physical stone photo spike), building the public lookup + Damm validation around manual entry first guarantees a shippable, reliable core while OCR plugs in as a progressive capture layer above the same input state.
- **Final Consumer Claim/Lock depends on Downstream Routing + Delivery Authorization:** Locking a certificate prematurely during B2B transit or allowing anonymous internet strangers to lock showroom stock would break commerce; claim/lock depends on reaching a consumer-facing delivery state (or holding a seller-issued delivery PIN/token).

## MVP Definition

### Launch With (v1)

Minimum viable product required to prove authentic *Pedra de São Thomé* origin certification, prevent over-allocation/cloning, and verify real-world usability from quarry to end buyer.

- [ ] **Central Admin Vetting & Governance Console (`pt-BR`)** — Approve, suspend, reactivate companies across the 5 chain roles (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`); view audit log.
- [ ] **Append-Only `chain_events` + Strict Supabase RLS & RPC State Machine** — Enforce role permissions, mandatory `Mineradora → Beneficiamento` first hop, forward-only skip-allowed transitions, and non-deletable history.
- [ ] **Origin Block Minting (`Mineradora`) with Numeric Damm-Checked ID** — Register raw block metadata (volume/weight/area, quarry origin, optional photo) and generate stampable numeric ID.
- [ ] **Two-Party Custody Handoff Protocol** — Sender initiates transfer to a vetted downstream company; receiver confirms physical receipt or rejects with reason; sender can cancel while pending.
- [ ] **Parent-Child Lot Splitting with Mass-Balance & Waste Accounting (`Beneficiamento`)** — Split confirmed parent blocks into linked child certificates with new Damm IDs, tracking child output + declared cutting waste against parent capacity (`conversion_factor` ceiling).
- [ ] **Flexible Downstream Skip-Allowed Routing** — Advance child certificates forward across `Importadora`, `Distribuidora`, `Loja` (skipping inapplicable stages cleanly) up to final delivery.
- [ ] **Public Verification Page (`pt-BR`, Zero Login)** — Mobile-first lookup showing authenticity verdict, origin `Mineradora`, quarry block lineage, custody timeline (explicitly labeling skipped stages), and suspension alerts.
- [ ] **Manual Entry + Damm Validation + Camera Photo OCR Lookup (Post-Spike)** — Instant numeric Damm validation + camera photo capture/OCR pre-filling the editable input for explicit user confirmation (scoped directly by the early 1 cm stone photo OCR spike).
- [ ] **Final Consumer Claim / Lock with Anti-Griefing Guard + Duplicate Warning** — Seller-authorized delivery claim PIN/link (or delivery handoff) locking the certificate as `Reivindicado`, triggering clear duplicate/clone alerts on subsequent lookups.

### Add After Validation (v1.x)

Features to add once pilot quarries, processors, and consumers confirm real-world OCR performance and daily handoff ergonomics.

- [ ] **Damm-Assisted OCR Candidate Suggestions** — Highlight visually ambiguous digits (`3↔8`, `5↔6`, `1↔7`) and present Damm-valid candidates next to the zoomed stone-edge crop when OCR fails check-digit validation.
- [ ] **Multi-Operator Accounts per Company** — Allow approved companies to invite/deactivate multiple yard/office operators under their vetted `company_id` without Central Admin bottlenecking every staff change.
- [ ] **Public Registry of Certified Companies (`Empresas Credenciadas`)** — Searchable directory of active vs. suspended chain participants for architects and builders.
- [ ] **Lookup Velocity & Geographic Anomaly Alerts** — Detect repeated scans of the same child ID across distant regions and alert Central Admin / display soft suspicion warnings.
- [ ] **Receiving-Dock OCR Match & Printable PDF Origin Certificate (`Certificado de Origem`)** — Scan incoming stone stamps during B2B handoff confirmation and export PDF origin dossiers for architectural specifications / B2B invoices.
- [ ] **Transfer Timeout Alerts & Multi-Lot Shipment Manifests** — Automated reminders for stale `pending_transfer` handoffs (>72h/7d) and logical grouping of multiple child IDs onto one truck/pallet without merging certificates.

### Future Consideration (v2+)

Features explicitly deferred until core local adoption and anti-counterfeiting ROI are established.

- [ ] **Multi-Language UI (`en` / `es`)** — International buyer and `Importadora` export portal localization (`PROJECT.md` scopes v1 to `pt-BR`).
- [ ] **ERP / Nota Fiscal Eletrônica (`NF-e`) & ANM Integration** — Cross-checking lot tonnage/area against fiscal invoices and Brazilian National Mining Agency (`ANM`) extraction declarations.
- [ ] **Computer Vision Stone-Texture / Vein Fingerprinting** — Matching slab surface patterns back to 3D block profiles (as explored in academic *Digital Ornamental Stone Mine* pilots) if physical ink stamping proves too fragile.
- [ ] **Compact Industrial DataMatrix / Laser Etching Support** — Supporting 10 mm ECC 200 DataMatrix marks alongside numeric stamps if processors adopt automated inkjet/laser marking lines (using JS/WASM decoders due to `BarcodeDetector` cross-browser gaps).

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Central Admin vetting & role governance | HIGH | MEDIUM | P1 |
| Append-only `chain_events` + RLS + SQL state machine | HIGH | MEDIUM | P1 |
| Origin block minting + numeric Damm ID | HIGH | LOW | P1 |
| Two-party custody handoff (initiate/confirm/reject) | HIGH | MEDIUM | P1 |
| Parent-child splitting + mass-balance accounting | HIGH | MEDIUM | P1 |
| Flexible forward-only skip-stage routing | HIGH | LOW | P1 |
| Public verification lookup (`pt-BR`, zero login) | HIGH | LOW | P1 |
| Manual fallback lookup + instant Damm validation | HIGH | LOW | P1 |
| Camera photo OCR lookup (with confirmation) | HIGH | HIGH | P1 |
| Consumer claim/lock (anti-griefing PIN) + duplicate alert | HIGH | MEDIUM | P1 |
| Skipped-stage timeline UX clarity | MEDIUM | LOW | P1 |
| Quarry/lot reference photos in public lineage | MEDIUM | LOW | P2 |
| Damm-assisted OCR candidate repair suggestions | MEDIUM | MEDIUM | P2 |
| Multi-operator accounts per vetted company | MEDIUM | MEDIUM | P2 |
| Public vetted companies directory | MEDIUM | LOW | P2 |
| Lookup velocity / clone anomaly telemetry | MEDIUM | MEDIUM | P2 |
| Printable PDF origin certificate / shipment manifest | MEDIUM | MEDIUM | P2 |
| English/Spanish i18n for `Importadora` exports | LOW | MEDIUM | P3 |
| ERP / `NF-e` / `ANM` external API integrations | MEDIUM | HIGH | P3 |
| Computer vision stone-vein fingerprinting | LOW | HIGH | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

## Competitor Feature Analysis

| Feature | Luxury / Mineral CoC (`iTraceiT`, `Everledger`) | Sustainability / Mass-Balance CoC (`FSC Trace`, `TrusTrace`, `Sourcemap`) | Brazilian IG Seals (`Café do Cerrado`, `Origem Controlada`, `Pedra São Tomé INPI DO / AMIST`) | Our Approach (`Rastreamento Pedras de São Thomé`) |
|---------|---------------------------------------------------|---------------------------------------------------------------------------|---------------------------------------------------------------------------------------------|----------------------------------------------------|
| **Participant Vetting** | KYC/KYB onboarding + permissioned network approval | Accredited third-party Certification Bodies (CBs) + blocked-org blacklists | Association/council governance (`Federação` / `AMIST`) verifying geographic zone & technical spec | Central Admin vets CNPJ, IG zone eligibility, and strict single role per company; instant suspension enforcement via RLS |
| **Physical Marking** | QR codes, RFID/NFC, laser inscriptions, gemological lab IDs | Document/batch Transaction Certificates (TCs), packaging labels, GS1 codes | Physical numbered control seal + QR code on bag/package (`Café do Cerrado`); currently no digital stone-edge app for *Pedra São Thomé* | Numeric-only Damm-checked ID ink-stamped on ~1 cm rough stone edge + camera OCR with manual fallback |
| **Lot Splitting & Mass Balance** | Split & merge engines (e.g., rough parcel → cut diamonds in `iTraceiT`) | Strict In/Out mass-balance ledger with conversion factors, yield tolerances, and time-bound audits | Batch/warehouse volume balance controlled by accredited cooperatives | 1-parent → N-children tree split at `Beneficiamento` with stone-specific cutting yield & waste capacity cap |
| **Custody Transfers** | Two-party active acknowledgment (`iTraceiT`) on permissioned blockchain | Transaction Certificates + buyer/seller OCP / PalmTrace volume confirmation | Cooperative deposit + seal issuance records | Mandatory `Mineradora → Beneficiamento`, then skip-allowed forward two-party handoffs (`Initiate → Confirm / Reject`) |
| **Consumer Verification** | Mobile web scan (no app) showing digital twin & provenance (`Everledger`) | Public certificate validity search + DPP consumer landing pages (`Sourcemap`) | Zero-login QR scan showing producer, geolocation, and quality score (`Origem Controlada`) | Zero-login `pt-BR` web page with photo OCR + manual Damm validation, quarry lineage, and skipped-stage clarity |
| **Anti-Cloning Claim / Lock** | Cryptographic NFC rolling tokens & first-scan ownership claim (`Everledger`, `Vera`) | Audit-based over-allocation flags; rare end-consumer serial lock | Physical tamper-evident seal + QR lookup (no per-stone consumer lock) | Seller-authorized delivery Claim PIN locking the certificate (`Reivindicado`) + public duplicate-scan warning banner |

## Sources

- **Pedra São Tomé Geographical Indication & Fraud Context:** INPI *Denominação de Origem* (DO) for *Pedra São Tomé* (São Tomé das Letras & Luminárias-MG, AMIST association) — `gov.br` / `agenciasebrae.com.br` / `pedrasaotomebrasil.com.br`
- **Brazilian IG Digital Traceability Precedents:** *Café do Cerrado Mineiro* & CNA/SEBRAE/ABDI *Origem Controlada* (`cafedocerrado.org`, `cnabrasil.org.br`, `agenciasebrae.com.br`, `agtrace.ag`)
- **Ornamental Stone Block-to-Slab Yield & Traceability:** Stone ERP block-to-slab cutting yield/kerf/scrap ratios and genealogy (`noriastrata.com`, `cocotier.co.in`, `vasy.ai`), and *Digital Ornamental Stone Mine* (`oandrade.info`)
- **Chain-of-Custody Governance, Suspension & Mass-Balance Audits:** FSC Certificate Database & Blocked Organizations Policy (`fsc.org`), RSPO suspension/termination (`rspo.org`), ISCC mass-balance conversion factors & over-allocation tolerances (`iscc-system.org`, `unece.org`, `circularise.com`, `sourcemap.com`)
- **Two-Party Handoffs & Split/Merge Platforms:** GS1 EPCIS visibility events (`gs1.org` / `ceur-ws.org`), `iTraceiT` split/merge & two-party acknowledgment (`itraceit.io`), `Everledger` (`everledger.io`), `TrusTrace` (`trustrace.com`), `Sourcemap` DPP (`sourcemap.com`)
- **Anti-Counterfeiting Claim Locks, Duplicate Detection & Adoption Pitfalls:** Duplicate scan state engines & consumer claim locks (`vera.inc`, `authenticvision.com`, `trustqr.org`, `europa.eu`), TradeLens / blockchain adoption & login-wall failure analyses (`frontiersin.org`, `mdpi.com`, `uts.edu.au`)
- **Physical Edge Marking & OCR Constraints (from `.planning/notes/pedras-sao-thome-traceability.md` & `.planning/research/questions.md`):** MDN `BarcodeDetector` browser support (`developer.mozilla.org`), Crockford Base32 (`crockford.com/base32.html`), Damm quasigroup check digit (`Damm 2007, doi:10.1016/j.disc.2006.05.033`), Tesseract.js vs. Google Cloud Vision (`tesseract-ocr.github.io/tessdoc/ImproveQuality`, `cloud.google.com/vision/docs/ocr`)

---
*Feature research for: Rastreamento Pedras de São Thomé (Ornamental Stone Origin Certification & Traceability)*
*Researched: 2026-11-25*
