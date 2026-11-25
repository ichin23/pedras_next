# Architecture Research

**Domain:** Multi-actor origin certification & production-chain stone traceability (*Pedras de São Thomé*) with parent-child splitting, two-party custody handoffs, and public camera-OCR lookup
**Researched:** 2026-11-25
**Confidence:** HIGH (Next.js App Router, Supabase PostgreSQL/Auth/RLS/Storage, recursive CTEs, Damm check digit, Cloudflare Turnstile); LOW / UNRESOLVED solely for physical OCR read-rate accuracy on 1 cm ink-stamped rough quartzite edges (requires empirical field-photo spike)

---

## Standard Architecture

### System Overview

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Client Browser Layer (pt-BR)                        │
├────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────────────────────┐    ┌──────────────────────────────────┐  │
│  │  Public Verification UI      │    │  Authenticated Company & Admin   │  │
│  │  (/verificar)                │    │  Portal (/painel, /admin)        │  │
│  │  • Camera / File Capture     │    │  • Company Vetting (Admin)       │  │
│  │  • <canvas> Edge ROI Crop    │    │  • Block Minting (Mineradora)    │  │
│  │  • Optional Tesseract Worker │    │  • Two-Party Handoffs            │  │
│  │  • Manual Keypad + Damm UX   │    │  • Split & Mass Balance UI       │  │
│  │  • Turnstile Widget          │    │  • Evidence Photo Upload         │  │
│  └──────────────┬───────────────┘    └────────────────┬─────────────────┘  │
└─────────────────┼─────────────────────────────────────┼────────────────────┘
                  │ HTTPS (JSON / FormData < 500 KB)    │ HTTPS (Cookie Session)
┌─────────────────▼─────────────────────────────────────▼────────────────────┐
│                   Next.js App Router Application Layer                     │
├────────────────────────────────────────────────────────────────────────────┤
│  src/proxy.ts (Next.js 16) — @supabase/ssr cookie refresh + getClaims()    │
│                                                                            │
│  ┌──────────────────────────────┐    ┌──────────────────────────────────┐  │
│  │  Public BFF Route Handlers   │    │  Authenticated RSC & Server      │  │
│  │  • POST /api/ocr             │    │  Actions ('use server')          │  │
│  │    └─► Cloud Vision API      │    │  • getUser() high-security check │  │
│  │  • POST /api/public/lookup   │    │  • Zod payload validation        │  │
│  │  • POST /api/public/claim    │    │  • Invokes Postgres RPCs with    │  │
│  │    └─► Turnstile siteverify  │    │    user session JWT              │  │
│  │    └─► service_role RPCs     │    │  • Admin user invite (srv key)   │  │
│  └──────────────┬───────────────┘    └────────────────┬─────────────────┘  │
└─────────────────┼─────────────────────────────────────┼────────────────────┘
                  │ service_role (restricted RPCs only) │ user JWT (RLS + RPCs)
┌─────────────────▼─────────────────────────────────────▼────────────────────┐
│                    Supabase Backend Platform (PostgreSQL)                  │
├────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐  ┌─────────────────────────────────────────────────┐  │
│  │ Supabase Auth   │  │ PostgreSQL + RLS + SECURITY DEFINER RPCs        │  │
│  │ • Email/Pass    │  │ • companies, company_members, platform_admins   │  │
│  │ • Custom Access │  │ • certificates (parent_id + root_id + Damm)     │  │
│  │   Token Hook    │  │ • certificate_splits (mass-balance ledger)      │  │
│  └─────────────────┘  │ • transfers (two-party handoffs, partial UQ)    │  │
│  ┌─────────────────┐  │ • chain_events (append-only, immutable trigger) │  │
│  │ Supabase        │  │ • consumer_claims & lookup_audit_logs           │  │
│  │ Storage         │  └─────────────────────────────────────────────────┘  │
│  │ (private bucket │                                                       │
│  │  signed uploads)│                                                       │
│  └─────────────────┘                                                       │
└────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| **Public Verification Client (`/verificar`)** | Mobile-first `pt-BR` camera capture, 1 cm edge strip cropping/contrast normalization on `<canvas>`, numeric keypad with instant Damm validation, Turnstile challenge, lineage timeline & clone-alert UI | Next.js Client Components (`'use client'`), HTML5 `<canvas>`, optional self-hosted `tesseract.js` Web Worker fallback, `@marsidev/react-turnstile` |
| **Company & Admin Portal (`/painel`, `/admin`)** | Central Admin company vetting/suspension, `Mineradora` block minting & code printing/stamping, two-party transfer initiation/confirmation, `Beneficiamento` parent-child splitting & mass-balance forms, direct signed evidence photo upload | Next.js Server Components (read models) + Client Forms + Server Actions (`'use server'`) |
| **Network Proxy (`src/proxy.ts`)** | Synchronizes `@supabase/ssr` auth cookies and runs optimistic local JWT verification via `supabase.auth.getClaims()` to redirect unauthenticated requests away from `/painel` and `/admin` | Next.js 16 `proxy.ts` convention (replaces deprecated `middleware.ts`) |
| **Public BFF Route Handlers (`/api/ocr`, `/api/public/*`)** | Isolates third-party OCR API keys and `SUPABASE_SERVICE_ROLE_KEY`; validates cropped image size/MIME, runs Google Cloud Vision `TEXT_DETECTION`, ranks Damm-valid candidates, verifies Cloudflare Turnstile `siteverify`, enforces Damm pre-check, calls `service_role`-only Postgres RPCs | Next.js App Router Route Handlers (`app/api/**/route.ts`) |
| **Supabase Auth + Custom Claims Hook** | User identity, password/invite flows for company operators and Central Admin; optional `custom_access_token_hook` injects role metadata into JWT for UI routing (never trusted alone for revocation) | Supabase Auth + PL/pgSQL `supabase_auth_admin` hook |
| **PostgreSQL Domain Engine (RLS + `SECURITY DEFINER` RPCs)** | Authoritative enforcement of company approval status, stage routing rules, two-party handoffs, row-locked (`FOR UPDATE`) mass balance, Feistel + Damm numeric ID generation, recursive CTE lineage queries, and append-only `chain_events` | Supabase PostgreSQL 15+ migrations (`supabase/migrations/`), verified via `pgTAP` (`supabase test db`) |
| **Supabase Storage** | Stores optional quarry block, cut slab, and delivery evidence photos using short-lived signed upload URLs (`createSignedUploadUrl`) and `storage.objects` RLS | Private Storage bucket (`stone-evidence`) accessed via signed URLs |

