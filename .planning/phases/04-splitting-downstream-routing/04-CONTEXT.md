# Phase 4: Parent-Child Lot Splitting, Mass Balance & Downstream Routing - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 4 delivers parent-child lot splitting with row-locked mass-balance and quartzite density validation at `Beneficiamento`, explicit scrap remainder closeout, bounded recursive lineage traversal, and generalized forward-only skip-allowed B2B transfers (`Beneficiamento → Importadora | Distribuidora | Loja`, `Importadora → Distribuidora | Loja`, `Distribuidora → Loja`) across PostgreSQL RPCs, TypeScript validation/Server Actions, `/painel/desdobrar`, `/painel/transferir`, and `/painel` (`SPLIT-01`, `SPLIT-02`, `SPLIT-03`, `CHAIN-04`).

</domain>

<decisions>
## Implementation Decisions

### Quartzite Yield & Density Bounds (`SPLIT-02`)
- Enforce exact mass conservation in PostgreSQL under `SELECT ... FOR UPDATE` (`allocated_weight_kg + batch_children_kg + waste_weight_kg + declared_waste_kg <= initial_weight_kg`).
- Store quartzite density bounds in a parameterized table `public.stone_yield_params` seeded with `code = 'default_quartzite'` (`min_density_kg_m3 = 2200.00`, `nominal_density_kg_m3 = 2650.00`, `max_density_kg_m3 = 3100.00`).
- Inside `split_certificate`, whenever a child declares both `area_m2` and `thickness_mm`, compute implied density `weight_kg / (area_m2 * (thickness_mm / 1000.0))` and reject values outside `[min_density_kg_m3, max_density_kg_m3]`. Permit irregular *caco* lots where `thickness_mm` or `area_m2` is omitted (still strictly conserving `weight_kg`). — **Reversibility:** one-way — establishes authoritative physical validation parameters and database table contract.

### Raw-Block Downstream Rule & Sub-Splitting (`CHAIN-04`, `SPLIT-01`)
- Tighten `public.initiate_transfer` (via `CREATE OR REPLACE FUNCTION` in Migration `0008`) to require `v_cert.status = 'active'` (rejecting `partially_split`, `split_exhausted`, `in_transit`, `ready_for_claim`, `claimed`, `revoked`).
- Enforce in `initiate_transfer` that when `v_cert.current_stage = 'beneficiamento'`, the certificate must already be a split child (`v_cert.depth >= 1 AND v_cert.parent_id IS NOT NULL`), preventing unsplit raw quarry blocks (`depth = 0`) from skipping processing and moving directly to `Importadora`, `Distribuidora`, or `Loja`.
- Allow approved `Beneficiamento` companies holding confirmed custody (`current_custodian_company_id = v_company.id`, `current_stage = 'beneficiamento'`, `status IN ('active', 'partially_split')`) to split both raw parent blocks (`depth = 0`) and previously created child lots up to `depth < 10` (resulting children `depth <= 10`). — **Reversibility:** costly — alters transfer state rules and downstream child invariants relied upon by Phases 5–6.

### Splitting Entry UX (`SPLIT-01`, `SPLIT-03`)
- Build `/painel/desdobrar` around a **batch multi-child atomic form** (`1..N` child lots + `declared_waste_kg` submitted together in one `split_certificate` transaction), backed by a live `Saldo do Bloco` stacked gauge (`Já alocado + Novo lote + Perda declarada vs. Capacidade inicial`) and supporting follow-up split batches while unallocated weight remains `> 0`.

### Scrap Remainder Closeout UX (`SPLIT-03`)
- Require an **explicit manual closeout action** (`"Encerrar saldo residual como perda"`, calling `close_certificate_remainder` with a mandatory justification `>= 5` chars and `idempotency_key`) to move any non-zero remainder into `waste_weight_kg` and transition the parent to `split_exhausted`. Highlight the closeout callout visually whenever remaining weight drops below `< 5%` of `initial_weight_kg` or `< 50 kg`. (If a split batch allocates 100% of `remaining_weight_kg` between child weights and `declared_waste_kg`, `split_certificate` transitions the parent immediately to `split_exhausted`.)

