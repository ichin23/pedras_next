# Phase 5 Plan 02 Summary: DB Types, Isomorphic Lookup Contract, Rate Limiter, Production OCR & BFF Endpoints

**Completed:** 2026-11-26
**Plan:** `.planning/phases/05-public-verify-ocr/05-02-PLAN.md`
**Status:** Complete

## What Was Done
- **Database Types & Admin Fixtures:** Extended `src/types/database.types.ts` with `public_suspension_warning*` columns on `companies` and typed `admin_set_suspension_warning` + `lookup_certificate_public` RPC signatures, updated `SAMPLE_COMPANIES` in `src/components/admin/AdminCompaniesConsole.test.tsx`, and documented `OCR_PRIMARY_PROVIDER`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` in `.env.example`.
- **Isomorphic Public Lookup Contract (`src/lib/validation/public-lookup.ts`):** Exported `SKIPPED_DOMESTIC_STAGE_BADGE`, `PublicLookupResult` and node interfaces, `publicLookupRequestSchema`, `parsePublicLookupCode`, `formatSkippedStagesSummary`, and `parsePublicLookupRpcPayload` with zero server/Node imports.
- **Server-Only Rate Limiter (`src/lib/security/rate-limit.ts`):** Implemented `@upstash/ratelimit` (`Ratelimit.slidingWindow`) + `@upstash/redis` throttling (`30/1m` lookup, `10/1m` OCR) with a bounded 5,000-key in-memory sliding-window fallback, `extractClientIp`, and `resetInMemoryRateLimitForTest`.
- **Server-Only Production OCR Priority (`src/lib/ocr/production.ts`):** Implemented `getProductionOcrProviderOrder` (`OCR_PRIMARY_PROVIDER` defaulting `google-vision -> gemini -> tesseract`) and `runProductionOcr`, skipping unconfigured cloud adapters, falling back on error or invalid Damm without mutating digits, and always returning `requiresUserConfirmation: true`.
- **BFF Endpoints:** Implemented `POST /api/public/lookup` (`429` + `Retry-After`, in-memory Damm pre-check `400` before touching Supabase, `service_role` `lookup_certificate_public` `200`/`404`/`503`, `Cache-Control: no-store`) and `POST /api/ocr` (`429`, `415` MIME, `413` > 300 KB, `runProductionOcr`, `requiresUserConfirmation: true`, `Cache-Control: no-store`).

## Verification
- `npx vitest run src/lib/security/rate-limit.test.ts src/lib/ocr/production.test.ts src/app/api/public/lookup/route.test.ts src/app/api/ocr/route.test.ts`: 4 files, 17 tests passed.
- `npm test`: 30 test files, 183 tests passed.
- `npm run typecheck && npm run lint`: exited 0.