---

## Recommended Project Structure

```
src/
├── proxy.ts                              # Next.js 16 session refresh & optimistic route guard
├── app/
│   ├── layout.tsx                        # pt-BR root layout, metadata, fonts
│   ├── (public)/
│   │   ├── page.tsx                      # Landing + quick numeric/camera verification entry
│   │   └── verificar/
│   │       ├── page.tsx                  # Public OCR + manual lookup + claim page
│   │       └── [code]/page.tsx           # Shareable direct certificate lineage view
│   ├── (auth)/
│   │   ├── entrar/page.tsx               # Company & admin login
│   │   └── cadastro-empresa/page.tsx     # Company onboarding application (creates pending company)
│   ├── (portal)/
│   │   ├── painel/                       # Authenticated company workspace (role-aware views)
│   │   │   ├── page.tsx                  # Custody inventory + pending inbound/outbound handoffs
│   │   │   ├── emitir/page.tsx           # Mineradora: mint root parent block & Damm code
│   │   │   ├── transferir/page.tsx       # Initiate/confirm/reject two-party handoffs
│   │   │   └── desdobrar/page.tsx        # Beneficiamento: split parent block & mass-balance form
│   │   └── admin/                        # Central Certifying Authority workspace
│   │       ├── empresas/page.tsx         # Vet, approve, suspend, inspect companies
│   │       └── auditoria/page.tsx        # Cross-chain inspection, split yields & clone alerts
│   └── api/
│       ├── ocr/route.ts                  # Server OCR boundary (Cloud Vision TEXT_DETECTION + Damm ranker)
│       └── public/
│           ├── lookup/route.ts           # Damm pre-check + rate-limited public lineage lookup
│           └── claim/route.ts            # Turnstile siteverify + rate-limited consumer claim
├── components/
│   ├── ocr/
│   │   ├── StoneEdgeScanner.tsx          # Camera viewfinder with 1 cm strip overlay & <canvas> crop
│   │   ├── TesseractFallbackWorker.ts    # Client-only Web Worker wrapper (offline fallback)
│   │   └── DammCandidatePicker.tsx       # Displays raw OCR digits + Damm-corrected suggestions
│   ├── traceability/
│   │   ├── LineageTimeline.tsx           # Renders parent quarry origin -> splits -> custody hops
│   │   └── CloneAlertBanner.tsx          # Warning state when certificate is claimed / repeatedly scanned
│   └── portal/                           # Company & Admin forms and tables
├── lib/
│   ├── supabase/
│   │   ├── client.ts                     # createBrowserClient (portal read/auth flows only)
│   │   ├── server.ts                     # createServerClient with async await cookies()
│   │   └── admin.ts                      # server-only service_role client ('server-only' import guard)
│   ├── damm/
│   │   └── damm.ts                       # Shared Damm quasigroup validate, generate, & 1-error candidate repair
│   ├── ocr/
│   │   ├── preprocess.ts                 # Canvas ROI crop, resize (<=1200px), grayscale/contrast normalization
│   │   └── extract-candidates.ts         # Regex digit-run parser + Damm check ranking
│   ├── security/
│   │   └── turnstile.ts                  # Cloudflare Turnstile siteverify helper
│   └── validation/                       # Zod schemas matching SQL constraints (CNPJ, weights, stage transitions)
├── types/
│   └── database.types.ts                 # Generated via `supabase gen types typescript --local`
public/
└── tessdata/
    └── eng.traineddata.gz                # Self-hosted Tesseract traineddata (avoids CDN latency/CORS if fallback used)
supabase/
├── config.toml
├── migrations/
│   ├── 0001_extensions_and_damm.sql      # Damm validation & Feistel numeric ID generator
│   ├── 0002_companies_and_rbac.sql       # companies, company_members, platform_admins, RLS helpers
│   ├── 0003_certificates_and_splits.sql  # certificates, certificate_splits, recursive CTE views/functions
│   ├── 0004_transfers_and_events.sql     # transfers, chain_events (append-only triggers)
│   ├── 0005_claims_and_rate_limits.sql   # consumer_claims, lookup_audit_logs
│   ├── 0006_rls_policies.sql             # Strictly scoped SELECT RLS + storage.objects policies
│   └── 0007_rpc_state_machine.sql        # All SECURITY DEFINER write & public lookup/claim RPCs
└── tests/
    └── database/                         # pgTAP suites testing RLS, splits, concurrency, immutability
```

### Structure Rationale

- **`src/proxy.ts` + `src/lib/supabase/server.ts`:** Follows the current Next.js 16 `proxy.ts` boundary and async `await cookies()` requirement for `@supabase/ssr`. Keeps cookie synchronization isolated from business logic.
- **`src/app/api/public/*` + `src/lib/supabase/admin.ts`:** Enforces a strict BFF firewall for unauthenticated endpoints. `import 'server-only'` guarantees `SUPABASE_SERVICE_ROLE_KEY` and `GOOGLE_CLOUD_VISION_API_KEY` cannot accidentally bundle into Client Components.
- **`src/lib/damm/damm.ts`:** Shares the exact Damm 10×10 quasigroup logic between browser UI validation (instant feedback on manual entry/OCR) and server BFF pre-filtering (rejecting typoed codes before touching Postgres).
- **`supabase/migrations/` + `supabase/tests/database/`:** Treats PostgreSQL as the authoritative state machine and trust boundary, verified via automated `pgTAP` role-impersonation tests rather than trusting client or UI checks.

