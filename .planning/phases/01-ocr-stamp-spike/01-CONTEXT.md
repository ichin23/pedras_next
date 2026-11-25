# Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 1 delivers the Next.js 16 + TypeScript + Tailwind v4 + Vitest workspace foundation, reusable `cdigit` Damm check-digit validator and `<canvas>` 1:6 ROI strip cropper (`< 300 KB`), pluggable `OcrProvider` adapters (Google Cloud Vision `TEXT_DETECTION`, Gemini Flash-Lite via `@google/genai`, local `tesseract.js`), interactive mobile-first `/spike/ocr` capture and comparison UI, synthetic stone-edge benchmark fixture generator + CLI runner, benchmark report template (`01-BENCHMARK-REPORT.md`), and provisional physical 1 cm stamp specification (`01-STAMP-SPEC.md`).

</domain>

<decisions>
## Implementation Decisions

### Spike Dataset, OCR Adapters & Autonomous Gate
- Build the complete mobile-ready OCR spike harness and automated synthetic fixture suite now, lock a provisional spec behind a pluggable `OcrProvider` adapter, and record the physical `>= 30`-photo quarry test as an explicit field-benchmark checklist so autonomous execution can proceed into Phases 2–6 without deadlocking — **Reversibility:** costly — keeps OCR engine and digit length swappable until physical quarry photos are benchmarked via `/spike/ocr`
- Wire all 3 OCR providers behind a shared `OcrProvider` interface (Google Cloud Vision `TEXT_DETECTION` REST, Gemini Flash-Lite via `@google/genai`, local `tesseract.js` Web Worker), auto-enabling cloud providers when env keys exist and running `tesseract.js` locally with zero keys — **Reversibility:** costly — introduces external SDK dependencies while isolating vendor contracts behind one adapter interface

### Shared Workspace Scaffold & Provisional Certificate ID Spec
- Initialize the production Next.js 16 + React 19 + TypeScript + Tailwind v4 + Vitest workspace in Phase 1 and mount the spike harness at `/spike/ocr` (gated by `ENABLE_OCR_SPIKE=true` or non-production `NODE_ENV`) — **Reversibility:** costly — establishes the production repository layout shared by Phases 2–6
- Lock provisional certificate ID length at 10 digits (9 non-sequential payload digits + 1 trailing Damm check digit, formatted `XXX-XXX-XXXX`, parameterized via `CERT_CODE_LENGTH` until Phase 3 production migration locks it) — **Reversibility:** one-way — becomes a physical ink-stamp and database CHECK constraint contract once Phase 3 mints certificates

### Decided autonomously
- [Harness Structure] Q: "How should stone-photo benchmark datasets be indexed?" → Selected: "JSON manifest (spikes/ocr/dataset/manifest.json) tagging surface (rough/sawn), condition (dry/wet/dusty), lighting (shade/glare), device (ios/android/whatsapp), and ground-truth ID" — local test-fixture metadata only; trivial to change format before field capture
- [Cropper Mechanics] Q: "What image dimensions and cleanup policy should the canvas 1:6 ROI strip cropper use?" → Selected: "Max 1200x200px JPEG (0.85 quality, < 300 KB budget) with explicit ImageBitmap.close() and 1x1 canvas teardown" — isolated inside a single browser crop utility module
- [Benchmark Metrics] Q: "What accuracy/cost metrics should the benchmark script compute?" → Selected: "Exact-match rate, Damm-valid rate, 1-digit edit-distance rate, p50/p95 latency, and estimated BRL/1,000 scans written to 01-BENCHMARK-REPORT.md" — purely local benchmark reporting script with no external callers
- [Test Tooling] Q: "How should Damm check-digit math, digit extraction, and crop geometry be unit-tested?" → Selected: "Vitest unit suites under src/lib/damm/ and src/lib/ocr/" — local dev test runner choice; easily changed

### the agent's Discretion
None — all asked decisions were explicitly accepted by the user.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- None yet — greenfield repository (only `.planning/` and `GEMINI.md` exist).

### Established Patterns
- Architectural baseline from `.planning/research/STACK.md`, `ARCHITECTURE.md`, `PITFALLS.md`, and `SUMMARY.md`: Next.js 16 App Router (`src/proxy.ts`), React 19, Tailwind v4, `cdigit` Damm validator, `react-image-crop`, `@google/genai`, `tesseract.js`, and Vitest.

### Integration Points
- `src/lib/damm/damm.ts`, `src/lib/ocr/crop.ts`, and `src/lib/ocr/registry.ts` created in Phase 1 will be consumed directly by Phases 2, 3, and 5 (`Confirmar Recebimento` and `/verificar`).

</code_context>

<specifics>
## Specific Ideas

- Never auto-submit OCR results without explicit 1-tap user confirmation alongside the cropped stone-edge image (`GEMINI.md` invariant).
- Preserve `<input accept="image/*" capture="environment">` fallback for iOS Safari and WhatsApp WebView compatibility.
- Keep client `<canvas>` payload `< 300 KB` with explicit WebKit bitmap/canvas memory teardown (`ImageBitmap.close()` + `1x1` resize).

</specifics>

<deferred>
## Deferred Ideas

- Physical capture of `>= 30` real quarry *Pedra de São Thomé* stone-edge photos is recorded as an explicit field-benchmark checklist in `01-BENCHMARK-REPORT.md` to be run through `/spike/ocr` once physical stamped samples and cloud OCR API keys are available.

</deferred>
