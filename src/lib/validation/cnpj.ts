import { z } from 'zod';

const FIRST_WEIGHTS = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;
const SECOND_WEIGHTS = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] as const;

function calculateMod11Digit(digits: string, weights: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    sum += (digits.charCodeAt(i) - 48) * weights[i];
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/**
 * Strips all non-numeric characters from a CNPJ input string.
 */
export function normalizeCnpj(input: string): string {
  return input.replace(/\D/g, '');
}

/**
 * Validates a Brazilian CNPJ using exact mod-11 check digits while rejecting
 * uniform repeated-digit sequences (00000000000000..99999999999999).
 */
export function isValidCnpj(input: string): boolean {
  const digits = normalizeCnpj(input);
  if (!/^\d{14}$/.test(digits)) {
    return false;
  }
  if (/^(\d)\1{13}$/.test(digits)) {
    return false;
  }

  const firstDigit = calculateMod11Digit(digits, FIRST_WEIGHTS);
  if (digits.charCodeAt(12) - 48 !== firstDigit) {
    return false;
  }

  const secondDigit = calculateMod11Digit(digits, SECOND_WEIGHTS);
  return digits.charCodeAt(13) - 48 === secondDigit;
}

/**
 * Formats a full or partial CNPJ progressively into XX.XXX.XXX/XXXX-XX.
 */
export function formatCnpj(input: string): string {
  const digits = normalizeCnpj(input).slice(0, 14);
  if (digits.length === 0) {
    return '';
  }
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 5) {
    return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  }
  if (digits.length <= 8) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  }
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

/**
 * Zod schema normalizing punctuated CNPJ strings to 14 clean digits after mod-11 verification.
 */
export const cnpjSchema = z
  .string()
  .trim()
  .transform((value) => normalizeCnpj(value))
  .refine((digits) => digits.length === 14, {
    message: 'Informe um CNPJ válido com 14 dígitos.',
  })
  .refine((digits) => isValidCnpj(digits), {
    message: 'CNPJ inválido. Verifique os dígitos informados.',
  });