---

## Architectural Patterns

### Pattern 1: Database-First Trust Model (Live Vetting Check + Zero Direct Write RLS)

**What:** Company users authenticate via Supabase Auth, receive `SELECT`-only RLS visibility scoped to their company and counterparty transfers, and perform **every mutation exclusively through transactional `SECURITY DEFINER` RPCs**. Every RPC re-verifies live in PostgreSQL that `companies.status = 'approved'` and `company_members.is_active = true`, rather than trusting a cached JWT claim.

**When to use:** Multi-party supply chains where Central Admin suspension must revoke a dishonest company's ability to mint, split, or transfer **immediately** (closing the default 1-hour JWT expiration window) and where every mutation touches multiple tables atomically.

**Trade-offs:**
- *Pros:* Instant company suspension; impossible to insert an invalid state transition, skip a custody hop, or forge an audit event via raw PostgREST `INSERT`/`UPDATE` calls; clean transaction boundaries.
- *Cons:* Slightly more SQL migration discipline required compared to Supabase client `.from().insert()`; all write schemas must stay aligned between Zod and PL/pgSQL parameters.

**Example:**
```sql
-- 0002_companies_and_rbac.sql
CREATE TYPE public.company_role AS ENUM (
  'mineradora', 'beneficiamento', 'importadora', 'distribuidora', 'loja'
);
CREATE TYPE public.company_status AS ENUM ('pending', 'approved', 'suspended');

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cnpj text NOT NULL UNIQUE CHECK (cnpj ~ '^[0-9]{14}$'),
  legal_name text NOT NULL,
  trade_name text NOT NULL,
  role public.company_role NOT NULL,
  status public.company_status NOT NULL DEFAULT 'pending',
  state_uf char(2) NOT NULL,
  municipality text NOT NULL,
  quarry_registry text,
  approved_at timestamptz,
  approved_by uuid REFERENCES auth.users(id),
  suspended_at timestamptz,
  suspension_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  member_role text NOT NULL CHECK (member_role IN ('owner', 'operator')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS Helper: runs once per statement when wrapped in (SELECT ...) InitPlan
CREATE OR REPLACE FUNCTION public.current_approved_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = (SELECT auth.uid())
    AND cm.is_active = true
    AND c.status = 'approved'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_approved_company_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_approved_company_id() TO authenticated;
```

### Pattern 2: Self-Referencing Parent-Child Lineage (`parent_id` + `root_id`) with Recursive CTE + `CYCLE`

**What:** `certificates` stores both `parent_id` (pointing to the immediate parent block/lot, `NULL` for `Mineradora` origins) and `root_id` (pointing to the root `Mineradora` block, equal to `id` on roots and copied from `parent.root_id` on child creation). Ancestry and descendant trees are queried using PostgreSQL 14+ `WITH RECURSIVE ... CYCLE` CTEs.

**When to use:** When end consumers must trace any cut slab back to its exact quarry block (`Mineradora`) and full intermediate split chain, while Central Admin / `Beneficiamento` need to inspect all sibling/descendant lots spawned from one block.

**Trade-offs:**
- *Pros:* `root_id` gives $O(1)$ indexed lookup for the quarry origin and cross-lot mass reconciliation; `parent_id` + `WITH RECURSIVE` supports arbitrary split depths (e.g., if a `Beneficiamento` sub-splits a slab batch) while `CYCLE` guarantees loop safety.
- *Cons:* Slight redundancy between `root_id` and `parent_id` — mitigated by enforcing `root_id` inside the `split_certificate` RPC and a `BEFORE INSERT` check.

**Example:**
```sql
-- 0003_certificates_and_splits.sql
CREATE TYPE public.chain_stage AS ENUM (
  'mineradora', 'beneficiamento', 'importadora', 'distribuidora', 'loja', 'consumidor_final'
);
CREATE TYPE public.certificate_status AS ENUM (
  'active', 'in_transit', 'partially_split', 'split_exhausted', 'ready_for_claim', 'claimed', 'revoked'
);

CREATE TABLE public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_code text NOT NULL UNIQUE CHECK (
    certificate_code ~ '^[0-9]{10,12}$' AND public.is_valid_damm(certificate_code)
  ),
  parent_id uuid REFERENCES public.certificates(id),
  root_id uuid NOT NULL REFERENCES public.certificates(id),
  depth smallint NOT NULL DEFAULT 0 CHECK (depth >= 0 AND depth <= 10),
  origin_company_id uuid NOT NULL REFERENCES public.companies(id),
  issuer_company_id uuid NOT NULL REFERENCES public.companies(id),
  current_custodian_company_id uuid NOT NULL REFERENCES public.companies(id),
  current_stage public.chain_stage NOT NULL,
  status public.certificate_status NOT NULL DEFAULT 'active',
  -- Mass-balance accounting standardized in kg across cutting transformations
  initial_weight_kg numeric(12,3) NOT NULL CHECK (initial_weight_kg > 0),
  allocated_weight_kg numeric(12,3) NOT NULL DEFAULT 0 CHECK (allocated_weight_kg >= 0),
  waste_weight_kg numeric(12,3) NOT NULL DEFAULT 0 CHECK (waste_weight_kg >= 0),
  area_m2 numeric(12,3) CHECK (area_m2 IS NULL OR area_m2 > 0),
  thickness_mm numeric(6,2) CHECK (thickness_mm IS NULL OR thickness_mm > 0),
  piece_count integer CHECK (piece_count IS NULL OR piece_count > 0),
  stone_variety text NOT NULL DEFAULT 'Pedra São Thomé',
  quarry_lot_ref text,
  evidence_photo_path text,
  claim_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id IS DISTINCT FROM id),
  CHECK (allocated_weight_kg + waste_weight_kg <= initial_weight_kg)
);

CREATE INDEX idx_cert_parent_id ON public.certificates(parent_id);
CREATE INDEX idx_cert_root_id ON public.certificates(root_id);
CREATE INDEX idx_cert_custodian ON public.certificates(current_custodian_company_id);

-- Upward ancestry query (child slab -> parent splits -> origin Mineradora block)
WITH RECURSIVE ancestry AS (
  SELECT id, parent_id, certificate_code, issuer_company_id, current_stage,
         initial_weight_kg, area_m2, 0 AS hops
  FROM public.certificates
  WHERE certificate_code = $1

  UNION ALL

  SELECT p.id, p.parent_id, p.certificate_code, p.issuer_company_id, p.current_stage,
         p.initial_weight_kg, p.area_m2, a.hops + 1
  FROM public.certificates p
  JOIN ancestry a ON p.id = a.parent_id
)
CYCLE id SET is_cycle USING visited_path
SELECT * FROM ancestry WHERE NOT is_cycle ORDER BY hops DESC;
```

