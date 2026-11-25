// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cnpjSchema, formatCnpj, isValidCnpj, normalizeCnpj } from './cnpj';

describe('CNPJ normalization, validation, formatting, and schema', () => {
  it('strips non-numeric characters in normalizeCnpj', () => {
    expect(normalizeCnpj('11.222.333/0001-81')).toBe('11222333000181');
    expect(normalizeCnpj(' 12.345.678/0001-95 ')).toBe('12345678000195');
    expect(normalizeCnpj('abc45-997.418/0001-53xyz')).toBe('45997418000153');
    expect(normalizeCnpj('')).toBe('');
  });

  it('validates real Brazilian mod-11 CNPJs (raw and punctuated)', () => {
    expect(isValidCnpj('11222333000181')).toBe(true);
    expect(isValidCnpj('12345678000195')).toBe(true);
    expect(isValidCnpj('45997418000153')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('12.345.678/0001-95')).toBe(true);
    expect(isValidCnpj('45.997.418/0001-53')).toBe(true);
  });

  it('rejects check-digit mutations, repeated digits, and invalid lengths', () => {
    // Check digit 1 and 2 mutations
    expect(isValidCnpj('11222333000191')).toBe(false);
    expect(isValidCnpj('11222333000182')).toBe(false);
    expect(isValidCnpj('12345678000196')).toBe(false);
    expect(isValidCnpj('45997418000143')).toBe(false);

    // Repeated identical digits (including ones that pass naive mod-11 like 00000000000000)
    for (let d = 0; d <= 9; d += 1) {
      expect(isValidCnpj(String(d).repeat(14))).toBe(false);
    }

    // Wrong length or empty
    expect(isValidCnpj('')).toBe(false);
    expect(isValidCnpj('1122233300018')).toBe(false);
    expect(isValidCnpj('112223330001810')).toBe(false);
    expect(isValidCnpj('sem-numeros')).toBe(false);
  });

  it('formats full and partial CNPJs cleanly into XX.XXX.XXX/XXXX-XX', () => {
    expect(formatCnpj('')).toBe('');
    expect(formatCnpj('11')).toBe('11');
    expect(formatCnpj('11222')).toBe('11.222');
    expect(formatCnpj('11222333')).toBe('11.222.333');
    expect(formatCnpj('112223330001')).toBe('11.222.333/0001');
    expect(formatCnpj('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatCnpj('11222333000181999')).toBe('11.222.333/0001-81');
  });

  it('normalizes valid input to 14 digits in cnpjSchema and rejects invalid CNPJs', () => {
    const valid = cnpjSchema.safeParse('  11.222.333/0001-81  ');
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toBe('11222333000181');
    }

    const wrongLength = cnpjSchema.safeParse('11.222.333/0001');
    expect(wrongLength.success).toBe(false);

    const invalidCheckDigit = cnpjSchema.safeParse('11.222.333/0001-89');
    expect(invalidCheckDigit.success).toBe(false);

    const repeated = cnpjSchema.safeParse('00.000.000/0000-00');
    expect(repeated.success).toBe(false);
  });
});
