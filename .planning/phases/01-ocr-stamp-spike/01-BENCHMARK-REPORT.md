# Phase 1 OCR Benchmark Report — *Pedras de São Thomé* (1 cm Stone Edge)

**Generated:** 2026-11-25
**Artifact:** `spikes/ocr/results/latest-benchmark.json` (from `spikes/ocr/dataset/manifest.json`)
**Certificate Code Length (Provisional):** `10` numeric digits (`XXX-XXX-XXXX`, parameterized via `CERT_CODE_LENGTH`)

> **Decision Status Banner — Provisional Architecture Active**
> The pluggable `OcrProvider` registry (`src/lib/ocr/registry.ts`) and provisional **10-digit Damm-checked code (`XXX-XXX-XXXX`)** are active for Phases 2–6 vertical progression. **Final production OCR engine lock (`google-vision` vs. `gemini`) and final digit-count sign-off remain explicitly gated on executing the `>= 30`-photo physical quarry Field Benchmark Checklist in Section 2** once stamped physical *Pedra de São Thomé* samples and cloud OCR API credentials (`GOOGLE_CLOUD_VISION_API_KEY`, `GEMINI_API_KEY`) are supplied.

---

## 1. Automated Synthetic Pipeline Benchmark (`36` Synthetic 1 cm Strips)

> **Synthetic Fixture Disclaimer:** These automated measurements execute the real production cropper geometry (`720×120 px`, `6:1` strip, `< 300 KB`), Rec.601 + Bradley adaptive-threshold preprocessor (`src/lib/ocr/preprocess.ts`), `cdigit` Damm candidate ranking (`src/lib/ocr/types.ts`), and `OcrProvider` benchmark runner (`scripts/ocr-benchmark.ts`) against `36` deterministic synthetic quartzite PNGs (`spikes/ocr/dataset/manifest.json`). They **validate pipeline wiring, payload budgets, and Damm ranking mechanics**, NOT real-world quarry quartz specular crystal glare, capillary ink bleed on split-face stone, or physical smartphone optics.

### 1.1 Per-Provider Summary (`N = 36`, `executedAt: 2026-11-25T17:25:18.255Z`)

| Provedor (`providerId`) | Execution Status | Samples | Exact-Match | Damm-Valid | Damm False-Positive Count | Edit Distance `<= 1` | `p50` Latency | `p95` Latency | Est. BRL / 1,000 Scans |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Google Cloud Vision `TEXT_DETECTION` (`google-vision`) | `not_configured` (`GOOGLE_CLOUD_VISION_API_KEY não configurada.`) | 36 (0 executed) | — | — | 0 | — | — | — | R$ 8,70 |
| Gemini Flash-Lite (`gemini`, `gemini-3.5-flash-lite`) | `not_configured` (`GEMINI_API_KEY não configurada.`) | 36 (0 executed) | — | — | 0 | — | — | — | R$ 1,16 |
| Tesseract.js Local Pré-processado (`tesseract`) | `executed` | 36 (36 executed) | 28/36 (`77.8%`) | 28/36 (`77.8%`) | 0 | 28/36 (`77.8%`) | 395 ms | 440 ms | R$ 0,00 |

*Notes on unconfigured cloud adapters:* Neither `GOOGLE_CLOUD_VISION_API_KEY` nor `GEMINI_API_KEY` was present in the sandbox execution environment. Both adapters honestly report `status: "not_configured"` with zero guessed or fabricated cloud accuracy/latency numbers. BRL/1,000 scan estimates use the baseline `OCR_USD_TO_BRL=5.80` conversion (`$1.50/1k` for Google Cloud Vision `TEXT_DETECTION`, `$0.20/1k` for Gemini Flash-Lite, `$0.00/1k` for local Tesseract).

### 1.2 Stratified Breakdown — `Tesseract.js (Local Pré-processado)`