### Pattern 3: Row-Locked Mass Balance (`SELECT ... FOR UPDATE`) & Append-Only Audit Trail

**What:** Splitting a parent stone block at `Beneficiamento` acquires an exclusive row lock (`SELECT ... FOR UPDATE`) on the parent `certificates` row before summing child allocations + cutting waste (`perda de corte`) and creating child certificates. Every state change across the entire chain writes an immutable record to `chain_events`, protected by revoked privileges and a `BEFORE UPDATE OR DELETE` trigger.

**When to use:** Always when two concurrent requests from the same `Beneficiamento` operator/branch could split the same parent block simultaneously, or when regulatory/anti-fraud guarantees require tamper-evident audit history.

**Trade-offs:**
- *Pros:* Eliminates read-modify-write over-allocation race conditions; normalizing conservation on `weight_kg` solves the raw block (`ton`/`kg`) → cut slabs (`m²`/`peças`) unit mismatch cleanly; physical yield sanity caps (e.g., quartzite density ~2,650 kg/m³ implies 1 cm slab area cannot exceed `weight_kg / (density * thickness)`) flag impossible volume inflation.
- *Cons:* Concurrent splits against the exact same parent block serialize briefly on the row lock (negligible contention for physical stone lot operations).

**Example:**
```sql
-- Append-only chain_events enforcement (0004_transfers_and_events.sql)
CREATE TABLE public.chain_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  certificate_id uuid NOT NULL REFERENCES public.certificates(id),
  root_id uuid NOT NULL REFERENCES public.certificates(id),
  event_type text NOT NULL,
  actor_user_id uuid REFERENCES auth.users(id),
  actor_company_id uuid REFERENCES public.companies(id),
  from_stage public.chain_stage,
  to_stage public.chain_stage,
  related_transfer_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_chain_events_cert_time ON public.chain_events(certificate_id, created_at ASC);
CREATE INDEX idx_chain_events_root_time ON public.chain_events(root_id, created_at ASC);

REVOKE UPDATE, DELETE, TRUNCATE ON public.chain_events FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.prevent_chain_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'chain_events is strictly append-only' USING ERRCODE = '42501';
END;
$$;

CREATE TRIGGER trg_chain_events_immutable
  BEFORE UPDATE OR DELETE ON public.chain_events
  FOR EACH ROW EXECUTE FUNCTION public.prevent_chain_event_mutation();
```

### Pattern 4: Two-Party Custody Handoff & Forward-Only Stage Matrix

**What:** Custody transfers between approved companies use a two-step state machine (`pending` → `accepted` | `rejected` | `cancelled`). A partial unique index prevents multiple simultaneous pending transfers on one certificate, and a deterministic stage-transition guard enforces:
1. `Mineradora` (rank 1) **must** transfer exclusively to `Beneficiamento` (rank 2).
2. `Beneficiamento` (rank 2) and subsequent stages may advance forward to **any strictly higher stage** (`Importadora`=3, `Distribuidora`=4, `Loja`=5), allowing domestic routes to skip `Importadora` or `Distribuidora`.
3. Backward or same-stage hops are rejected at the database layer.

**When to use:** Whenever physical custody crosses company boundaries and unilateral claims would enable fake chain progression.

**Trade-offs:**
- *Pros:* Guarantees sender cannot silently offload custody without receiver acceptance, and receiver cannot fabricate receipt from an unapproved quarry; partial unique index eliminates double-spend transfers.
- *Cons:* Requires two user interactions per hop (sender dispatch + receiver confirmation), meaning UX must highlight pending inbound receipts clearly on `/painel`.

**Example:**
```sql
CREATE TABLE public.transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL REFERENCES public.certificates(id),
  from_company_id uuid NOT NULL REFERENCES public.companies(id),
  to_company_id uuid NOT NULL REFERENCES public.companies(id),
  from_stage public.chain_stage NOT NULL,
  to_stage public.chain_stage NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  initiated_by uuid NOT NULL REFERENCES auth.users(id),
  confirmed_by uuid REFERENCES auth.users(id),
  dispatch_note text,
  rejection_reason text,
  initiated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CHECK (from_company_id <> to_company_id)
);

-- At most one active pending transfer per certificate
CREATE UNIQUE INDEX uq_transfers_one_pending_per_cert
  ON public.transfers (certificate_id)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.is_valid_b2b_transition(
  p_from public.chain_stage,
  p_to public.chain_stage
) RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_from = 'mineradora' THEN p_to = 'beneficiamento'
    WHEN p_from = 'beneficiamento' THEN p_to IN ('importadora', 'distribuidora', 'loja')
    WHEN p_from = 'importadora' THEN p_to IN ('distribuidora', 'loja')
    WHEN p_from = 'distribuidora' THEN p_to = 'loja'
    ELSE false
  END;
$$;
```

