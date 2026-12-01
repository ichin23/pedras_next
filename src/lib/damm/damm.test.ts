import { afterEach, describe, expect, it } from 'vitest';
import { damm as cdigitDamm } from 'cdigit';
import {
  DEFAULT_CERT_CODE_LENGTH,
  appendDammCheckDigit,
  computeDammCheckDigit,
  extractDigitCandidates,
  formatCertificateCode,
  generateRandomDammCode,
  getCertCodeLength,
  isValidDamm,
  levenshteinDistance,
  normalizeCertificateDigits,
} from './damm';

const ORIGINAL_CERT_CODE_LENGTH = process.env.CERT_CODE_LENGTH;
const ORIGINAL_PUBLIC_CERT_CODE_LENGTH = process.env.NEXT_PUBLIC_CERT_CODE_LENGTH;

afterEach(() => {
  if (ORIGINAL_CERT_CODE_LENGTH === undefined) {
    delete process.env.CERT_CODE_LENGTH;
  } else {
    process.env.CERT_CODE_LENGTH = ORIGINAL_CERT_CODE_LENGTH;
  }

  if (ORIGINAL_PUBLIC_CERT_CODE_LENGTH === undefined) {
    delete process.env.NEXT_PUBLIC_CERT_CODE_LENGTH;
  } else {
    process.env.NEXT_PUBLIC_CERT_CODE_LENGTH = ORIGINAL_PUBLIC_CERT_CODE_LENGTH;
  }
});

describe('normalizeCertificateDigits', () => {
  it('strips hyphens, spaces, and stray OCR characters leaving only digits', () => {
    expect(normalizeCertificateDigits('123-456-789X 0')).toBe('1234567890');
    expect(normalizeCertificateDigits('  009.887/665-4\n')).toBe('0098876654');
    expect(normalizeCertificateDigits('sem-digitos')).toBe('');
  });
});

describe('getCertCodeLength', () => {
  it('defaults to 10 when no override or env var is set', () => {
    delete process.env.CERT_CODE_LENGTH;
    delete process.env.NEXT_PUBLIC_CERT_CODE_LENGTH;

    expect(DEFAULT_CERT_CODE_LENGTH).toBe(10);
    expect(getCertCodeLength()).toBe(10);
  });

  it('honors explicit override and env configuration including 12 digits', () => {
    process.env.CERT_CODE_LENGTH = '12';
    expect(getCertCodeLength()).toBe(12);
    expect(getCertCodeLength(10)).toBe(10);

    delete process.env.CERT_CODE_LENGTH;
    process.env.NEXT_PUBLIC_CERT_CODE_LENGTH = '12';
    expect(getCertCodeLength()).toBe(12);
  });

  it('rejects non-integers and lengths below 2', () => {
    expect(() => getCertCodeLength(1)).toThrow();
    expect(() => getCertCodeLength(0)).toThrow();
    expect(() => getCertCodeLength(-4)).toThrow();
    expect(() => getCertCodeLength(10.5)).toThrow();

    process.env.CERT_CODE_LENGTH = 'abc';
    expect(() => getCertCodeLength()).toThrow();

    process.env.CERT_CODE_LENGTH = '1';
    expect(() => getCertCodeLength()).toThrow();
  });
});

describe('computeDammCheckDigit and appendDammCheckDigit', () => {
  it('delegates to cdigit damm to produce a valid 10-digit certificate code', () => {
    const payload = '123456789';
    const expectedCode = cdigitDamm.generate(payload);
    const expectedCheckDigit = expectedCode.slice(-1);

    expect(computeDammCheckDigit(payload)).toBe(expectedCheckDigit);
    expect(appendDammCheckDigit(payload)).toBe(expectedCode);
    expect(expectedCode).toHaveLength(10);
    expect(isValidDamm(expectedCode)).toBe(true);
  });

  it('normalizes separators in payload and rejects empty payloads', () => {
    const clean = appendDammCheckDigit('123456789');
    expect(appendDammCheckDigit('123-456-789')).toBe(clean);
    expect(() => computeDammCheckDigit('---')).toThrow();
    expect(() => appendDammCheckDigit('')).toThrow();
  });
});

describe('isValidDamm', () => {
  it('detects 100% of single-digit substitutions and adjacent transpositions', () => {
    const baseCodes = [
      appendDammCheckDigit('123456789'),
      appendDammCheckDigit('000192837'),
      appendDammCheckDigit('987654321'),
      appendDammCheckDigit('504938271'),
    ];

    for (const code of baseCodes) {
      expect(isValidDamm(code)).toBe(true);

      // Single-digit substitution at every position
      for (let i = 0; i < code.length; i += 1) {
        const origDigit = code[i];
        for (let d = 0; d <= 9; d += 1) {
          const replacement = String(d);
          if (replacement === origDigit) continue;
          const mutated = code.slice(0, i) + replacement + code.slice(i + 1);
          expect(isValidDamm(mutated)).toBe(false);
        }
      }

      // Adjacent transposition at every adjacent differing pair
      for (let i = 0; i < code.length - 1; i += 1) {
        if (code[i] === code[i + 1]) continue;
        const transposed =
          code.slice(0, i) + code[i + 1] + code[i] + code.slice(i + 2);
        expect(isValidDamm(transposed)).toBe(false);
      }
    }
  });

  it('rejects codes whose normalized digit length does not match expectedLength', () => {
    const valid10 = appendDammCheckDigit('123456789');
    const valid12 = appendDammCheckDigit('12345678901');

    expect(isValidDamm(valid10, 10)).toBe(true);
    expect(isValidDamm(valid10, 12)).toBe(false);
    expect(isValidDamm(valid12, 12)).toBe(true);
    expect(isValidDamm(valid12, 10)).toBe(false);
    expect(isValidDamm(`${valid10.slice(0, 3)}-${valid10.slice(3, 6)}-${valid10.slice(6)}`, 10)).toBe(true);
    expect(isValidDamm('', 10)).toBe(false);
  });

  it('allows the temporary pre-stamped demo code 1306076350 while keeping length and neighbor checks strict', () => {
    expect(isValidDamm('1306076350', 10)).toBe(true);
    expect(isValidDamm('130-607-6350', 10)).toBe(true);
    expect(isValidDamm('1306076350', 12)).toBe(false);
    expect(isValidDamm('1306076351', 10)).toBe(false);
  });
});

