# Phase 1 Physical 1 cm Stamp & Capture Specification (Provisional)

**Status:** Provisional Lock (consumed by Phase 3 origin minting and Phase 5 public/dock OCR UI; final sign-off gated on `01-BENCHMARK-REPORT.md` Section 2 physical quarry benchmark)
**Last Updated:** 2026-11-25

---

## 1. Provisional Certificate ID Format (`10` Digits, Damm-Checked)

| Parameter | Provisional Lock | Rationale & Guardrails |
|---|---|---|
| **Digit Count (`CERT_CODE_LENGTH`)** | **`10` numeric digits** (`9` random/Feistel payload + `1` trailing Damm check digit) | Balances 1 cm edge width (~40–55 mm stamp width) against enumeration resistance (`10^9` payload space, ~90% rejection of random 10-digit guesses, 100% detection of single-digit & adjacent-transposition errors via `cdigit`). Parameterized via `CERT_CODE_LENGTH` / `NEXT_PUBLIC_CERT_CODE_LENGTH` (`src/lib/damm/damm.ts`) until Phase 3 SQL `CHECK` constraint locks `10` vs. `12`. |
| **Display & Stamp Grouping** | **`XXX-XXX-XXXX`** (`formatCertificateCode`) | Visual 3-3-4 chunking prevents human eye-skip errors during manual entry and visually isolates digits for single-line OCR. When `CERT_CODE_LENGTH=12`, formats as `XXXX-XXXX-XXXX`. |
| **Character Set** | **ASCII digits `0–9` only** (plus `-` visual separator) | Eliminates Crockford Base32 OCR confusions (`5/S`, `8/B`, `2/Z`, `0/D`) and avoids QR code failure on rough ~1 cm edges where module contrast collapses. |
| **ID Generation** | **Non-sequential CSPRNG / Feistel permutation + Damm** | Never sequential auto-increment (`202600001X`), preventing offline enumeration of valid unclaimed certificates (`src/lib/damm/damm.ts` uses rejection-sampled Web Crypto CSPRNG). |

---

## 2. Physical Typography & Stamp Geometry (1 cm Stone Edge)

| Attribute | Specification | Rationale |
|---|---|---|
| **Primary Font** | **OCR-B** (open-aperture sans-serif monospace) | Designed explicitly for optical character recognition; keeps wide apertures on `3`, `5`, `6`, `8`, `9` and distinct proportions on `0` vs. `8` and `1` vs. `7`. |
| **Secondary / Stencil Font** | **DIN 1451** (Engschrift / Mittelschrift) | Widely available industrial stamp/stencil typeface with clean open counters when OCR-B rubber/polymer dies are unavailable locally. |
| **Character Height** | **`6.0–7.5 mm`** inside a `>= 10 mm` (`1 cm`) stone edge | Leaves **`>= 1.25 mm` top/bottom clear margin** so edge chips, bevels, and top-face shadows do not clip digit ascenders or baselines. |
| **Letter Tracking & Stroke** | **`+10%–15%` extra letter spacing**; medium-bold stroke (`~0.75–1.0 mm`) | Prevents ink bleed across porous quartzite grains from bridging adjacent characters (e.g., `6` closing into `8`, or `3` closing into `8`). |
| **Hyphen Separators** | **Grouped `XXX-XXX-XXXX`** | Breaks the 10-digit string into three short focal groups for human verification while preserving clean `PSM.SINGLE_LINE` parsing. |

---

## 3. Ink Specification & Wet-Saw Process Safeguard

1. **Ink Formulation:** Waterproof, UV-resistant **solvent black pigment ink** (industrial fast-dry permanent stone/masonry marking ink; avoid water-soluble dye inks or office stamp pads). On dark gray/greenish *Pedra de São Thomé* varieties where black contrast drops, use opaque high-contrast dark charcoal or white pigment ink matched to the stone face.
2. **Pre-Saw Arrival Gate Safeguard (`Beneficiamento`):** Water-cooled diamond saws and acid/pressure washing at the sawmill will degrade or erase ink on raw parent blocks. Therefore, `Beneficiamento` operators **must capture and bind a pre-saw arrival photo** inside `Confirmar Recebimento` (Phase 3 / Phase 5) *before* the block enters the wet cutting bay, preserving photographic proof of the intact parent stamp alongside the digital split lineage.

---

## 4. Mobile Camera Framing & Client Crop Contract

All mobile capture UIs (`/spike/ocr` in Phase 1, `/verificar` and `Confirmar Recebimento` in Phase 5) enforce the following client capture contract (`src/lib/ocr/crop.ts`, `src/components/spike/OcrSpikeWorkbench.tsx`):

| Control | Specification | Pitfall Mitigated |
|---|---|---|
| **Capture Input** | `<input type="file" accept="image/*" capture="environment">` | Works natively on **iOS Safari** (engages native macro lens), **Android Chrome**, and **WhatsApp in-app WebView** where `navigator.mediaDevices.getUserMedia` is frequently blocked. |
| **Framing Guide (`pt-BR`)** | *"Afaste o celular ~15–20 cm da borda de 1 cm e alinhe o carimbo na faixa horizontal 1:6"* | Keeps the stone edge inside smartphones' sharp minimum-focus plane (`>= 8–15 cm`), eliminating `< 8 cm` macro autofocus blur. |
| **ROI Reticle & Cropper** | `react-image-crop` locked to **`6:1` (`ROI_ASPECT_RATIO = 6`)**, centered `80%` width default | Isolates the single stamped stone edge and excludes adjacent stacked slabs in pallet photos. |
| **Output Payload Budget** | **`<= 1200×200 px` RGB JPEG** (`0.85` initial quality, adaptive fallback `[0.85, 0.72, 0.58, 0.45]` × scale `[1, 0.8, 0.6]`), strictly **`< 300 KB` (`307,200` bytes)** | Prevents Next.js Server Action `1 MB` / Vercel `4.5 MB` `413` errors, prevents rural 3G upload stalls, and protects `/api/spike/ocr` and `/api/ocr` from payload DoS. |
| **WebKit Memory Cleanup** | `createImageBitmap(blob, { imageOrientation: 'from-image' })`, `bitmap.close()` and `canvas.width = 1; canvas.height = 1` inside `finally` | Prevents `Total canvas memory use exceeds the maximum limit` blank-frame crashes across repeated scans on iOS Safari. |
| **Preprocessing Isolation** | Full-color RGB JPEG goes to Cloud Vision / Gemini; Rec.601 grayscale + 2%–98% contrast stretch + Bradley adaptive threshold (`src/lib/ocr/preprocess.ts`) runs **only** for Tesseract | Prevents harsh binary binarization from destroying subtle ink cues needed by Vision/Gemini while giving Tesseract local illumination invariance across shadow/glare splits. |
| **Mandatory 1-Tap Confirmation** | Clicking **"Usar leitura"** ONLY populates the editable `inputMode="numeric"` input alongside the cropped RGB strip preview; **never auto-submits or silently mutates invalid Damm digits** | Eliminates Damm's ~10% multi-digit burst miss risk where silent auto-correction or auto-submit could verify the wrong stone lot. |