### Pattern 5: Feistel-Permuted Numeric IDs + Damm Check Digit & Hybrid OCR Boundary

**What:** Numeric-only certificate IDs (e.g., 10 digits: 9-digit sparse payload + 1 trailing Damm check digit) are generated deterministically from a lock-free PostgreSQL `SEQUENCE` passed through a bijective integer permutation (so IDs are collision-free yet non-sequential and unguessable). On the frontend, camera capture crops strictly to a 1 cm stone-edge alignment strip on `<canvas>` before calling the server OCR Route Handler (`/api/ocr` → Google Cloud Vision `TEXT_DETECTION`) or offline `tesseract.js` Web Worker fallback.

**When to use:** Physical ink stamping on narrow (~1 cm) rough stone edges where QR codes fail, native browser `BarcodeDetector` lacks Safari/Firefox support, and alphanumeric Crockford Base32 fails OCR disambiguation (`5/S`, `8/B`, `2/Z`, `0/D`).

**Trade-offs:**
- *Pros:* 100% single-digit and adjacent-transposition error detection via Damm; bijective permutation prevents sequential scraping/cloning of neighboring numbers; client `<canvas>` ROI crop keeps uploads `< 300 KB` (well under Next.js 1 MB Server Action and Vercel 4.5 MB Route Handler caps) and removes background stone noise before OCR runs.
- *Cons:* Cloud Vision `TEXT_DETECTION` adds external API dependency/per-call cost (mitigated by rate limiting and optional client Tesseract fallback); **real-world read accuracy on dusted/ink-stamped 1 cm quartzite remains empirically unverified until tested against real stone photos**.

**Example:**
```typescript
// src/lib/damm/damm.ts
const DAMM_TABLE = [
  [0, 3, 1, 7, 5, 9, 8, 6, 4, 2],
  [7, 0, 9, 2, 1, 5, 4, 8, 6, 3],
  [4, 2, 0, 6, 8, 7, 1, 3, 5, 9],
  [1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
  [6, 1, 2, 3, 0, 4, 5, 9, 7, 8],
  [3, 6, 7, 4, 2, 0, 9, 5, 8, 1],
  [5, 8, 6, 9, 7, 2, 0, 1, 3, 4],
  [8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
  [9, 4, 3, 8, 6, 1, 7, 2, 0, 5],
  [2, 5, 8, 1, 4, 3, 6, 7, 9, 0],
] as const;

export function isValidDamm(code: string): boolean {
  if (!/^[0-9]{2,}$/.test(code)) return false;
  let interim = 0;
  for (let i = 0; i < code.length; i++) {
    interim = DAMM_TABLE[interim][code.charCodeAt(i) - 48];
  }
  return interim === 0;
}
```

### Pattern 6: Zero-Exposure Public Lookup & Anti-Squatting Claim Boundary

**What:** Unauthenticated `anon` database access is locked down (`REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated` on public lookup/claim RPCs). Public requests route through Next.js Route Handlers (`/api/public/lookup`, `/api/public/claim`) which:
1. Validate Damm check digit in memory (rejecting invalid OCR reads/typos with zero DB load).
2. Enforce Cloudflare Turnstile (`siteverify`) on claims (and burst lookups) + Postgres IP-hashed sliding-window rate limits.
3. Enforce a DB-level `UNIQUE (certificate_id)` constraint in `consumer_claims` and disallow claiming blocks still at `mineradora` or `in_transit`.
4. Support an **optional seller-issued Delivery Claim PIN** (`claim_token_hash`): sellers can print/send a 6-digit delivery PIN at dispatch (`mark_ready_for_claim`) so remote attackers cannot pre-claim/squat on a known certificate number before physical delivery.

**When to use:** Any public login-free verification system where allowing unauthenticated write locks (`claim`) creates a denial-of-service / squatting vector against genuine sellers.

**Trade-offs:**
- *Pros:* Eliminates direct PostgREST scraping/enumeration against Supabase; guarantees atomic one-time claiming under concurrency; separates read verification (low friction) from claim locking (bot-protected).
- *Cons:* Introducing Next.js BFF Route Handlers means public traffic passes through Next.js compute rather than direct browser-to-Supabase PostgREST (minimal latency impact given Cloud Vision + Turnstile already live server-side).

---

## Data Flow

### Request Flow

```
Authenticated Company / Admin Flow:
[Browser Form] ─► [proxy.ts: getClaims()] ─► [Server Action: getUser() + Zod]
                                                        │ (with User JWT)
                                                        ▼
[UI Revalidate] ◄─ [JSON Result] ◄─ [Postgres SECURITY DEFINER RPC]
                                     ├─ Verify approved company & active member
                                     ├─ Lock target rows (SELECT ... FOR UPDATE)
                                     ├─ Mutate certificates / transfers
                                     └─ Append immutable chain_events row

Public OCR & Claim Flow:
[Camera Photo] ─► [Client <canvas>: ROI Crop (1cm strip) + Normalize (<300KB)]
                        │
                        ├─► (Default) POST /api/ocr ─► Cloud Vision TEXT_DETECTION
                        │                              └─► Damm candidate ranking
                        └─► (Offline Fallback) Tesseract.js Web Worker
                        │
                        ▼
               [User Confirms Digits + Damm Valid]
                        │
                        ▼
               POST /api/public/lookup ──► [Damm Pre-Check + Rate Limit]
                                                  │ (service_role)
                                                  ▼
                                           [lookup_certificate_public()]
                                           ├─ Recursive CTE ancestry + origin
                                           ├─ Chain_events timeline
                                           └─ Claim status & duplicate-scan flag
                        │
                        ▼ (On Delivery: "Confirmar recebimento final")
               POST /api/public/claim ──► [Turnstile siteverify + Optional PIN]
                                                  │ (service_role)
                                                  ▼
                                           [claim_certificate_public()]
                                           ├─ Check stage >= beneficiamento & !in_transit
                                           ├─ INSERT consumer_claims (UNIQUE cert_id)
                                           └─ Set status='claimed' + log chain_events
```

