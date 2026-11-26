# Phase 5 Plan 04 Summary: GOV-05 Admin Warning Controls & CHAIN-05 Receiving-Dock OCR Matching

**Completed:** 2026-11-26
**Plan:** `.planning/phases/05-public-verify-ocr/05-04-PLAN.md`
**Status:** Complete

## What Was Done
- **`GOV-05` Validation & Central Admin Action:** Added `company_suspension_warning_enabled` / `company_suspension_warning_disabled` labels and `adminSuspensionWarningSchema` (`>= 5` trimmed chars required when `enabled === true`) in `src/lib/validation/governance.ts`, and implemented `toggleSuspensionWarningAction` in `src/app/admin/empresas/actions.ts` gated by `requirePlatformAdmin({ redirectOnDenied: false })`, calling `admin_set_suspension_warning`, mapping `42501`/`P0002`/`P0001`/`22023` errors, and revalidating `/admin/empresas`, `/painel`, and `/verificar`.
- **Admin Warning Console UI (`src/components/admin/AdminCompaniesConsole.tsx`):** Added active retroactive warning badge + note display (`"Alerta público ativo em lotes não entregues"`), 1-click `"Desativar alerta público"`, `"Ativar alerta público"` modal with `>= 5`-char validation, and `Aviso público:` metadata summary in `chain_events`.
- **Receiving-Dock OCR Matching (`src/components/portal/CustodyTransferConsole.tsx`):** Integrated collapsible `"Conferir carimbo 1 cm por foto (OCR)"` (`<StoneEdgeOcrCapture mode="receive_match" expectedCode={...} />`) inside `Recebimentos Pendentes`, displaying green match (`"Código confere com a transferência recebida"`) or red mismatch (`"Divergência detectada entre o carimbo lido e o certificado"`) + 1-tap `"Recusar com este motivo"` pre-filling `Recusar com Justificativa`, while keeping manual confirmation/rejection always usable.

## Verification
- `npx vitest run src/lib/validation/governance.test.ts src/app/admin/empresas/actions.test.ts src/components/admin/AdminCompaniesConsole.test.tsx src/components/portal/CustodyTransferConsole.test.tsx`: 4 files, 28 tests passed.
- `npm test`: 32 test files, 198 tests passed.
- `npm run typecheck && npm run lint && npm run build`: exited 0 with `.next/BUILD_ID` generated.