### Decided autonomously
- [Split Ledger & Lineage Traversal] `public.certificate_splits` (`SELECT`-only RLS + append-only triggers) recording every parent→child split link and batch waste, plus bounded `SECURITY DEFINER SET search_path = ''` `get_certificate_lineage(p_certificate_id uuid)` using `WITH RECURSIVE ... CYCLE` and materialized `root_id` to prevent RLS recursion timeouts on nested trees.
- [Split Concurrency & 3G Idempotency] `SELECT ... FOR UPDATE` on parent certificate + `pg_advisory_xact_lock` + `public.idempotency_keys` replay on both `split_certificate` and `close_certificate_remainder` (`MINT-03`, `SPLIT-02`).
- [Downstream Transfer UI] Generalize `/painel/transferir` (`src/app/painel/transferir/page.tsx`) and `CustodyTransferConsole.tsx` cleanly for all 5 approved roles (`Mineradora`, `Beneficiamento`, `Importadora`, `Distribuidora`, `Loja`), preserving backward compatibility for all Phase 3 handoff protections while surfacing skipped-stage notes (`Importadora` optional).
- [Validation & Yield Math] Centralize Zod v4 schemas, stacked balance calculation, and quartzite density/yield computation in `src/lib/validation/split.ts` and forward-routing helpers in `src/lib/validation/transfer.ts`.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `supabase/migrations/0005_certificates_and_transfers.sql`: `public.certificates` already has `parent_id`, `root_id`, `depth (0..10)`, `allocated_weight_kg`, `waste_weight_kg`, `chk_certificates_mass_balance`, `chk_certificates_root_depth`, `thickness_mm`, `piece_count`, `generate_certificate_code`, and `idempotency_keys`.
- `supabase/migrations/0006_mint_and_first_hop_rpcs.sql`: `public.is_valid_b2b_transition(p_from, p_to)` already defines forward skip-allowed B2B transitions (`mineradora → beneficiamento`, `beneficiamento → importadora|distribuidora|loja`, `importadora → distribuidora|loja`, `distribuidora → loja`), and `list_approved_counterparties(p_roles)` returns approved counterparties across all roles.
- `src/lib/damm/damm.ts`, `src/components/ui/primitives.tsx`, `src/lib/auth/session.ts`, `src/app/painel/transferir/actions.ts`, `src/components/portal/MineradoraMintConsole.tsx` (`@media print` slip pattern), `src/components/portal/CustodyTransferConsole.tsx`.

### Established Patterns
- `SELECT`-only table RLS + `SECURITY DEFINER SET search_path = ''` RPCs revoking execution from `PUBLIC, anon` and checking live `companies.status = 'approved'`.
- `// @vitest-environment node` at line 1 of every server/SQL/validation/action Vitest suite.
- `timeZone: 'America/Sao_Paulo'` pinned on every `Intl.DateTimeFormat('pt-BR', ...)`.
- Per-operation UUID `idempotency_key` retained across failed/3G retries and rotated upon success.

</code_context>

<specifics>
## Specific Ideas

- Batch split child entries support both calibrated cuts (*Serrada*, *Calibrada*, *Filete* with `area_m2` and `thickness_mm` checked against quartzite density `[2200, 3100] kg/m³`) and irregular *Caco* lots (omitting `thickness_mm`).
- Every child minted inside `split_certificate` immediately receives a printable 1 cm formatted Damm code (`XXX-XXX-XXXX`), `parent_id`, inherited `root_id`, `origin_company_id`, and `issuer_company_id = Beneficiamento`.
- `/painel/transferir` shows clear role-aware outbound eligibility: `Beneficiamento` transfers processed child lots (`depth >= 1`, `status = 'active'`) to `Importadora`, `Distribuidora`, or `Loja`; `Importadora` forwards to `Distribuidora` or `Loja`; `Distribuidora` forwards to `Loja`; `Loja` confirms inbound deliveries and prepares custody for Phase 6 claim.

</specifics>

<deferred>
## Deferred Ideas

- Zero-login public `/verificar` lookup, camera OCR endpoint `/api/ocr`, receiving-dock OCR matching (`CHAIN-05`), and retroactive public suspension banners (`GOV-05`) → **Phase 5**.
- `Consumidor final` Delivery Claim PIN (`mark_ready_for_claim`), Cloudflare Turnstile `/api/public/claim`, anti-cloning banners, and printable `pt-BR` PDF Origin Certificate (`CLAIM-01..04`) → **Phase 6**.
- Storage photo evidence (`EVID-01`), sub-accounts (`AUTH-V2-01`) → **v2**.

</deferred>