### State Management

```
Certificate Lifecycle State Machine:
  [Mineradora Mint]
         │
         ▼
     (active) @ mineradora
         │ initiate_transfer (ONLY to beneficiamento)
         ▼
   (in_transit) ──[reject/cancel]──► (active) @ mineradora
         │ confirm_transfer
         ▼
     (active) @ beneficiamento
         │
         ├──► [split_certificate FOR UPDATE] ──► Parent: (partially_split) or (split_exhausted)
         │                                       Children: (active) @ beneficiamento
         │
         └──► [initiate_transfer to Importadora | Distribuidora | Loja]
                    │ confirm_transfer
                    ▼
                (active) @ downstream stage (forward-only, skips allowed)
                    │ [optional mark_ready_for_claim]
                    ▼
            (ready_for_claim) ──[POST /api/public/claim]──► (claimed)
                                                                │
                                                      [subsequent lookups]
                                                                ▼
                                                    ⚠️ CLONE / DUPLICATE ALERT
```

### Key Data Flows

1. **Company Vetting & Access Provisioning:** Prospective company submits CNPJ, role (`Mineradora`, `Beneficiamento`, etc.), and municipality at `/cadastro-empresa` (status `pending`). Central Admin reviews documents in `/admin/empresas` and triggers `admin_review_company` RPC to transition status to `approved` (or later `suspended`, which instantaneously blocks all write RPCs and RLS helpers).
2. **Origin Minting & Mandatory First Hop:** Approved `Mineradora` operator calls Server Action → `mint_origin_certificate` RPC. Postgres generates a Feistel-permuted numeric ID + Damm check digit (`depth = 0`, `root_id = id`, `current_stage = 'mineradora'`), logs `minted` in `chain_events`, and returns the code to stamp on the stone block. `Mineradora` initiates transfer (`initiate_transfer`), forcing `to_company.role = 'beneficiamento'`. `Beneficiamento` confirms physical arrival (`confirm_transfer`).
3. **Parent-to-Child Splitting & Mass Balance:** Approved `Beneficiamento` selects a received block (`status IN ('active', 'partially_split')`), enters child slab weights (`weight_kg`), area (`m²`), thickness (`mm`), piece count, and cutting waste (`waste_weight_kg`). `split_certificate` RPC locks parent `FOR UPDATE`, verifies `allocated_weight_kg + sum(children) + waste_weight_kg <= initial_weight_kg` plus physical density/area sanity bounds, mints N linked Damm-checked child certificates (`parent_id = parent.id`, `root_id = parent.root_id`, `depth = parent.depth + 1`), updates parent totals/status, and logs `split_child_created` events.
4. **Public OCR Lookup & Consumer Claim:** Final buyer opens `/verificar` (no login). Buyer either snaps a photo aligned to the 1 cm strip overlay (cropped client-side and processed by `/api/ocr` or local Tesseract worker) or types the numeric ID manually with instant Damm check-digit validation. `/api/public/lookup` calls `lookup_certificate_public`, returning a recursive CTE lineage tree (Origin Quarry → Processing Split → Confirmed Company Hops), current status, and any duplicate-scan or already-claimed warnings. Upon final physical delivery, buyer completes Turnstile (and optional seller delivery PIN) to call `/api/public/claim`, locking the certificate once via `UNIQUE (certificate_id)` in `consumer_claims`.

---

## Suggested Build Order & Roadmap Implications

Build order is dictated strictly by database trust dependencies and empirical risk reduction:

1. **Step 0 — Empirical 1 cm Edge OCR Validation Spike (High Risk Gate):**
   - *Build:* Throwaway/prototype test script & `<canvas>` ROI cropper testing real photos of 1 cm ink-stamped *Pedra de São Thomé* edges against Tesseract.js (preprocessed) vs Google Cloud Vision `TEXT_DETECTION`, plus Damm 1-error candidate repair.
   - *Why first:* Resolves the open question in `.planning/research/questions.md` before locking physical stamp font size, digit count (10 vs 12 digits), and default OCR provider.
2. **Step 1 — Core Database Trust Layer, Damm Primitives & Admin Vetting:**
   - *Build:* Migrations `0001`–`0002` + `0006` (`is_valid_damm`, Feistel ID generator, `companies`, `company_members`, `platform_admins`, live-status RLS helpers), `pgTAP` test harness, Next.js App Router scaffold with `src/proxy.ts` + `@supabase/ssr`, and `/admin/empresas` vetting UI.
   - *Depends on:* Nothing (foundation).
3. **Step 2 — Root Issuance, Append-Only Audit Trail & Mandatory Two-Party Handoff:**
   - *Build:* Migrations `0003`–`0004` + `0007` (root `certificates`, `transfers` partial unique index, `chain_events` immutable trigger, `mint_origin_certificate`, `initiate_transfer`, `confirm_transfer`/`reject_transfer`/`cancel_transfer`, Storage signed evidence uploads) and `/painel` for `Mineradora` & `Beneficiamento`.
   - *Depends on:* Step 1 (vetted companies and Damm ID generator).
4. **Step 3 — Parent-to-Child Splitting, Mass Balance & Flexible Downstream Routing:**
   - *Build:* `certificate_splits`, `split_certificate` RPC (`SELECT ... FOR UPDATE`, weight conservation + density/yield bounds), recursive CTE ancestry/descendant queries (`CYCLE`), and downstream skip-allowed handoffs (`Importadora`, `Distribuidora`, `Loja`).
   - *Depends on:* Step 2 (blocks arriving at `Beneficiamento` via two-party confirmation).
