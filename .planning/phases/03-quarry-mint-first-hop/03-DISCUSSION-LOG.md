# Phase 3: Quarry Origin Minting & Mandatory First-Hop Custody Handoff - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 3-Quarry Origin Minting & Mandatory First-Hop Custody Handoff
**Areas discussed:** Certificate ID Contract & Storage Schema Boundary, Quarry Minting Ergonomics & Stamp Printing UX

---

## Certificate ID Contract & Storage Schema Boundary

### Q1: How strictly should Migration 0005 constrain certificates.certificate_code length while physical 1 cm quarry photo testing is pending?

| Option | Description | Selected |
|--------|-------------|----------|
| Allow 10 or 12 digits in SQL CHECK, default generator to 10 (`XXX-XXX-XXXX`) (Recommended) | Preserves zero-migration flexibility between 10 and 12 digits until quarry testing finishes | ✓ |
| Hard-lock SQL CHECK strictly to 10 digits now | Requires `ALTER TABLE` migration if 12 digits are preferred later | |
| Default generator to 12 digits now | Reserves prefix digits at the expense of wider 1 cm stamps | |

**User's choice:** Accept all (Recommended)
**Notes:** Aligns SQL contract with `01-STAMP-SPEC.md` provisional 10-digit lock without blocking field adjustment.

### Q2: Should Phase 3 Confirmar Recebimento stay confirmation/text-only or introduce Supabase Storage uploads now?

| Option | Description | Selected |
|--------|-------------|----------|
| Confirmation/text-only now + reserve nullable `evidence_photo_path` column (Recommended) | Keeps Phase 3 aligned with `EVID-01` deferred to v2 without needing a future schema migration | ✓ |
| Add Supabase Storage bucket + signed upload flow in Phase 3 | Expands v1 scope with Storage bucket/policies now | |

**User's choice:** Accept all (Recommended)
**Notes:** Lean v1 execution while preserving future v2 compatibility.

---

## Quarry Minting Ergonomics & Stamp Printing UX

### Q1: On /painel/emitir, which stone block metadata should be required vs. optional for Mineradora operators?

| Option | Description | Selected |
|--------|-------------|----------|
| Lean quarry form | Require initial weight (kg), stone variety (preset list + custom), and quarry sector/lot reference; dimensions/area optional | ✓ |
| Complete quarry dossier | Require dimensions/area on every minted block | |

**User's choice:** Lean quarry form
**Notes:** Optimizes 15-second pit entry on mobile 3G connections.

### Q2: How should Mineradora operators copy or print minted certificate IDs for 1 cm ink-stamping?

| Option | Description | Selected |
|--------|-------------|----------|
| Copyable formatted ID (`XXX-XXX-XXXX`) + browser-printable "Ficha de Carimbo 1 cm" slip | High-contrast monospace clipboard copy + `@media print` browser slip | |
| Copy-to-clipboard button + full-screen mobile stamp card only | Simpler yard-phone card without printed slip | |
| You decide | Delegated to agent discretion | ✓ |

**User's choice:** You decide
**Notes:** Decided to provide both 1-tap clipboard copy of formatted `XXX-XXX-XXXX` and a clean browser-printable "Ficha de Carimbo 1 cm" slip (`window.print()` + `@media print`).

---

## the agent's Discretion

- Minted ID copy/print ergonomics (`MINT-02`): 1-tap formatted clipboard copy plus browser-printable "Ficha de Carimbo 1 cm" slip using CSS `@media print`.

## Deferred Ideas

- Supabase Storage evidence upload (`EVID-01`, v2); Receiving-dock camera OCR verification (`CHAIN-05`, Phase 5); Parent-child splitting & downstream routing (Phase 4).

## Decided autonomously

[auto] [Idempotency Deduplication] — Q: "How should quarry/sawmill RPCs enforce idempotency_key against rural 3G retries?" → Selected: "Dedicated public.idempotency_keys(company_id, operation, idempotency_key PK, response_payload jsonb) checked atomically inside every mutating SECURITY DEFINER RPC" (reversible technical — decided autonomously: internal RPC guard table with no external API exposure)
[auto] [Non-Sequential ID Generator] — Q: "How should PostgreSQL mint non-sequential Damm-checked numeric certificate IDs?" → Selected: "Lock-free SEQUENCE plus bijective Feistel permutation (generate_certificate_code) plus trailing Damm check digit validated via is_valid_damm()" (reversible technical — decided autonomously: isolated PL/pgSQL helper function, deterministic and unit-tested)
[auto] [Counterparty Lookup] — Q: "How should an approved Mineradora list approved Beneficiamento companies without relaxing companies RLS?" → Selected: "Read-only SECURITY DEFINER RPC list_approved_counterparties(p_roles) returning only public B2B identifiers for status = 'approved' companies" (reversible technical — decided autonomously: narrow read RPC keeping companies table RLS untouched)
[auto] [Input Validation] — Q: "How should block minting and transfer payloads be validated on client and server?" → Selected: "Zod v4 schemas (src/lib/validation/mint.ts, src/lib/validation/transfer.ts) enforcing positive weight_kg, UUID idempotency_key, and mandatory non-empty rejection reason" (reversible technical — decided autonomously: local validation modules with Vitest suites)
