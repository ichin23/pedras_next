# Phase 5: Public Provenance Verification, Camera OCR & Retroactive Warnings - Context

**Gathered:** 2026-11-25
**Status:** Ready for planning

<domain>
## Phase Boundary

Phase 5 delivers zero-login `pt-BR` public provenance lookup (`/verificar`, `/verificar/[code]`), rate-limited Next.js BFF Route Handlers (`/api/public/lookup`, `/api/ocr`) backed by a `service_role`-only PostgreSQL lookup RPC (`lookup_certificate_public`) with zero `anon` PostgREST table access, spike-selected camera 1:6 strip OCR (`StoneEdgeOcrCapture`) with mandatory 1-tap human confirmation across `/verificar` and receiving-dock `Confirmar Recebimento` (`CHAIN-05`), transparent skipped domestic stage badges (*"Venda direta nacional — etapas intermediárias não aplicáveis"*), and Central Admin company-level retroactive suspension warnings (`GOV-05`) surfaced publicly on un-delivered (`status <> 'claimed'`) lots (`VERIF-01`, `VERIF-02`, `VERIF-03`, `VERIF-04`, `CHAIN-05`, `GOV-05`).

</domain>

<decisions>
## Implementation Decisions

### `POST /api/ocr` Engine Selection (`VERIF-04`, `CHAIN-05`)
- Implement an **env-driven priority chain** (`OCR_PRIMARY_PROVIDER`, defaulting to `google-vision`) in server-only `src/lib/ocr/production.ts`: try the configured primary cloud provider first, automatically fall back to `gemini` (`gemini-3.5-flash-lite`) if the primary provider is unconfigured, errors, or yields no valid Damm candidate, and fall back to server preprocessed `tesseract` (`tesseract-node`) when cloud API keys (`GOOGLE_CLOUD_VISION_API_KEY`, `GEMINI_API_KEY`) are absent so the pipeline always remains testable and functional pending final physical quarry field capture (`01-BENCHMARK-REPORT.md` Section 2).
- Never auto-submit OCR results without explicit **1-tap user confirmation** alongside the cropped stone-edge strip (`< 300 KB` JPEG). Preserve `<input type="file" accept="image/*" capture="environment">` for iOS Safari, Android Chrome, and WhatsApp WebView. — **Reversibility:** costly — locks `/api/ocr` server contract and provider priority policy consumed by `/verificar` and receiving docks.

### Retroactive Suspension Warnings (`GOV-05`)
- Add `public_suspension_warning boolean NOT NULL DEFAULT false`, `public_suspension_warning_note text`, `public_suspension_warning_updated_at timestamptz`, and `public_suspension_warning_updated_by uuid` on `public.companies`.
- Provide `SECURITY DEFINER SET search_path = ''` RPC `public.admin_set_suspension_warning(p_company_id uuid, p_enabled boolean, p_note text DEFAULT NULL)` (callable exclusively by active `platform_admins`, requiring `companies.status = 'suspended'` when `p_enabled = true`) that appends immutable `chain_events` (`company_suspension_warning_enabled` / `company_suspension_warning_disabled`) without altering or deleting any historical records.
- Inside `lookup_certificate_public(p_code)`, whenever `v_cert.status <> 'claimed'`, inspect all companies linked via origin, issuer, current custodian, ancestor blocks, or confirmed transfers; include any suspended company where `status = 'suspended' AND public_suspension_warning = true` inside `retroactive_warnings`. — **Reversibility:** one-way — adds governance columns and public provenance contract used by Phase 6 PDF/claims.

### Public Lookup URLs & Skipped Stages (`VERIF-01`, `VERIF-02`, `VERIF-03`)
- Deliver both an interactive zero-login search landing page `/verificar` (`inputMode="numeric"`, instant `cdigit` Damm feedback, optional `StoneEdgeOcrCapture` toggle) AND a shareable `/verificar/[code]` dynamic route (Next.js 16 `await params`) rendering:
  - High-contrast authenticity status card displaying exact current custody stage context (never a misleading binary green checkmark if the lot is still digitally at `Mineradora` or `in_transit`),
  - High-visibility `GOV-05` retroactive suspension warning banner whenever active on un-delivered lots,
  - Origin `Mineradora` + parent-to-child ancestry lineage card,
  - Vertical custodial progression timeline showing verified participant steps and explicitly labeling intentionally skipped domestic stages (*"Venda direta nacional — etapas intermediárias não aplicáveis"*).