5. **Step 4 — Public Verification Portal, Hybrid OCR Pipeline & Consumer Claim/Anti-Cloning:**
   - *Build:* `/verificar` (`pt-BR`) UI, `<canvas>` preprocessor, `POST /api/ocr` (Cloud Vision) + `TesseractFallbackWorker`, `DammCandidatePicker`, `consumer_claims`, `lookup_audit_logs`, `POST /api/public/lookup`, `POST /api/public/claim` with Cloudflare Turnstile + optional seller delivery PIN + duplicate/clone warning banners.
   - *Depends on:* Steps 0, 2, and 3 (requires complete lineage data and empirical OCR settings).
6. **Step 5 — Security Hardening, Advisors & Load/Concurrency Verification:**
   - *Build:* Full `pgTAP` concurrency/negative-path suite (suspended-company blocks, backward stage rejection, parallel split race tests, `chain_events` mutation rejection), `supabase db advisors` audit, and pilot quarry/processor walkthrough.
   - *Depends on:* Steps 1–4.

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| **0–1k companies / < 100k certificates (MVP & Regional Pilot)** | Single Next.js deployment + managed Supabase Postgres monolith. Indexed `root_id` / `parent_id` recursive CTEs and `consumer_claims` complete in single-digit milliseconds. Cloud Vision pay-per-call OCR easily fits free/low tiers. |
| **1k–50k companies / 100k–5M certificates** | Partition `lookup_audit_logs` and `chain_events` by month (`created_at` range partitioning) so telemetry growth does not bloat hot operational indexes. Offload IP rate-limiting from Postgres to Upstash Redis / Edge Middleware if public lookup spikes. Cache read-only verified certificate snapshots briefly (`revalidateTag` invalidated on `confirm_transfer` / `claim`). |
| **5M+ certificates / National & Export Scale** | Add read replica in Supabase for heavy `/admin/auditoria` mass-balance analytics and recursive tree exports, keeping transactional `FOR UPDATE` writes on primary. |

### Scaling Priorities

1. **First bottleneck:** Unbounded growth of `lookup_audit_logs` or brute-force public lookups exhausting Postgres connections/Cloud Vision quota. **Fix:** Damm check-digit pre-validation in Next.js + Cloudflare Turnstile + strict image crop limits (`< 300 KB`) + time-partitioned logs.
2. **Second bottleneck:** Recursive RLS joins evaluating across thousands of rows. **Fix:** Avoid nested RLS joins by encapsulating company membership checks inside `STABLE SECURITY DEFINER SET search_path = ''` functions wrapped in `(SELECT ...)` `InitPlan` expressions and indexing all FK/custodian columns.

---

## Anti-Patterns

### Anti-Pattern 1: Relying on JWT Claims Alone for Company Status / Suspension

**What people do:** Embed `company_status: 'approved'` inside Supabase Auth JWT via `custom_access_token_hook` and check only `auth.jwt() ->> 'company_status' = 'approved'` inside RLS policies.
**Why it's wrong:** JWTs remain valid until expiration (default 1 hour). When Central Admin suspends a fraudulent `Mineradora` or `Beneficiamento`, that company can keep minting fake certificates or initiating transfers for up to an hour.
**Do this instead:** Use JWT claims only for optimistic UI routing, and enforce live `companies.status = 'approved'` inside every `SECURITY DEFINER` RPC and `InitPlan`-wrapped DB helper function.

### Anti-Pattern 2: Allowing Direct Client `.from('certificates').insert/update` via PostgREST

**What people do:** Write permissive `INSERT`/`UPDATE` RLS policies on `certificates` and `transfers`, expecting Next.js client or Server Action code to sequence the multi-table updates.
**Why it's wrong:** Any authenticated user with the public `anon` key and their JWT can invoke Supabase PostgREST directly via `curl`, bypassing mass-balance checks, skipping `Beneficiamento`, modifying `initial_weight_kg`, or omitting `chain_events` audit rows.
**Do this instead:** Grant `authenticated` users `SELECT`-only RLS on operational tables and route **100% of writes** through `SECURITY DEFINER` PostgreSQL RPCs with `SET search_path = ''` and `REVOKE EXECUTE FROM PUBLIC, anon`.

### Anti-Pattern 3: Reading Parent Balance in TypeScript Before Splitting (Race Condition)

**What people do:** Fetch `parent.allocated_weight_kg` in a Next.js Server Action, check `remaining >= requested` in JS, then insert child rows and update the parent.
**Why it's wrong:** Two parallel requests from two operators (or a double-click retry) read the same stale `remaining` value simultaneously, allowing total allocated child stone to exceed 100% of the parent quarry block.
**Do this instead:** Execute the entire split inside one PL/pgSQL transaction starting with `SELECT ... FROM public.certificates WHERE id = p_parent_id FOR UPDATE`, backed by `CHECK (allocated_weight_kg + waste_weight_kg <= initial_weight_kg)`.

### Anti-Pattern 4: Uploading Raw 4K Smartphone Photos to Next.js Server Actions or Running Tesseract on Main Thread

**What people do:** Post raw `<input type="file">` 5–12 MB camera photos directly to a Next.js Server Action (hitting the 1 MB default limit or Vercel 4.5 MB limit) or invoke `tesseract.js` in a React event handler without a Web Worker or worker reuse.
**Why it's wrong:** Causes `413 Payload Too Large` errors on mobile networks, freezes browser UI during WASM compilation, and degrades OCR accuracy because 95% of the photo is distracting background rock/dirt.
**Do this instead:** Require client-side `<canvas>` cropping to the 1 cm edge overlay (`<= 1200px` wide, `< 300 KB`), send only the tight ROI crop to `/api/ocr` (Route Handler), and isolate any local `tesseract.js` fallback inside a singleton Web Worker with self-hosted `.traineddata.gz` and unmount cleanup.

