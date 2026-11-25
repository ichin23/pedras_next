# Phase 3: Quarry Origin Minting & Mandatory First-Hop Custody Handoff - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 3 delivers PostgreSQL `certificates`, `transfers`, `idempotency_keys`, non-sequential Feistel + Damm certificate code minting (`generate_certificate_code`), mandatory `Mineradora → Beneficiamento` first-hop enforcement, two-party transfer RPCs (`initiate_transfer`, `cancel_transfer`, `confirm_transfer`, `reject_transfer` with mandatory reason), `pgTAP` security/state-machine suite, lean quarry minting UI (`/painel/emitir`) with copyable formatted IDs and browser-printable **"Ficha de Carimbo 1 cm"**, and two-party custody handoff UI (`/painel/transferir`) wired into `/painel` (`MINT-01`, `MINT-02`, `MINT-03`, `CHAIN-01`, `CHAIN-02`, `CHAIN-03`).

</domain>

<decisions>
## Implementation Decisions

### Certificate ID Contract & Storage Schema Boundary
- Allow `10` or `12` numeric digits in the `certificates.certificate_code` SQL `CHECK` (`char_length(certificate_code) IN (10, 12)` and `public.is_valid_damm(certificate_code)`) while defaulting `generate_certificate_code()` to `10` digits (`XXX-XXX-XXXX`) — **Reversibility:** one-way — sets the production certificate table check constraint while preserving zero-migration flexibility between 10 and 12 digits until physical quarry testing finishes
- Keep Phase 3 `Confirmar Recebimento` focused on two-party confirmation / mandatory-reason rejection (leaving `EVID-01` Storage gallery deferred to v2) while reserving nullable `evidence_photo_path text` on `certificates` — **Reversibility:** costly — avoids adding Storage buckets and policies in Phase 3 while preventing a schema migration when v2 adopts photo evidence

### Quarry Minting Ergonomics & Stamp Printing UX
- Lean quarry form on `/painel/emitir`: require only `initial_weight_kg`, `stone_variety` (preset *Pedra São Thomé* list + custom), and `quarry_lot_ref` (quarry sector/lot reference); keep `area_m2`, `dimensions_cm`, and `notes` optional for fast mobile 3G pit entry

### Decided autonomously
- [Idempotency Deduplication] Q: "How should quarry/sawmill RPCs enforce idempotency_key against rural 3G retries?" → Selected: "Dedicated public.idempotency_keys(company_id, operation, idempotency_key PK, response_payload jsonb) checked atomically inside every mutating SECURITY DEFINER RPC, returning the original result on duplicate retry" — internal RPC guard table with no external API exposure
- [Non-Sequential ID Generator] Q: "How should PostgreSQL mint non-sequential Damm-checked numeric certificate IDs?" → Selected: "Lock-free SEQUENCE plus bijective Feistel permutation (generate_certificate_code) plus trailing Damm check digit validated via is_valid_damm()" — isolated PL/pgSQL helper function, deterministic and unit-tested
- [Counterparty Lookup] Q: "How should an approved Mineradora list approved Beneficiamento companies without relaxing companies RLS?" → Selected: "Read-only SECURITY DEFINER RPC list_approved_counterparties(p_roles) returning only public B2B identifiers for status = 'approved' companies" — narrow read RPC keeping companies table RLS untouched
- [Input Validation] Q: "How should block minting and transfer payloads be validated on client and server?" → Selected: "Zod v4 schemas (src/lib/validation/mint.ts, src/lib/validation/transfer.ts) enforcing positive weight_kg, UUID idempotency_key, and mandatory non-empty rejection reason" — local validation modules with Vitest suites

### the agent's Discretion
- Copy and print UX for minted IDs (`MINT-02`, user delegated "You decide"): Provide 1-tap clipboard copy of formatted `XXX-XXX-XXXX` plus a clean browser-printable **"Ficha de Carimbo 1 cm"** slip (`window.print()` with `@media print` styling, high-contrast monospace digits, and block summary, adding zero external dependencies).

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `supabase/migrations/0001_extensions_and_damm.sql` (`public.is_valid_damm(text)`), `0002_companies_and_rbac.sql` (`companies`, `company_role`, `company_status`, `current_approved_company_id()`), `0003_chain_events_and_rls.sql` (unified `chain_events` with nullable `certificate_id`/`root_id`/`related_transfer_id`, `prevent_chain_event_mutation()`), `0004_governance_rpcs.sql`
- `src/lib/damm/damm.ts` (`formatCertificateCode`, `isValidDamm`, `normalizeCertificateDigits`)
- `src/lib/auth/session.ts` (`requireApprovedCompany()`), `src/components/ui/primitives.tsx`, `src/app/painel/page.tsx`

### Established Patterns
- `SELECT`-only table RLS + `SECURITY DEFINER SET search_path = ''` RPCs with `REVOKE EXECUTE FROM PUBLIC, anon` and live `companies.status = 'approved'` verification
- `// @vitest-environment node` at line 1 of every server/SQL/validation/action test suite
- `timeZone: 'America/Sao_Paulo'` pinned on every `Intl.DateTimeFormat('pt-BR', ...)`

### Integration Points
- Phase 3 extends `public.chain_events` with FK constraints to `public.certificates(id)` (`certificate_id`, `root_id`) and `public.transfers(id)` (`related_transfer_id`), and adds `SELECT` RLS for `event_scope = 'certificate'`
- Phase 4 builds `split_certificate` (`SELECT ... FOR UPDATE`) and downstream skip-allowed transfers directly on top of `certificates` and `transfers`

</code_context>

<specifics>
## Specific Ideas

- Never allow `Mineradora` to transfer raw blocks to any role other than `Beneficiamento` (`CHAIN-01`).
- Enforce at most one active `pending` transfer per certificate via partial unique index (`WHERE status = 'pending'`), and support safe escape via sender `cancel_transfer` and receiver `reject_transfer` with mandatory reason (`CHAIN-02`, `CHAIN-03`).
- Keep client UUID `idempotency_key` stable across 3G retries until the mutation succeeds (`MINT-03`).

</specifics>

<deferred>
## Deferred Ideas

- Pre-saw arrival & quarry reference photo Storage bucket/upload (`EVID-01`, deferred to v2; nullable `evidence_photo_path` column reserved on `certificates`).
- Receiving-dock camera OCR matching inside `Confirmar Recebimento` (`CHAIN-05`, Phase 5) and parent-child splitting + downstream routing (Phase 4).

</deferred>
