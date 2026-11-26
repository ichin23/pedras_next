// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TRANSFER_STATUS_LABELS,
  canRoleInitiateTransfers,
  canRoleReceiveTransfers,
  cancelTransferSchema,
  confirmTransferSchema,
  describeSkippedStages,
  getAllowedTargetRoles,
  initiateTransferSchema,
  isCertificateEligibleForOutboundTransfer,
  rejectTransferSchema,
} from './transfer';
import type { CompanyRole, Database } from '@/types/database.types';

const VALID_CERT_ID = '30000000-0000-4000-8000-000000000001';
const VALID_COMPANY_ID = '10000000-0000-4000-8000-000000000002';
const VALID_TRANSFER_ID = '40000000-0000-4000-8000-000000000003';
const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000004';

describe('Transfer validation schemas and labels (src/lib/validation/transfer.ts)', () => {
  it('stays isomorphic with zero server-only or Node built-in imports', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/validation/transfer.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toContain('@/lib/supabase/server');
    expect(source).not.toContain('@/lib/supabase/admin');
  });

  it('exposes complete pt-BR TRANSFER_STATUS_LABELS dictionary', () => {
    expect(Object.keys(TRANSFER_STATUS_LABELS).sort()).toEqual([
      'accepted',
      'cancelled',
      'pending',
      'rejected',
    ]);
    for (const label of Object.values(TRANSFER_STATUS_LABELS)) {
      expect(label.trim().length).toBeGreaterThan(2);
    }
  });

  it('validates initiateTransferSchema and normalizes blank notes to null', () => {
    const withNotes = initiateTransferSchema.safeParse({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_COMPANY_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
      notes: '  Carga despachada no caminhão placa ABC-1234.  ',
    });
    expect(withNotes.success).toBe(true);
    if (withNotes.success) {
      expect(withNotes.data).toEqual({
        certificateId: VALID_CERT_ID,
        toCompanyId: VALID_COMPANY_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
        notes: 'Carga despachada no caminhão placa ABC-1234.',
      });
    }

    const withBlankNotes = initiateTransferSchema.safeParse({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_COMPANY_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
      notes: '   ',
    });
    expect(withBlankNotes.success).toBe(true);
    if (withBlankNotes.success) {
      expect(withBlankNotes.data.notes).toBeNull();
    }

    const withoutNotes = initiateTransferSchema.safeParse({
      certificateId: VALID_CERT_ID,
      toCompanyId: VALID_COMPANY_ID,
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(withoutNotes.success).toBe(true);
    if (withoutNotes.success) {
      expect(withoutNotes.data.notes).toBeNull();
    }
  });

  it('validates cancelTransferSchema and confirmTransferSchema and rejects invalid UUIDs', () => {
    expect(
      cancelTransferSchema.safeParse({
        transferId: VALID_TRANSFER_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(true);

    expect(
      confirmTransferSchema.safeParse({
        transferId: VALID_TRANSFER_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(true);

    expect(
      initiateTransferSchema.safeParse({
        certificateId: 'invalido',
        toCompanyId: VALID_COMPANY_ID,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(false);

    expect(
      initiateTransferSchema.safeParse({
        certificateId: VALID_CERT_ID,
        toCompanyId: 'invalido',
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(false);

    expect(
      cancelTransferSchema.safeParse({
        transferId: 'invalido',
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(false);

    expect(
      confirmTransferSchema.safeParse({
        transferId: VALID_TRANSFER_ID,
        idempotencyKey: 'invalido',
      }).success,
    ).toBe(false);
  });

  it('enforces mandatory >= 5-char trimmed rejection reason in rejectTransferSchema', () => {
    for (const badReason of [undefined, null, '', '     ', 'nao', 'ab  ', 'x'.repeat(501)]) {
      const invalid = rejectTransferSchema.safeParse({
        transferId: VALID_TRANSFER_ID,
        reason: badReason,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      });
      expect(invalid.success).toBe(false);
    }

    const valid = rejectTransferSchema.safeParse({
      transferId: VALID_TRANSFER_ID,
      reason: '  Código carimbado ilegível e divergência de peso na balança.  ',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toEqual({
        transferId: VALID_TRANSFER_ID,
        reason: 'Código carimbado ilegível e divergência de peso na balança.',
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      });
    }
  });

  it('returns fresh mutable CompanyRole[] arrays from getAllowedTargetRoles and computes role transfer capabilities', () => {
    expect(getAllowedTargetRoles('mineradora')).toEqual(['beneficiamento']);
    expect(getAllowedTargetRoles('beneficiamento')).toEqual([
      'importadora',
      'distribuidora',
      'loja',
    ]);
    expect(getAllowedTargetRoles('importadora')).toEqual(['distribuidora', 'loja']);
    expect(getAllowedTargetRoles('distribuidora')).toEqual(['loja']);
    expect(getAllowedTargetRoles('loja')).toEqual([]);

    // Ensure returned arrays are fresh mutable arrays compatible with list_approved_counterparties Args['p_roles']
    const rolesForRpc: Database['public']['Functions']['list_approved_counterparties']['Args']['p_roles'] =
      getAllowedTargetRoles('beneficiamento');
    expect(Array.isArray(rolesForRpc)).toBe(true);
    expect(Object.isFrozen(rolesForRpc)).toBe(false);
    rolesForRpc!.push('mineradora');
    expect(getAllowedTargetRoles('beneficiamento')).toEqual([
      'importadora',
      'distribuidora',
      'loja',
    ]);

    const allRoles: CompanyRole[] = [
      'mineradora',
      'beneficiamento',
      'importadora',
      'distribuidora',
      'loja',
    ];
    expect(allRoles.map((r) => [r, canRoleInitiateTransfers(r)])).toEqual([
      ['mineradora', true],
      ['beneficiamento', true],
      ['importadora', true],
      ['distribuidora', true],
      ['loja', false],
    ]);
    expect(allRoles.map((r) => [r, canRoleReceiveTransfers(r)])).toEqual([
      ['mineradora', false],
      ['beneficiamento', true],
      ['importadora', true],
      ['distribuidora', true],
      ['loja', true],
    ]);
  });

  it('evaluates outbound transfer eligibility enforcing Beneficiamento raw-block split rule', () => {
    expect(
      isCertificateEligibleForOutboundTransfer(
        {
          current_custodian_company_id: VALID_COMPANY_ID,
          current_stage: 'mineradora',
          status: 'active',
          depth: 0,
          parent_id: null,
        },
        VALID_COMPANY_ID,
      ),
    ).toBe(true);

    // Wrong custodian is blocked
    expect(
      isCertificateEligibleForOutboundTransfer(
        {
          current_custodian_company_id: VALID_COMPANY_ID,
          current_stage: 'mineradora',
          status: 'active',
          depth: 0,
          parent_id: null,
        },
        '99999999-0000-4000-8000-000000000099',
      ),
    ).toBe(false);

    // Beneficiamento unsplit raw block (depth=0, parent_id=null) is blocked
    expect(
      isCertificateEligibleForOutboundTransfer(
        {
          current_custodian_company_id: VALID_COMPANY_ID,
          current_stage: 'beneficiamento',
          status: 'active',
          depth: 0,
          parent_id: null,
        },
        VALID_COMPANY_ID,
      ),
    ).toBe(false);

    // Non-active statuses are blocked even for child certificates
    for (const badStatus of [
      'partially_split',
      'split_exhausted',
      'in_transit',
      'ready_for_claim',
      'claimed',
      'revoked',
    ] as const) {
      expect(
        isCertificateEligibleForOutboundTransfer(
          {
            current_custodian_company_id: VALID_COMPANY_ID,
            current_stage: 'beneficiamento',
            status: badStatus,
            depth: 1,
            parent_id: VALID_CERT_ID,
          },
          VALID_COMPANY_ID,
        ),
      ).toBe(false);
    }

    // Beneficiamento, Importadora, and Distribuidora active child lots are allowed
    for (const stage of ['beneficiamento', 'importadora', 'distribuidora'] as const) {
      expect(
        isCertificateEligibleForOutboundTransfer(
          {
            current_custodian_company_id: VALID_COMPANY_ID,
            current_stage: stage,
            status: 'active',
            depth: 1,
            parent_id: VALID_CERT_ID,
          },
          VALID_COMPANY_ID,
        ),
      ).toBe(true);
    }

    // Loja is terminal B2B stage (no outbound B2B transfer)
    expect(
      isCertificateEligibleForOutboundTransfer(
        {
          current_custodian_company_id: VALID_COMPANY_ID,
          current_stage: 'loja',
          status: 'active',
          depth: 1,
          parent_id: VALID_CERT_ID,
        },
        VALID_COMPANY_ID,
      ),
    ).toBe(false);
  });

  it('describes skipped intermediate stages for direct routing and returns label: null for adjacent hops', () => {
    const skipImportadora = describeSkippedStages('beneficiamento', 'distribuidora');
    expect(skipImportadora.skippedStages).toEqual(['importadora']);
    expect(skipImportadora.label).toContain('Importadora');

    const skipTwo = describeSkippedStages('beneficiamento', 'loja');
    expect(skipTwo.skippedStages).toEqual(['importadora', 'distribuidora']);
    expect(skipTwo.label).toContain('Importadora');
    expect(skipTwo.label).toContain('Distribuidora');

    const skipDistribuidora = describeSkippedStages('importadora', 'loja');
    expect(skipDistribuidora.skippedStages).toEqual(['distribuidora']);
    expect(skipDistribuidora.label).toContain('Distribuidora');

    for (const [from, to] of [
      ['mineradora', 'beneficiamento'],
      ['beneficiamento', 'importadora'],
      ['importadora', 'distribuidora'],
      ['distribuidora', 'loja'],
    ] as const) {
      expect(describeSkippedStages(from, to)).toEqual({
        skippedStages: [],
        label: null,
      });
    }
  });
});
