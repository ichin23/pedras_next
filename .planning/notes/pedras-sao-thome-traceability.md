---
title: "Pedras de São Thomé — Production Chain Traceability Decisions"
date: 2026-11-25
context: "Initial /gsd-explore ideation session for a Next.js + Supabase traceability and origin-certification app"
---

# Pedras de São Thomé — Production Chain Traceability Decisions

## Problem & Goal
- Combat counterfeiting where manufacturers sell other stones as *Pedra de São Thomé*.
- Provide end-client visibility into stone authenticity and real-time progress across the production chain.

## Stack
- **Frontend & Web App:** Next.js
- **Backend, Database & Auth:** Supabase (PostgreSQL, Auth, Row-Level Security, Storage/Edge Functions as needed)

## Governance & Trust Model
- A **Central Admin / Certifying Authority** vets and approves every participating company (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`) before they can operate in the chain or issue/update certificates.
- Unvetted companies cannot self-register as authorized issuers or tamper with chain records.

## Production Chain & Lineage Rules
- **Origin Generation:** `Mineradora` generates the original parent certificate number and physically marks it on the raw stone block/lot.
- **Mandatory First Stage:** Every stone follows `Mineradora → Beneficiamento`.
- **Parent-to-Child Splitting:** At `Beneficiamento`, a parent block/lot is split into new **child certificates** linked back to the original parent certificate.
- **Flexible Downstream Routing:** After `Beneficiamento`, child lots can advance directly to any downstream stage in `Importadora → Distribuidora → Loja → Consumidor final`, skipping intermediate stages that do not apply.

## Physical Marking & Lookup Constraint
- Certificate numbers are applied via **ink stamp** on the **side edge of the stone**, which can be as thin as **1 cm** (too narrow for a standard QR code).
- End-client and chain lookup requires reading the stamped number from a camera photo/image (OCR) in Next.js, with manual entry/correction fallback.
- A **numeric-only certificate ID with a Damm check digit** is preferred over alphanumeric encodings to guard against OCR misreads and manual transcription errors.

## Research Pass Findings (Disposition Preserved)

### Corrected (authoritative primary source disagreed)
DATA_k7m9p2x4_START
- Native browser `BarcodeDetector` is not viable for cross-browser DataMatrix scanning in Next.js: MDN confirms zero Safari (iOS/macOS) or Firefox support, requiring a JS/WASM decoder fallback `[refute: developer.mozilla.org]`.
- Crockford Base32 is not fully OCR-safe: its spec excludes only `I/L/O/U` (retaining `5/S`, `8/B`, `2/Z`, `0/D`) and adds `*~$=U` for mod-37 check; prefer a numeric-only ID with a Damm quasigroup check digit catching single-digit and adjacent-transposition errors `[refute: crockford.com/base32.html; Damm 2007 doi:10.1016/j.disc.2006.05.033]`.
DATA_k7m9p2x4_END

### Unresolved (not settled facts — preserved with ledger reasons)
DATA_v3r8q5w1_START
- **Unresolved** (`tier-floor: unearned confidence`): Tesseract.js uses global Otsu binarization, which official docs note fails on noisy/uneven textures without external adaptive preprocessing (~300 DPI), whereas Google Cloud Vision `TEXT_DETECTION` targets sparse scene text on physical objects (cited: `tesseract-ocr.github.io/tessdoc/ImproveQuality`, `cloud.google.com/vision/docs/ocr`).
- **Unresolved** (`tier-floor: unearned confidence`): Compact GS1 DataMatrix (ECC 200) supports square and rectangular formats with a 1X quiet zone per side fitting ≤10 mm height, unlike GS1-128 which requires 10X side quiet zones and 31.75 mm general-distribution bar height (cited: `gs1.org`).
- **Unresolved** (`unverifiable`): Real-world OCR or DataMatrix read rates on a 1 cm rough quartzite edge (ink, laser, or label under dust or outdoor glare) are absent from vendor docs and must be tested with actual stone photos.
DATA_v3r8q5w1_END
