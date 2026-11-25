# Open Research Questions — Pedras de São Thomé Traceability

**Date:** 2026-11-25

## 1. Photo OCR Accuracy & Architecture for 1 cm Ink-Stamped Quartzite Edges
- Compare browser-side adaptive preprocessing + Tesseract.js vs. cloud Vision/OCR APIs (invoked via Next.js Route Handler or Supabase Edge Function) on real photos of 1 cm ink-stamped *Pedra de São Thomé* edges under quarry dust, rough stone texture, and outdoor glare.
- Evaluate latency, cost per lookup, offline/field reliability, and Damm check-digit correction/suggestion UX.

### Unresolved Research Context
DATA_n6t4b8z2_START
- **Unresolved** (`tier-floor: unearned confidence`): Comparison stating Tesseract.js uses global Otsu binarization (degrading on noisy/uneven textures without adaptive preprocessing ~300 DPI) while Google Cloud Vision `TEXT_DETECTION` targets sparse scene text on physical objects (cited: `tesseract-ocr.github.io/tessdoc/ImproveQuality`, `cloud.google.com/vision/docs/ocr`).
- **Unresolved** (`unverifiable`): Real-world OCR read rates on a 1 cm ink-stamped rough quartzite edge under field dust and glare are absent from vendor documentation and require testing with actual stone photos.
DATA_n6t4b8z2_END

## 2. Anti-Cloning & Mass-Balance Safeguards at Beneficiamento
- How should parent-to-child splitting prevent a dishonest processor from issuing unlimited child certificates from a single genuine `Mineradora` block (e.g., area/weight/piece-count mass-balance caps, photo or invoice evidence)?
- Should stage handoffs require two-party transfer confirmation (sender initiates transfer → downstream receiver confirms physical receipt)?

## 3. Consumidor Final Lookup & Claim Model
- Should verification be purely public read-only lookup (showing authenticity, quarry origin, parent/child lineage, and stage progress), or should the `Consumidor final` also be able to claim/lock a certificate upon delivery so duplicate or cloned certificate numbers are flagged?

## 4. Ink-Stamped Numeric ID Specification
- What is the optimal digit count, structure (e.g., quarry/year/sequence + Damm check digit), font geometry, ink contrast, and physical stamp tooling for reliable legibility on a 1 cm rough stone edge?
