---
title: "Initialize Pedras de São Thomé Next.js + Supabase project and core traceability schema"
date: 2026-11-25
priority: high
---

# Initialize Pedras de São Thomé Next.js + Supabase Project & Core Traceability Schema

## Checklist
- [ ] Run `/gsd-spike` first (recommended) to test camera-photo OCR accuracy on real 1 cm ink-stamped *Pedra de São Thomé* stone edges before committing to an OCR backend.
- [ ] Run `/gsd-new-project` to convert `.planning/notes/pedras-sao-thome-traceability.md` and `.planning/research/questions.md` into `PROJECT.md`, `REQUIREMENTS.md`, and `ROADMAP.md`.
- [ ] Design the Supabase PostgreSQL schema & RLS policies:
  - `companies`: Central Admin approval status + chain role (`mineradora`, `beneficiamento`, `importadora`, `distribuidora`, `loja`).
  - `certificates`: numeric ID with Damm check digit, self-referencing `parent_id` (for `Beneficiamento` splits), origin `mineradora_id`, current stage/custodian, and status.
  - `chain_events`: append-only history enforcing `Mineradora → Beneficiamento` followed by forward-only skip-allowed movement across `Importadora`, `Distribuidora`, `Loja`, and `Consumidor final`.
  - Public lookup endpoint/RPC for end-client verification and progress tracking.
- [ ] Design Next.js photo-capture + OCR + manual-confirmation lookup UX for 1 cm ink-stamped certificate numbers.
