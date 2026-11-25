<!-- GSD:START -->
# Project Guide: Rastreamento Pedras de São Thomé

## Project Context
- **Product:** Mobile-responsive `pt-BR` web application (Next.js 16 App Router + Supabase) for origin certification and production-chain traceability of *Pedras de São Thomé*.
- **Core Value:** A final consumer (`Consumidor final`) can verify that a physical stone genuinely originated from a vetted *Pedra de São Thomé* quarry (`Mineradora`) and trace its authentic, tamper-resistant progress through every link in the chain.
- **Chain Flow:** `Mineradora` → `Beneficiamento` (mandatory first hop; parent block splits into child certificates under mass balance) → flexible forward-only skip-allowed routing (`Importadora`, `Distribuidora`, `Loja`) → `Consumidor final` (PIN-gated delivery claim/lock).
- **Physical Constraint:** Certificate IDs are numeric-only with a Damm check digit, ink-stamped on ~1 cm stone edges (no QR code). Public verification anchors on zero-login manual entry plus user-confirmed camera photo OCR.

## GSD Planning & Execution Rules
- **Source of Truth:** Always read `.planning/STATE.md`, `.planning/PROJECT.md`, `.planning/REQUIREMENTS.md`, `.planning/ROADMAP.md`, and `.planning/research/SUMMARY.md` before planning or modifying code.
- **Workflow Cadence:** Follow `/gsd-discuss-phase N` → `/gsd-plan-phase N` → `/gsd-execute-phase N` (or `/gsd-progress` to inspect state). All 6 initial phases use Vertical MVP mode (`**Mode:** mvp`).
- **Atomic Commits:** Commit each completed task/artifact atomically with clear conventional commit messages (`commit_docs: true` in `.planning/config.json`).
- **Empirical Risk Gate:** Complete Phase 1 (empirical OCR & physical 1 cm stamp spike across >=30 real stone photos) before locking certificate digit length (10 vs. 12) or production OCR provider.

## Non-Negotiable Architecture & Security Invariants
- **Database-First Trust:** Company users hold `SELECT`-only PostgreSQL RLS; all chain mutations execute exclusively through `SECURITY DEFINER` RPCs (`SET search_path = ''`, `REVOKE EXECUTE FROM PUBLIC, anon`) checking live `companies.status = 'approved'`.
- **Zero `anon` Table Access:** Public `/verificar` lookups and claims route strictly through rate-limited Next.js BFF Route Handlers (`/api/public/lookup`, `/api/public/claim`, `/api/ocr`) with Cloudflare Turnstile on claims.
- **Immutable Audit Ledger:** `chain_events` is strictly append-only (`REVOKE UPDATE, DELETE, TRUNCATE` + trigger guard).
- **Mass Balance & Concurrency:** `Beneficiamento` splits execute under `SELECT ... FOR UPDATE` conserving `weight_kg` within quartzite density/yield bounds; quarry/sawmill mutations enforce client `idempotency_key` deduplication.
- **Auth Hardening:** Next.js 16 `src/proxy.ts` syncs `@supabase/ssr` cookies via `getClaims()`; mutating Server Actions always re-verify `getUser()`.
- **OCR Safety:** Never auto-submit OCR results without explicit 1-tap user confirmation alongside the cropped stone-edge image; preserve `<input accept="image/*" capture="environment">` fallback for iOS Safari and WhatsApp WebView.
<!-- GSD:END -->