### Anti-Pattern 5: Leaving Public `SECURITY DEFINER` Lookup/Claim RPCs Open to `anon`

**What people do:** Create `claim_certificate_public()` as `SECURITY DEFINER` in `public` schema without revoking default `PUBLIC` execution rights.
**Why it's wrong:** PostgreSQL grants `EXECUTE` to `PUBLIC` (including `anon`) by default, and Supabase exposes all `public` functions at `/rest/v1/rpc/*`. Attackers can bypass Next.js CAPTCHA/rate-limiting and bulk-enumerate or pre-claim every certificate in the database.
**Do this instead:** Run `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;` and invoke public lookup/claim RPCs solely through Next.js Route Handlers after Damm validation, Turnstile `siteverify`, and rate-limit enforcement.

---

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| **Supabase Auth & Postgres** | `@supabase/ssr` (`createServerClient` with `await cookies()`, `createBrowserClient`), `supabase.auth.getClaims()` in `src/proxy.ts`, `getUser()` in critical Server Actions | Keep `SUPABASE_SERVICE_ROLE_KEY` strictly inside `server-only` helpers (`admin.ts`, `/api/public/*`) |
| **Supabase Storage** | Server Action requests signed upload URL (`createSignedUploadUrl`) checked against `storage.objects` `INSERT` RLS; client uploads directly via `uploadToSignedUrl` | Avoids routing large evidence photos through Next.js serverless bodies; store private paths on `certificates`/`transfers` |
| **Google Cloud Vision API (`TEXT_DETECTION`)** | Server-side REST call (`POST https://vision.googleapis.com/v1/images:annotate`) or `@google-cloud/vision` inside `app/api/ocr/route.ts` | Suited to sparse scene text; API key/credentials remain server-only; empirical accuracy on rough 1 cm quartzite still requires photo spike |
| **Cloudflare Turnstile** | `@marsidev/react-turnstile` widget on `/verificar` + mandatory server verification against `https://challenges.cloudflare.com/turnstile/v0/siteverify` | Tokens expire in 300s and are single-use; prevents automated claiming/scraping |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| **Browser Camera/Canvas ↔ `/api/ocr`** | `multipart/form-data` or base64 JSON (`<= 300 KB` cropped ROI) | Client guarantees narrow edge crop & resize; server returns ranked digit candidates + Damm confidence without persisting lookup photo |
| **`/api/public/*` ↔ PostgreSQL** | Server-only `service_role` `.rpc()` calls | BFF validates Damm syntax + Turnstile + IP hash before calling restricted `SECURITY DEFINER` RPCs |
| **Company/Admin Server Actions ↔ PostgreSQL** | Session-authenticated `.rpc()` calls (`user JWT`) | Postgres inspects `(SELECT auth.uid())`, live `companies.status = 'approved'`, stage matrix, and row locks atomically |
| **SQL Schema ↔ TypeScript App** | `supabase gen types typescript --local` | Regenerate `src/types/database.types.ts` on every migration PR to catch RPC/column drift at compile time |

---

## Sources

- **Next.js 16 `proxy.ts` convention & App Router limits:** [Next.js proxy.ts Upgrade/Docs](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) & [Server Actions `bodySizeLimit`](https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions) (verified via search)
- **Supabase SSR (`@supabase/ssr`), `await cookies()`, `getClaims()` vs `getUser()`:** [Supabase Server-Side Auth for Next.js](https://supabase.com/docs/guides/auth/server-side/nextjs) (verified via search)
- **Supabase RLS Performance (`InitPlan`, `SECURITY DEFINER`, `SET search_path = ''`) & Advisors:** [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) & [Database Advisors](https://supabase.com/docs/guides/database/database-advisors) (verified via search)
- **Supabase RPC Privilege Hardening (`REVOKE EXECUTE FROM PUBLIC, anon`):** [Supabase Database Functions & Security](https://supabase.com/docs/guides/database/functions) (verified via search)
- **Supabase Storage Signed Upload URLs & `storage.objects` RLS:** [Supabase Storage Access Control](https://supabase.com/docs/guides/storage/security/access-control) (verified via search)
- **Supabase Migrations, TypeScript Generation & pgTAP Testing:** [Supabase Local Dev & pgTAP Testing](https://supabase.com/docs/guides/local-development/testing/pgtap) (verified via search)
- **PostgreSQL `WITH RECURSIVE` + `CYCLE` Clause & `SELECT ... FOR UPDATE`:** [PostgreSQL `WITH` Queries](https://www.postgresql.org/docs/current/queries-with.html) & [Explicit Locking](https://www.postgresql.org/docs/current/explicit-locking.html) (verified via search)
- **Damm Check Digit Algorithm (10×10 Quasigroup):** Damm, H. M. (2007), *Totally anti-symmetric quasigroups for all orders $n \neq 2, 6$*, Discrete Mathematics (`doi:10.1016/j.disc.2006.05.033`) (verified via project notes & algorithm table cross-check)
- **Cloudflare Turnstile Server-Side Validation (`siteverify`):** [Cloudflare Turnstile Server-side validation](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) (verified via search)
- **OCR Engine & Physical Marking Context:** [Google Cloud Vision `TEXT_DETECTION`](https://cloud.google.com/vision/docs/ocr), [Tesseract ImproveQuality](https://tesseract-ocr.github.io/tessdoc/ImproveQuality), and internal project exploration notes (`.planning/notes/pedras-sao-thome-traceability.md`, `.planning/research/questions.md` — real-world 1 cm quartzite OCR read rate explicitly preserved as **unresolved** pending photo testing)

---
*Architecture research for: Pedras de São Thomé Origin Certification & Production-Chain Traceability*
*Researched: 2026-11-25*