### Receiving-Dock OCR Matching (`CHAIN-05`)
- Integrate `StoneEdgeOcrCapture` as an **optional assisted check inside `Confirmar Recebimento`** on `/painel/transferir` (`CustodyTransferConsole.tsx`): an operator can photograph the 1 cm edge, confirm the digits in 1 tap, and see an instant green *"Código confere com a transferência"* match badge or red *"Divergência detectada"* mismatch banner with a 1-tap *"Recusar com este motivo"* button that opens `Recusar com Justificativa` pre-filled with the mismatch detail — while keeping manual visual **"Confirmar Recebimento"** available when lighting/camera fails.

### Decided autonomously
- [Zero `anon` Table Access] `lookup_certificate_public(p_code text)` runs as `STABLE SECURITY DEFINER SET search_path = ''` with `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;` invoked solely by `POST /api/public/lookup` (`createAdminSupabaseClient()`), returning sanitized provenance without user emails/UUIDs, `claim_token_hash`, or private notes (`GEMINI.md`).
- [BFF Rate Limiting & Damm Pre-Check] `@upstash/ratelimit` + `@upstash/redis` sliding-window IP limiter (`public_lookup`: `30 req/min`, `public_ocr`: `10 req/min`) with deterministic in-memory fallback when `UPSTASH_REDIS_REST_*` env vars are unset in dev/test, paired with in-memory Damm check BEFORE querying Postgres.
- [Shared Camera OCR Capture Component] Browser-only `StoneEdgeOcrCapture` (`<input accept="image/*" capture="environment">`, `react-image-crop` 1:6 crop, `cropStoneEdgeStrip` `< 300 KB` + WebKit bitmap/canvas purge, cropped preview, editable `inputMode="numeric"` code + live Damm feedback, mandatory **"Confirmar código lido"** tap).
- [Homepage Public Verification Entry] Surface **"Verificar Certificado"** (`/verificar`) prominently on `/` (`src/app/page.tsx`, open in `src/proxy.ts`) alongside the authenticated B2B portal cards.

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/lib/damm/damm.ts` (`isValidDamm`, `formatCertificateCode`, `normalizeCertificateDigits`, `getCertCodeLength`)
- `src/lib/ocr/crop.ts` (`cropStoneEdgeStrip`, `MAX_OCR_PAYLOAD_BYTES`, `ROI_ASPECT_RATIO`), `src/lib/ocr/types.ts`, `src/lib/ocr/registry.ts` (`getOcrProviders`, `createGoogleVisionProvider`, `createGeminiProvider`, `createTesseractNodeProvider`), `src/app/api/spike/ocr/route.ts`
- `src/lib/supabase/admin.ts` (`createAdminSupabaseClient()`), `src/proxy.ts`
- `src/app/admin/empresas/actions.ts`, `src/components/admin/AdminCompaniesConsole.tsx`, `src/lib/validation/governance.ts`
- `src/components/portal/CustodyTransferConsole.tsx`, `src/lib/validation/transfer.ts` (`describeSkippedStages`)

### Established Patterns
- `// @vitest-environment node` at line 1 of every non-DOM Vitest suite (`migrations`, `route`, `security`, `ocr`, `actions`, `validation`, `proxy`).
- `timeZone: 'America/Sao_Paulo'` pinned on every `Intl.DateTimeFormat('pt-BR', ...)`.
- Client components contain strictly zero `node:`, `server-only`, or `@/lib/supabase/server|admin` imports.
- `STABLE` PostgreSQL functions must NEVER contain `SET LOCAL`; use bounded `WHERE hops < 12` + `CYCLE id SET is_cycle USING path`.

</code_context>

<specifics>
## Specific Ideas

- On `/verificar` and `/verificar/[code]`, keep mobile daylight typography high-contrast (`text-stone-900` / `bg-stone-50`) so construction-site and showroom buyers can read provenance easily outdoors.
- Whenever intermediate stages between the origin/sawmill and current custody (`Importadora`, `Distribuidora`) were omitted cleanly in a valid forward route (e.g., `Beneficiamento → Loja`), render *"Venda direta nacional — etapas intermediárias não aplicáveis"* inline in the timeline so consumers understand direct domestic sales are authentic, not missing data (`VERIF-03`).

</specifics>

<deferred>
## Deferred Ideas

- Seller Delivery Claim PIN generation (`mark_ready_for_claim`), Cloudflare Turnstile `/api/public/claim`, `UNIQUE` `consumer_claims` lock, duplicate/cloning warning banner, and printable `pt-BR` PDF Origin Certificate (`CLAIM-01..04`) → **Phase 6**.
- Damm single-digit OCR repair suggestion chips (`OCR-V2-01`), public company registry (`DIR-01`), and lookup velocity geo anomaly alerts (`SEC-V2-01`) → **v2**.

</deferred>
