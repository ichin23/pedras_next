# Phase 5: Public Provenance Verification, Camera OCR & Retroactive Warnings - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 5-Public Provenance Verification, Camera OCR & Retroactive Warnings
**Areas discussed:** Production OCR Engine Priority Chain, Retroactive Suspension Warnings Granularity, Public Lookup Route Structure, Receiving-Dock OCR Matching UX

---

## Production OCR Engine Priority Chain

### Q1: How should POST /api/ocr select the active OCR engine while physical quarry field testing (01-BENCHMARK-REPORT.md Section 2) is pending?

| Option | Description | Selected |
|--------|-------------|----------|
| Env-driven priority chain (`OCR_PRIMARY_PROVIDER`: `google-vision` -> `gemini` -> server preprocessed `tesseract` fallback when cloud keys absent) with mandatory 1-tap human confirmation (Recommended) | Swappable primary cloud engine with automatic fallback and zero hard lock until field metrics return, while always enforcing 1-tap human confirmation | ✓ |
| Strict cloud-only (require `GOOGLE_CLOUD_VISION_API_KEY` or `GEMINI_API_KEY`; return 503 when unconfigured) | Blocks OCR testing in environments without cloud billing keys | |

**User's choice:** Env-driven priority chain with mandatory 1-tap human confirmation (Recommended)
**Notes:** Implemented in `src/lib/ocr/production.ts` + `POST /api/ocr`.

---

## Retroactive Suspension Warnings Granularity

### Q2: How should Central Admin toggle retroactive public suspension warnings on active un-delivered lots (GOV-05)?

| Option | Description | Selected |
|--------|-------------|----------|
| Company-level `public_suspension_warning` flag + note toggled via `SECURITY DEFINER` RPC (logging immutable `chain_events`), automatically surfaced on all active un-delivered (`status <> 'claimed'`) lots linked to that suspended company (Recommended) | Operational company-wide propagation without altering or deleting historical `chain_events` | ✓ |
| Per-certificate manual warning table requiring Central Admin to flag each individual lot one by one | High manual burden during enforcement incidents | |

**User's choice:** Company-level `public_suspension_warning` flag + note toggled via `SECURITY DEFINER` RPC (Recommended)
**Notes:** Enforced in Migration `0009` (`admin_set_suspension_warning` + `lookup_certificate_public`).

---

## Public Lookup URLs & Receiving-Dock OCR Matching UX

### Preference 1: /verificar Public Lookup Route Structure

| Option | Description | Selected |
|--------|-------------|----------|
| Unified `/verificar` search page + shareable `/verificar/[code]` route showing high-contrast authenticity status, custodial timeline with skipped-stage badges, and parent-block lineage card | Supports clean shareable URLs and instant SSR preloading | ✓ |
| Single `/verificar` page using `?codigo=` query parameter without a separate `/verificar/[code]` dynamic route | Single route without dynamic path sharing | |

**User's choice:** Unified `/verificar` search page + shareable `/verificar/[code]` route

### Preference 2: Receiving-Dock Camera OCR Matching inside Confirmar Recebimento

| Option | Description | Selected |
|--------|-------------|----------|
| Optional assisted OCR check inside `Confirmar Recebimento` (instant Match / Mismatch badge with 1-tap jump to `Recusar com Justificativa`, while keeping manual visual confirm available if camera/lighting fails) | Helps dock operators spot mismatched stamps in 1 tap without stranding yard deliveries under poor lighting | ✓ |
| Mandatory OCR scan or manual 10-digit code re-entry gate required before enabling `Confirmar Recebimento` | Strict gate even under wet/low-light yard failures | |

**User's choice:** Optional assisted OCR check inside `Confirmar Recebimento`

---

## Decided autonomously

- [Zero `anon` Table Access] `service_role`-only `public.lookup_certificate_public(p_code text)` RPC (`REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;`) called strictly via `POST /api/public/lookup`.
- [BFF Rate Limiting & Damm Pre-Check] `@upstash/ratelimit` + `@upstash/redis` sliding-window IP limiter with safe in-memory fallback when env vars are unset in dev/test, paired with in-memory Damm validation before database queries.
- [Shared Camera OCR Capture Widget] Browser-safe `StoneEdgeOcrCapture` (`<input accept="image/*" capture="environment">`, `react-image-crop` 1:6 crop, `< 300 KB` JPEG, object URL & canvas cleanup, editable code + explicit confirmation tap).
- [Homepage Public Verification Entry] Promoted **"Verificar Certificado"** (`/verificar`) on `/` alongside B2B portal entry cards.
