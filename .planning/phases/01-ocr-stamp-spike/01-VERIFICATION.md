---
phase: 01-ocr-stamp-spike
verified: 2026-11-25T17:28:00Z
status: passed
score: 3/3 success criteria (autonomous harness + synthetic benchmark + provisional stamp spec)
---

# Phase 1: Empirical 1 cm Stone-Edge OCR & Physical Stamp Spike — Verification

## Verdict

`status: passed` under the Phase 1 autonomous gate recorded in [01-CONTEXT.md](file:///home/pedro/cefet/rastreamento_pedras/.planning/phases/01-ocr-stamp-spike/01-CONTEXT.md).

All automated deliverables, browser/server capture boundaries, Damm math, image preprocessing, pluggable OCR adapters, 36-image synthetic benchmark pipeline, and provisional 1 cm stamp specification are implemented and verified. Physical capture of `>= 30` real quarry *Pedra de São Thomé* stone-edge photos with live `GOOGLE_CLOUD_VISION_API_KEY` / `GEMINI_API_KEY` remains honestly tracked as an explicit **Field Benchmark Checklist** inside [01-BENCHMARK-REPORT.md](file:///home/pedro/cefet/rastreamento_pedras/.planning/phases/01-ocr-stamp-spike/01-BENCHMARK-REPORT.md) Section 2, allowing Phases 2–6 vertical progression without fabricating physical stone measurements.

## Automated Checks (Observed on `main` at `054c01b`)

| Check | Command | Outcome | Notes |
|---|---|---|---|
| Unit & Component Tests | `npm test` (`vitest run`) | Passed (`6` files, `47/47` tests) | `damm.test.ts` (14), `crop.test.ts` (7), `preprocess.test.ts` (8), `ocr-providers.test.ts` (10), `route.test.ts` (5), `OcrSpikeWorkbench.test.tsx` (3) |
| TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | Passed (exit `0`) | Zero errors |
| Lint | `npm run lint` (`eslint .`) | Passed (exit `0`) | Zero errors, zero warnings |
| Production Build | `npm run build` (`next build`) | Passed (exit `0`) | `/`, `/api/spike/ocr`, and `/spike/ocr` compiled dynamically with Turbopack (`next@16.4.6`) |
| Synthetic Dataset | `npm run spike:generate` | Passed (`36` PNGs + `manifest.json`) | `720×120 px` (`< 300 KB`), stratified across `rough`/`sawn`, `dry`/`wet`/`dusty`, `shade`/`glare`, `ios`/`android`/`whatsapp` |
| Synthetic Benchmark | `npm run spike:benchmark` | Passed (`36/36` processed) | `tesseract`: `28/36 (77.8%)` exact-match (`18/18` `sawn`, `10/18` `rough`), `0` Damm false positives, `p50=395ms`, `p95=440ms`; `google-vision` & `gemini`: `not_configured` (missing env keys) |

## Must-Have & Invariant Verification

1. **Mobile Capture & `< 300 KB` Strip Cropper:** `<input type="file" accept="image/*" capture="environment">` fallback preserved in `OcrSpikeWorkbench.tsx`; `cropStoneEdgeStrip` (`src/lib/ocr/crop.ts`) clamps output to `1200×200 px` RGB JPEG `< 307,200` bytes with `bitmap.close()` and `1×1` canvas teardown inside `finally`.
2. **Client Bundle Isolation:** `OcrSpikeWorkbench.tsx` imports `tesseract-browser.ts` (zero `node:fs`/`node:path` imports); `tesseract-node.ts`, `google-vision.ts`, `gemini.ts`, and `registry.ts` stay strictly server/script-side.
3. **Preprocessed Tesseract vs. Color Cloud Input:** `src/lib/ocr/preprocess.ts` applies Rec.601 grayscale + percentile contrast stretch + Bradley adaptive thresholding strictly to Tesseract paths, preserving color RGB JPEG for Vision/Gemini.
4. **No Silent Auto-Submit:** `"Usar leitura"` populates the editable `inputMode="numeric"` field alongside the cropped image; `"Confirmar código manualmente"` remains gated on valid Damm checksum and requires an explicit user tap.
5. **Provisional Physical Stamp Spec Locked:** [01-STAMP-SPEC.md](file:///home/pedro/cefet/rastreamento_pedras/.planning/phases/01-ocr-stamp-spike/01-STAMP-SPEC.md) locks provisional `10`-digit (`XXX-XXX-XXXX`, parameterized via `CERT_CODE_LENGTH`), OCR-B / DIN 1451 open-aperture font, and solvent black pigment ink pending Section 2 quarry photo confirmation before Phase 3 SQL constraint / Phase 5 `/api/ocr` default lock.
