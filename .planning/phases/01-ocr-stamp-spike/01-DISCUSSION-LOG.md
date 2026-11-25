# Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-11-25
**Phase:** 1-Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike
**Areas discussed:** Spike Dataset, OCR Adapters & Autonomous Gate, Shared Workspace Scaffold & Provisional Certificate ID Spec

---

## Spike Dataset, OCR Adapters & Autonomous Gate

### Q1: How should Phase 1 handle the >= 30 real stone-edge photos and the Phase 1 -> Phase 2 gate?

| Option | Description | Selected |
|--------|-------------|----------|
| Complete spike harness + synthetic fixtures + field checklist (Recommended) | Build the mobile-ready OCR spike harness + automated synthetic fixture suite now, lock provisional spec behind pluggable `OcrProvider`, and track physical `>= 30`-photo quarry run as field checklist | ✓ |
| Pause autonomous mode after harness | Stop autonomous progression until real quarry photos are uploaded and locked | |
| Run live benchmark immediately | Expect `>= 30` physical photos and API keys on disk during this session | |

**User's choice:** Accept all (Recommended)
**Notes:** Allows autonomous build of Phases 1–6 while preserving full empirical benchmarking capability via `/spike/ocr` and CLI runner.

### Q2: Which OCR provider adapters should be wired into the Phase 1 benchmark harness?

| Option | Description | Selected |
|--------|-------------|----------|
| All 3 providers behind `OcrProvider` (Recommended) | Google Cloud Vision `TEXT_DETECTION` (REST), Gemini 3.5 Flash-Lite (`@google/genai`), and local `tesseract.js` Web Worker, auto-enabling cloud providers via env keys | ✓ |
| Google Cloud Vision + `tesseract.js` only | Skip Gemini SDK | |
| Gemini + `tesseract.js` only | Skip GCP Vision | |

**User's choice:** Accept all (Recommended)
**Notes:** Isolates vendor differences behind one swappable interface.

---

## Shared Workspace Scaffold & Provisional Certificate ID Spec

### Q1: Should Phase 1 initialize the production Next.js 16 workspace or live in an isolated throwaway folder?

| Option | Description | Selected |
|--------|-------------|----------|
| Production Next.js 16 + `/spike/ocr` route (Recommended) | Initialize Next.js 16 + React 19 + TS + Tailwind v4 + Vitest workspace now and mount `/spike/ocr` behind `ENABLE_OCR_SPIKE` / non-prod guard | ✓ |
| Isolated throwaway folder (`spikes/ocr/`) | Keep spike separate and scaffold Next.js 16 later in Phase 2 | |

**User's choice:** Accept all (Recommended)
**Notes:** Shared Damm, `<canvas>` cropper, and `OcrProvider` primitives carry directly into Phases 2, 3, and 5.

### Q2: What provisional fixed numeric certificate ID length should be used pending physical 1 cm stamp confirmation?

| Option | Description | Selected |
|--------|-------------|----------|
| 10 digits (`XXX-XXX-XXXX`) (Recommended) | 9 non-sequential payload digits + 1 trailing Damm check digit, parameterized via `CERT_CODE_LENGTH` until Phase 3 migration locks it | ✓ |
| 12 digits (`XXXX-XXXX-XXXX`) | 11 payload + 1 Damm check digit reserving prefix digits for year/quarry | |

**User's choice:** Accept all (Recommended)
**Notes:** Better legibility on 1 cm rough quartzite ink stamps and lower manual typing error rate.

---

## the agent's Discretion

None — all asked decisions were accepted by the user.

## Deferred Ideas

- Physical capture of `>= 30` real quarry *Pedra de São Thomé* stone-edge photos tracked in `01-BENCHMARK-REPORT.md` field checklist.

## Decided autonomously

[auto] [Harness Structure] — Q: "How should stone-photo benchmark datasets be indexed?" → Selected: "JSON manifest (spikes/ocr/dataset/manifest.json) tagging surface, condition, lighting, device, and ground-truth ID" (reversible technical — decided autonomously: local test-fixture metadata only; trivial to change format before field capture)
[auto] [Cropper Mechanics] — Q: "What image dimensions and cleanup policy should the canvas 1:6 ROI strip cropper use?" → Selected: "Max 1200x200px JPEG (0.85 quality, < 300 KB budget) with explicit ImageBitmap.close() and 1x1 canvas teardown" (reversible technical — decided autonomously: isolated inside a single browser crop utility module)
[auto] [Benchmark Metrics] — Q: "What accuracy/cost metrics should the benchmark script compute?" → Selected: "Exact-match rate, Damm-valid rate, 1-digit edit-distance rate, p50/p95 latency, and estimated BRL/1,000 scans written to 01-BENCHMARK-REPORT.md" (reversible technical — decided autonomously: purely local benchmark reporting script with no external callers)
[auto] [Test Tooling] — Q: "How should Damm check-digit math, digit extraction, and crop geometry be unit-tested?" → Selected: "Vitest unit suites under src/lib/damm/ and src/lib/ocr/" (reversible technical — decided autonomously: local dev test runner choice)