| Dimension | Stratum | Samples | Exact-Match | Damm-Valid | Damm False Positives | Edit Distance `<= 1` |
|---|---|---:|---:|---:|---:|---:|
| **Surface** | `rough` | 18 | 10/18 (`55.6%`) | 10/18 (`55.6%`) | 0 | 10/18 (`55.6%`) |
| **Surface** | `sawn` | 18 | 18/18 (`100.0%`) | 18/18 (`100.0%`) | 0 | 18/18 (`100.0%`) |
| **Condition** | `dry` | 12 | 11/12 (`91.7%`) | 11/12 (`91.7%`) | 0 | 11/12 (`91.7%`) |
| **Condition** | `wet` | 12 | 8/12 (`66.7%`) | 8/12 (`66.7%`) | 0 | 8/12 (`66.7%`) |
| **Condition** | `dusty` | 12 | 9/12 (`75.0%`) | 9/12 (`75.0%`) | 0 | 9/12 (`75.0%`) |
| **Lighting** | `shade` | 18 | 13/18 (`72.2%`) | 13/18 (`72.2%`) | 0 | 13/18 (`72.2%`) |
| **Lighting** | `glare` | 18 | 15/18 (`83.3%`) | 15/18 (`83.3%`) | 0 | 15/18 (`83.3%`) |
| **Device** | `ios` | 12 | 7/12 (`58.3%`) | 7/12 (`58.3%`) | 0 | 7/12 (`58.3%`) |
| **Device** | `android` | 12 | 9/12 (`75.0%`) | 9/12 (`75.0%`) | 0 | 9/12 (`75.0%`) |
| **Device** | `whatsapp` | 12 | 12/12 (`100.0%`) | 12/12 (`100.0%`) | 0 | 12/12 (`100.0%`) |

### 1.3 Key Observations from Synthetic Measurements

1. **Rough vs. Sawn Divergence Confirmed Empirically:** Preprocessed Tesseract achieved `100.0%` (`18/18`) on smooth `sawn` surfaces, but dropped to `55.6%` (`10/18`) on `rough` surfaces where high-frequency mineral grain and sparkle disrupted single-line LSTM segmentation (`rawText: ""` on `8` rough strips). Notably, all `12/12` `whatsapp` samples passed because mild smoothing attenuated pixel-level quartz noise prior to Bradley thresholding.
2. **Zero Silent False Positives:** Across all `36` strips, Damm false positives remained `0` (`0.0%`). Even when synthetic rough-stone reads failed, they failed loudly (`rawText: ""` / `validDamm: false`) rather than misattributing a wrong certificate ID.
3. **Cloud Scene-Text Validation Still Mandatory:** Because `55.6%` exact-match on synthetic `rough` stone falls well below production usability (`>= 85%`), cloud scene-text OCR (`google-vision` and `gemini`) must be benchmarked against real stamped stone photos before finalizing the Phase 5 `/api/ocr` default provider.

---

## 2. Pending Physical Quarry Field Benchmark Checklist (`>= 30` Real *Pedra de São Thomé* Photos)

Execution of this **Field Benchmark Checklist** requires real ink-stamped *Pedra de São Thomé* samples (minimum `1 cm` edge height stamped per `01-STAMP-SPEC.md`) and active server API keys.

### 2.1 Stratified Field Capture Matrix (`N >= 30` Real Photos)

- [ ] **Surface coverage (`>= 30` total):**
  - [ ] `rough` (split-face / *laje bruta*): **`>= 15` photos**
  - [ ] `sawn` (cut / *serrada* / *filete*): **`>= 15` photos**
- [ ] **Environmental condition coverage (`>= 10` per condition):**
  - [ ] `dry` (clean dry yard stone): **`>= 10` photos**
  - [ ] `wet` (post-rain / wet-saw exit): **`>= 10` photos**
  - [ ] `dusty` (quarry/sawmill silica dust): **`>= 10` photos**
- [ ] **Lighting coverage (`>= 15` per lighting condition):**
  - [ ] `shade` (covered shed / overcast): **`>= 15` photos**
  - [ ] `glare` (direct midday Minas Gerais sunlight / quartz sparkle): **`>= 15` photos**
- [ ] **Target mobile browser matrix (`>= 10` captures per browser class):**
  - [ ] `iOS Safari` (including iPhone macro lens handoff check): **`>= 10` captures**
  - [ ] `Android Chrome` (mid-range device): **`>= 10` captures**
  - [ ] `WhatsApp WebView` (opened via shared link inside WhatsApp): **`>= 10` captures**

### 2.2 Field Execution Steps

1. Set server environment variables in `.env.local` (never prefixed `NEXT_PUBLIC_`):
   - `ENABLE_OCR_SPIKE=true`
   - `GOOGLE_CLOUD_VISION_API_KEY=<valid-key>`
   - `GEMINI_API_KEY=<valid-key>`
