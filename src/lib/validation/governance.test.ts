// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  BRAZILIAN_UFS,
  CHAIN_EVENT_LABELS,
  COMPANY_ROLE_LABELS,
  COMPANY_ROLES,
  COMPANY_STATUS_LABELS,
  adminCompanySuspensionSchema,
  adminReviewCompanySchema,
  adminSuspensionWarningSchema,
  companyOnboardingSchema,
  signInSchema,
} from './governance';

const VALID_COMPANY_ID = '10000000-0000-4000-8000-000000000004';

function buildValidOnboardingPayload(overrides: Record<string, unknown> = {}) {
  return {
    legalName: '  Mineradora Serra Branca de São Thomé Ltda  ',
    tradeName: '  Mineradora Serra Branca  ',
    cnpj: '11.222.333/0001-81',
    stateUf: 'mg',
    municipality: '  São Thomé das Letras  ',
    desiredRole: 'mineradora',
    quarryRegistry: '  ANM-MG-830.114/2021  ',
    email: '  Contato@SerraBranca.com.br  ',
    password: 'PedraSegura!2026',
    confirmPassword: 'PedraSegura!2026',
    ...overrides,
  };
}

describe('Governance validation schemas and pt-BR labels', () => {
  it('exposes complete pt-BR role/status/event dictionaries and 27 Brazilian UFs', () => {
    expect(COMPANY_ROLES).toEqual([
      'mineradora',
      'beneficiamento',
      'importadora',
      'distribuidora',
      'loja',
    ]);
    expect(Object.keys(COMPANY_ROLE_LABELS)).toHaveLength(5);
    expect(Object.keys(COMPANY_STATUS_LABELS)).toEqual([
      'pending',
      'approved',
      'rejected',
      'suspended',
    ]);
    expect(CHAIN_EVENT_LABELS.company_onboarding_submitted).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_approved).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_rejected).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_suspended).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_reactivated).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_suspension_warning_enabled).toBeTruthy();
    expect(CHAIN_EVENT_LABELS.company_suspension_warning_disabled).toBeTruthy();
    expect(BRAZILIAN_UFS).toHaveLength(27);
    expect(BRAZILIAN_UFS).toContain('MG');
  });

  it('validates signInSchema and normalizes trimmed lowercase email', () => {
    const ok = signInSchema.safeParse({
      email: '  ADMIN@PedraSaoThome.local ',
      password: 'PedraDev!2026',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.email).toBe('admin@pedrasaothome.local');
    }

    const badEmail = signInSchema.safeParse({ email: 'invalido', password: '123' });
    expect(badEmail.success).toBe(false);

    const emptyPassword = signInSchema.safeParse({
      email: 'admin@pedrasaothome.local',
      password: '',
    });
    expect(emptyPassword.success).toBe(false);
  });

  it('normalizes CNPJ and uppercases UF in companyOnboardingSchema while rejecting invalid inputs', () => {
    const parsed = companyOnboardingSchema.safeParse(buildValidOnboardingPayload());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cnpj).toBe('11222333000181');
      expect(parsed.data.stateUf).toBe('MG');
      expect(parsed.data.legalName).toBe('Mineradora Serra Branca de São Thomé Ltda');
      expect(parsed.data.tradeName).toBe('Mineradora Serra Branca');
      expect(parsed.data.municipality).toBe('São Thomé das Letras');
      expect(parsed.data.quarryRegistry).toBe('ANM-MG-830.114/2021');
      expect(parsed.data.email).toBe('contato@serrabranca.com.br');
    }

    const blankRegistry = companyOnboardingSchema.safeParse(
      buildValidOnboardingPayload({ quarryRegistry: '   ' }),
    );
    expect(blankRegistry.success).toBe(true);
    if (blankRegistry.success) {
      expect(blankRegistry.data.quarryRegistry).toBeUndefined();
    }

    const badCnpj = companyOnboardingSchema.safeParse(
      buildValidOnboardingPayload({ cnpj: '11.222.333/0001-99' }),
    );
    expect(badCnpj.success).toBe(false);

    const mismatchedPassword = companyOnboardingSchema.safeParse(
      buildValidOnboardingPayload({ confirmPassword: 'OutraSenha!2026' }),
    );
    expect(mismatchedPassword.success).toBe(false);
    if (!mismatchedPassword.success) {
      expect(mismatchedPassword.error.issues[0]?.path).toContain('confirmPassword');
    }

    const invalidRole = companyOnboardingSchema.safeParse(
      buildValidOnboardingPayload({ desiredRole: 'consumidor_final' }),
    );
    expect(invalidRole.success).toBe(false);

    const invalidUf = companyOnboardingSchema.safeParse(
      buildValidOnboardingPayload({ stateUf: 'ZZ' }),
    );
    expect(invalidUf.success).toBe(false);
  });

  it('enforces assignedRole on approval and >=5-char trimmed reason on rejection in adminReviewCompanySchema', () => {
    const approveWithoutRole = adminReviewCompanySchema.safeParse({
      companyId: VALID_COMPANY_ID,
      decision: 'approve',
    });
    expect(approveWithoutRole.success).toBe(false);

    const approveWithRole = adminReviewCompanySchema.safeParse({
      companyId: VALID_COMPANY_ID,
      decision: 'approve',
      assignedRole: 'beneficiamento',
    });
    expect(approveWithRole.success).toBe(true);

    for (const badReason of [undefined, null, '', '     ', 'nao']) {
      const rejectInvalid = adminReviewCompanySchema.safeParse({
        companyId: VALID_COMPANY_ID,
        decision: 'reject',
        reason: badReason,
      });
      expect(rejectInvalid.success).toBe(false);
    }

    const rejectValid = adminReviewCompanySchema.safeParse({
      companyId: VALID_COMPANY_ID,
      decision: 'reject',
      reason: '  CNPJ incompatível com alvará apresentado.  ',
    });
    expect(rejectValid.success).toBe(true);
    if (rejectValid.success) {
      expect(rejectValid.data.reason).toBe('CNPJ incompatível com alvará apresentado.');
    }
  });

  it('enforces >=5-char trimmed reason on suspension and allows optional reason on reactivation', () => {
    for (const badReason of [undefined, null, '', '    ', 'curt']) {
      const suspendInvalid = adminCompanySuspensionSchema.safeParse({
        companyId: VALID_COMPANY_ID,
        action: 'suspend',
        reason: badReason,
      });
      expect(suspendInvalid.success).toBe(false);
    }

    const suspendValid = adminCompanySuspensionSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      action: 'suspend',
      reason: '  Divergência de estoque detectada em auditoria.  ',
    });
    expect(suspendValid.success).toBe(true);
    if (suspendValid.success) {
      expect(suspendValid.data.reason).toBe('Divergência de estoque detectada em auditoria.');
    }

    const reactivateWithoutReason = adminCompanySuspensionSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      action: 'reactivate',
    });
    expect(reactivateWithoutReason.success).toBe(true);

    const reactivateWithReason = adminCompanySuspensionSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      action: 'reactivate',
      reason: '  Pendência documental regularizada.  ',
    });
    expect(reactivateWithReason.success).toBe(true);
    if (reactivateWithReason.success) {
      expect(reactivateWithReason.data.reason).toBe('Pendência documental regularizada.');
    }
  });

  it('validates GOV-05 adminSuspensionWarningSchema requiring >=5-char trimmed note only when enabled', () => {
    const badUuid = adminSuspensionWarningSchema.safeParse({
      companyId: 'nao-e-uuid',
      enabled: true,
      note: 'Aviso válido com mais de cinco letras',
    });
    expect(badUuid.success).toBe(false);

    for (const badNote of [undefined, null, '', '    ', 'curt']) {
      const invalidEnable = adminSuspensionWarningSchema.safeParse({
        companyId: VALID_COMPANY_ID,
        enabled: true,
        note: badNote,
      });
      expect(invalidEnable.success).toBe(false);
    }

    const validEnable = adminSuspensionWarningSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      enabled: true,
      note: '  Lote sob inspeção documental na pedreira.  ',
    });
    expect(validEnable.success).toBe(true);
    if (validEnable.success) {
      expect(validEnable.data.note).toBe('Lote sob inspeção documental na pedreira.');
    }

    const validDisableEmpty = adminSuspensionWarningSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      enabled: false,
      note: '   ',
    });
    expect(validDisableEmpty.success).toBe(true);
    if (validDisableEmpty.success) {
      expect(validDisableEmpty.data.note).toBeNull();
    }

    const validDisableNote = adminSuspensionWarningSchema.safeParse({
      companyId: VALID_COMPANY_ID,
      enabled: false,
      note: '  Auditoria encerrada  ',
    });
    expect(validDisableNote.success).toBe(true);
    if (validDisableNote.success) {
      expect(validDisableNote.data.note).toBe('Auditoria encerrada');
    }
  });
});
