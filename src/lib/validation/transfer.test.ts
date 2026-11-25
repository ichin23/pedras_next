// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TRANSFER_STATUS_LABELS,
  cancelTransferSchema,
  confirmTransferSchema,
  initiateTransferSchema,
  rejectTransferSchema,
} from './transfer';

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
});