describe('formatCertificateCode', () => {
  it('formats 10-digit codes as XXX-XXX-XXXX and 12-digit codes as XXXX-XXXX-XXXX', () => {
    expect(formatCertificateCode('1234567898')).toBe('123-456-7898');
    expect(formatCertificateCode('123456789012')).toBe('1234-5678-9012');
  });

  it('handles partial and non-standard lengths gracefully', () => {
    expect(formatCertificateCode('')).toBe('');
    expect(formatCertificateCode('123')).toBe('123');
    expect(formatCertificateCode('123456')).toBe('123-456');
    expect(formatCertificateCode('12345678')).toBe('123-456-78');
    expect(formatCertificateCode('123-456-789')).toBe('123-456-789');
  });
});

describe('generateRandomDammCode', () => {
  it('generates non-sequential CSPRNG Damm-valid numeric strings of exact requested length', () => {
    const generated10 = Array.from({ length: 40 }, () => generateRandomDammCode());
    for (const code of generated10) {
      expect(code).toMatch(/^\d{10}$/);
      expect(isValidDamm(code, 10)).toBe(true);
    }
    expect(new Set(generated10).size).toBeGreaterThan(35);

    const code12 = generateRandomDammCode(12);
    expect(code12).toMatch(/^\d{12}$/);
    expect(isValidDamm(code12, 12)).toBe(true);
  });
});

describe('extractDigitCandidates', () => {
  it('recovers exact tokens, noisy joined digits, and sliding windows without mutating invalid digits', () => {
    const valid = appendDammCheckDigit('482910375');
    const invalid = valid.slice(0, 9) + String((Number(valid[9]) + 1) % 10);
    const formattedValid = formatCertificateCode(valid);

    const exactMatches = extractDigitCandidates(`Pedra ${formattedValid} ok`, 10);
    expect(exactMatches[0]).toEqual({
      digits: valid,
      formatted: formattedValid,
      validDamm: true,
      source: 'exact-token',
    });

    const spaced = `${valid.slice(0, 3)} ${valid.slice(3, 6)} - ${valid.slice(6)}`;
    const joinedMatches = extractDigitCandidates(`Borda: ${spaced}`, 10);
    expect(joinedMatches.some((m) => m.digits === valid && m.validDamm)).toBe(true);

    const windowMatches = extractDigitCandidates(`ruido 99${valid}77`, 10);
    expect(windowMatches[0].digits).toBe(valid);
    expect(windowMatches[0].validDamm).toBe(true);

    // Invalid candidate comes after Damm-valid candidates and keeps exact invalid digits
    const ranked = extractDigitCandidates(`${invalid} ${valid}`, 10);
    const validIndex = ranked.findIndex((m) => m.digits === valid);
    const invalidIndex = ranked.findIndex((m) => m.digits === invalid);
    expect(ranked[0].digits).toBe(valid);
    expect(ranked[0].validDamm).toBe(true);
    expect(validIndex).toBe(0);
    expect(invalidIndex).toBeGreaterThan(validIndex);
    expect(ranked[invalidIndex].validDamm).toBe(false);
  });

  it('deduplicates repeated matches and bounds excessive sliding-window output', () => {
    const valid = appendDammCheckDigit('718293045');
    const repeated = extractDigitCandidates(`${valid} ${formatCertificateCode(valid)}`, 10);
    expect(repeated.filter((m) => m.digits === valid)).toHaveLength(1);

    const noisyLong = `${'1234567890'.repeat(10)}${valid}`;
    const bounded = extractDigitCandidates(noisyLong, 10);
    expect(bounded.length).toBeLessThanOrEqual(25);
    expect(bounded.some((m) => m.digits === valid && m.validDamm)).toBe(true);
    expect(bounded[0].validDamm).toBe(true);

    const exactWithLongNoise = extractDigitCandidates(`${'1234567890'.repeat(10)} ${valid}`, 10);
    expect(exactWithLongNoise.length).toBeLessThanOrEqual(25);
    expect(exactWithLongNoise[0].digits).toBe(valid);
    expect(exactWithLongNoise[0].source).toBe('exact-token');
  });
});

describe('levenshteinDistance', () => {
  it('computes exact edit distances for matches, single edits, and multi-edits', () => {
    expect(levenshteinDistance('1234567898', '1234567898')).toBe(0);
    expect(levenshteinDistance('1234567898', '1234567890')).toBe(1); // substitution
    expect(levenshteinDistance('1234567898', '123456788')).toBe(1); // deletion
    expect(levenshteinDistance('1234567898', '12345067898')).toBe(1); // insertion
    expect(levenshteinDistance('', '1234')).toBe(4);
    expect(levenshteinDistance('1234', '')).toBe(4);
    expect(levenshteinDistance('123456', '132465')).toBe(4);
  });
});