2. Stamp physical 10-digit Damm-valid test IDs (`XXX-XXX-XXXX`, generated via `src/lib/damm/damm.ts`) onto real 1 cm stone edges using solvent black pigment ink and OCR-B / DIN 1451 open-aperture typography (`01-STAMP-SPEC.md`).
3. Capture and test all `>= 30` photos interactively on `/spike/ocr` across `iOS Safari`, `Android Chrome`, and `WhatsApp WebView` from `15–20 cm` distance:
   - Verify `<input type="file" accept="image/*" capture="environment">` opens native camera inside WhatsApp WebView without `getUserMedia` blockage.
   - Verify 10 consecutive captures on `iOS Safari` complete with `< 300 KB` RGB JPEG payload and zero blank-canvas / WebKit OOM crashes.
   - Verify every operator confirms the digits via **"Confirmar código manualmente"** alongside the cropped edge strip.
4. Save the cropped field images and build `<field-manifest.json>` matching `spikes/ocr/dataset/manifest.json`, then execute the CLI benchmark across all 3 engines:
   ```bash
   npm run spike:benchmark -- --manifest spikes/ocr/field/manifest.json --out-json spikes/ocr/results/field-benchmark.json
   ```
5. Update Section 1 above (or publish `field-benchmark.json` addendum) with measured Vision, Gemini, and Tesseract metrics prior to Phase 5 `/api/ocr` rollout.

### 2.3 Provider Lock Criteria & Fallback Escalation Rule

- **Production Lock Threshold:** Promote the winning server provider (`google-vision` or `gemini`) to Phase 5 `/api/ocr` default when it achieves:
  1. **`>= 85%` exact-match** OR **`>= 95%` within edit-distance `<= 1`** across the `>= 30`-photo physical matrix;
  2. **`100%` of cropped uploads `< 300 KB`** (`307,200` bytes);
  3. **Zero WebKit canvas OOM errors** across `10` consecutive captures on iOS Safari;
  4. **Zero Damm silent auto-submissions** (`100%` explicit 1-tap human confirmation).
- **Escalation & Fallback Rules:**
  - If Google Cloud Vision `TEXT_DETECTION` scores `< 85%` exact-match on dusty `rough` split-face stone, promote **Gemini Flash-Lite (`gemini-3.5-flash-lite`)** as primary (or compare hybrid Vision primary + Gemini retry on `validDamm === false`).
  - If multi-digit burst errors cause Damm false-positive rates to rise or manual typing friction requires shorter/longer spacing before Phase 3 SQL migration locks the schema, re-evaluate `CERT_CODE_LENGTH=12` (`XXXX-XXXX-XXXX`).
  - Under all field conditions, **manual `inputMode="numeric"` entry with instant Damm feedback + zoomed cropped stone preview** remains the zero-dependency baseline so chain operations never halt on OCR failure.

---

## 3. Provisional Provider & Fallback Architecture Decision

1. **Swappable Adapter Boundary:** All production callers (`POST /api/ocr` in Phase 5, receiving dock OCR in `Confirmar Recebimento`) invoke the `OcrProvider` interface (`src/lib/ocr/types.ts` + `src/lib/ocr/registry.ts`), keeping Google Cloud Vision `TEXT_DETECTION` (REST), Gemini Flash-Lite (`@google/genai`), and preprocessed `tesseract.js` (`tesseract-browser.ts` / `tesseract-node.ts`) hot-swappable via configuration.
2. **Split Preprocessing Policy:** Cloud Vision and Gemini strictly receive the full-color RGB `<= 1200×200 px` JPEG strip (`< 300 KB`) produced by `src/lib/ocr/crop.ts` so color contrast and ink texture are preserved for scene-text / VLM inference; only `tesseract.js` receives the Rec.601 grayscale + percentile contrast-stretched + Bradley adaptive-thresholded image (`src/lib/ocr/preprocess.ts`).
3. **Human-in-the-Loop Invariant (`GEMINI.md`):** Candidate extraction (`extractDigitCandidates` + `buildProviderResult`) ranks Damm-valid candidates first without ever silently mutating invalid digits into guessed valid codes, and the UI strictly forbids auto-submitting OCR results without an explicit user tap on **"Confirmar código manualmente"**.
