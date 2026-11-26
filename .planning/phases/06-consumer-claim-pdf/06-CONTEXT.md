# Phase 6: Consumer Delivery Claim, Anti-Cloning Alerts & Origin Certificate PDF - Context

**Gathered:** 2026-11-26
**Status:** Approved for execution

<domain>
## Phase Boundary

Phase 6 completes the *Rastreamento Pedras de São Thomé* end-to-end provenance lifecycle from seller dispatch to final consumer delivery (`CLAIM-01`, `CLAIM-02`, `CLAIM-03`, `CLAIM-04`):
- Seller delivery preparation (`mark_ready_for_claim` & `cancel_ready_for_claim`) for approved `Beneficiamento`, `Distribuidora`, and `Loja` companies holding processed child lots (`depth >= 1`).
- One-time 6-digit numeric Delivery Claim PIN hashed via `pgcrypto` (`bcrypt`), shareable via receipt or WhatsApp, with re-issue and pre-claim cancellation support.
- Rate-limited, Turnstile-verified public consumer claim endpoint (`POST /api/public/claim`) backed by a `service_role`-only atomic lock RPC (`claim_certificate_public`) and `UNIQUE (certificate_id)` table `public.consumer_claims` with zero buyer PII.
- High-visibility duplicate/cloning warning banner (*"Certificado já reivindicado em [data] — possível clonagem"*) on `/verificar` and inside generated Origin Certificates.
- Printable `pt-BR` PDF Origin Certificate generated server-side via `pdf-lib` (`GET /api/public/certificate-pdf/[code]`) for consumers and B2B actors.

</domain>

<decisions>
## Implementation Decisions

### Delivery Claim PIN Lifecycle (`CLAIM-01`)
- Use a **6-digit numeric PIN** (`[0-9]{6}`) generated inside PostgreSQL with `extensions.gen_random_bytes(4)` rejection sampling and stored strictly as an `extensions.crypt(..., extensions.gen_salt('bf', 10))` hash in `certificates.claim_token_hash`.
- Eligible sellers are approved companies with `role IN ('beneficiamento', 'distribuidora', 'loja')` holding current custody of an eligible child lot (`depth >= 1`) with no pending transfer.
- Before the consumer claims the lot, the seller can **re-issue** a fresh 6-digit PIN (`mark_ready_for_claim` on `ready_for_claim`, invalidating the previous PIN) or **cancel** readiness (`cancel_ready_for_claim`, reverting `status` back to `active` and clearing `claim_token_hash`). Once `claimed`, the certificate is permanently locked.

### Printable PDF Origin Certificate (`CLAIM-04`)
- Generate printable `pt-BR` PDF documents server-side with pure-JS **`pdf-lib`** inside rate-limited `GET /api/public/certificate-pdf/[code]` (`Content-Type: application/pdf`, `Content-Disposition: attachment`, `Cache-Control: no-store`).
- Sanitize all WinAnsi glyphs (`→` → `->`, `≥`/`≤`/`≠` → ASCII) so Portuguese text, accented municipality/company names, and full custodial timelines render cleanly across mobile Safari, Chrome, and WhatsApp WebView.

### Seller Dispatch UX (`CLAIM-01`)
- Provide a dedicated **`/painel/entregas`** console (`ConsumerDeliveryConsole`) separating consumer final deliveries and WhatsApp PIN sharing from B2B transfers.
- Surface active CTAs on `/painel` (replacing the `Loja` Phase 6 placeholder with active dispatch capability) and add quick links from held child lot cards in `/painel/transferir`.

### Consumer Privacy (`CLAIM-02`)
- Require **only the 6-digit Delivery Claim PIN + Cloudflare Turnstile** verification on `/verificar` and `POST /api/public/claim`.
- Store zero buyer personal data (no name, CPF, email, phone, or address) in `public.consumer_claims` — only anonymous lock metadata (`certificate_id`, `seller_company_id`, `seller_stage`, `claimed_at`, `claim_source`).

### Decided autonomously
- [Rate Limiting] `checkPublicClaimRateLimit` (`10 req/min/IP`) and `checkPublicPdfRateLimit` (`30 req/min/IP`) via `@upstash/ratelimit` with bounded in-memory sliding-window fallback.
- [Turnstile Server Contract] `src/lib/security/turnstile.ts` verifies tokens against Cloudflare `siteverify`; fails closed in `NODE_ENV=production` if `TURNSTILE_SECRET_KEY` is missing, while accepting `DEV_TURNSTILE_BYPASS_TOKEN = 'dev-turnstile-ok'` locally/in tests when unconfigured.
- [Idempotency Security] `mark_ready_for_claim` stores only metadata (`certificate_id`, `status`, `reissued`) in `public.idempotency_keys` and never persists plaintext PINs in `idempotency_keys` or `chain_events`.

</decisions>
