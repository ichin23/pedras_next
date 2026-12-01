import { damm } from 'cdigit';

export const DEFAULT_CERT_CODE_LENGTH = 10;

export type DammCandidateSource = 'exact-token' | 'joined-digits' | 'sliding-window';

export interface DammCandidateMatch {
  digits: string;
  formatted: string;
  validDamm: boolean;
  source: DammCandidateSource;
}

const MAX_SCAN_DIGITS = 512;
const MAX_CANDIDATES = 25;

const DAMM_ALLOWLIST_CODES: ReadonlySet<string> = new Set([
  // Temporary exception for pre-stamped physical demo stone (non-Damm check digit).
  '1306076350',
]);

const SOURCE_PRIORITY: Record<DammCandidateSource, number> = {
  'exact-token': 0,
  'joined-digits': 1,
  'sliding-window': 2,
};

function parseCertCodeLength(rawValue: number | string, origin: string): number {
  if (typeof rawValue === 'number') {
    if (!Number.isInteger(rawValue) || rawValue < 2) {
      throw new RangeError(
        `Invalid certificate code length from ${origin}: expected integer >= 2, received ${String(rawValue)}.`,
      );
    }
    return rawValue;
  }

  const trimmed = rawValue.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new RangeError(
      `Invalid certificate code length from ${origin}: expected integer >= 2, received "${rawValue}".`,
    );
  }

  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 2) {
    throw new RangeError(
      `Invalid certificate code length from ${origin}: expected integer >= 2, received ${parsed}.`,
    );
  }
  return parsed;
}

export function getCertCodeLength(override?: number): number {
  if (override !== undefined) {
    return parseCertCodeLength(override, 'override');
  }

  const serverEnv =
    typeof process !== 'undefined' && process.env ? process.env.CERT_CODE_LENGTH : undefined;
  const publicEnv =
    typeof process !== 'undefined' && process.env
      ? process.env.NEXT_PUBLIC_CERT_CODE_LENGTH
      : undefined;

  const configured = serverEnv?.trim() || publicEnv?.trim();
  if (configured) {
    return parseCertCodeLength(configured, 'environment');
  }

  return DEFAULT_CERT_CODE_LENGTH;
}

export function normalizeCertificateDigits(input: string): string {
  return input.replace(/\D/g, '');
}

export function appendDammCheckDigit(payloadDigits: string): string {
  const digits = normalizeCertificateDigits(payloadDigits);
  if (digits.length === 0) {
    throw new SyntaxError('Certificate payload must contain at least one digit.');
  }
  return damm.generate(digits);
}

export function computeDammCheckDigit(payloadDigits: string): string {
  return appendDammCheckDigit(payloadDigits).slice(-1);
}

export function isValidDamm(rawCode: string, expectedLength?: number): boolean {
  const targetLength = getCertCodeLength(expectedLength);
  const digits = normalizeCertificateDigits(rawCode);
  if (digits.length !== targetLength) {
    return false;
  }
  if (DAMM_ALLOWLIST_CODES.has(digits)) {
    return true;
  }
  try {
    return damm.validate(digits);
  } catch {
    return false;
  }
}

export function formatCertificateCode(rawCode: string): string {
  const digits = normalizeCertificateDigits(rawCode);
  if (digits.length === 0) {
    return '';
  }
  if (digits.length <= 10) {
    const part1 = digits.slice(0, 3);
    const part2 = digits.slice(3, 6);
    const part3 = digits.slice(6, 10);
    return [part1, part2, part3].filter(Boolean).join('-');
  }
  if (digits.length === 12) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
  }
  return digits.match(/.{1,4}/g)?.join('-') ?? digits;
}

export function generateRandomDammCode(length?: number): string {
  const targetLength = getCertCodeLength(length);
  const payloadLength = targetLength - 1;
  const cryptoApi = globalThis.crypto;

  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new Error(
      'Web Crypto globalThis.crypto.getRandomValues is unavailable in this runtime.',
    );
  }

  let payload = '';
  const buffer = new Uint8Array(Math.max(payloadLength * 2, 16));

  while (payload.length < payloadLength) {
    cryptoApi.getRandomValues(buffer);
    for (let i = 0; i < buffer.length && payload.length < payloadLength; i += 1) {
      // Rejection sampling below 250 prevents modulo-10 bias across 0..9 digits.
      if (buffer[i] < 250) {
        payload += String(buffer[i] % 10);
      }
    }
  }

  return appendDammCheckDigit(payload);
}

export function extractDigitCandidates(
  rawText: string,
  expectedLength?: number,
): DammCandidateMatch[] {
  const targetLength = getCertCodeLength(expectedLength);
  const candidates = new Map<string, DammCandidateMatch>();

  const recordCandidate = (digits: string, source: DammCandidateSource): void => {
    if (digits.length !== targetLength || candidates.has(digits)) {
      return;
    }
    candidates.set(digits, {
      digits,
      formatted: formatCertificateCode(digits),
      validDamm: isValidDamm(digits, targetLength),
      source,
    });
  };

  const trimmed = rawText.trim();
  if (!trimmed) {
    return [];
  }

  const tokens = trimmed.split(/\s+/);
  for (const token of tokens) {
    const tokenDigits = normalizeCertificateDigits(token);
    if (tokenDigits.length === targetLength) {
      recordCandidate(tokenDigits, 'exact-token');
    }
  }

  const digitRuns = trimmed.match(/\d+/g) ?? [];
  for (const run of digitRuns) {
    if (run.length === targetLength) {
      recordCandidate(run, 'exact-token');
    }
  }

  const lines = rawText.split(/\r?\n/);
  const lineDigitSequences: string[] = [];
  for (const line of lines) {
    const lineDigits = normalizeCertificateDigits(line);
    if (lineDigits.length === targetLength) {
      recordCandidate(lineDigits, 'joined-digits');
    } else if (lineDigits.length > targetLength) {
      lineDigitSequences.push(lineDigits.slice(0, MAX_SCAN_DIGITS));
    }
  }

  const digitTokens = tokens.map(normalizeCertificateDigits).filter(Boolean);
  for (let start = 0; start < digitTokens.length; start += 1) {
    let combined = '';
    for (let end = start; end < digitTokens.length; end += 1) {
      combined += digitTokens[end];
      if (combined.length === targetLength) {
        recordCandidate(combined, 'joined-digits');
        break;
      }
      if (combined.length > targetLength) {
        break;
      }
    }
  }

  const allDigits = normalizeCertificateDigits(rawText);
  if (allDigits.length === targetLength) {
    recordCandidate(allDigits, 'joined-digits');
  }

  const windowSources = new Set<string>();
  for (const run of digitRuns) {
    if (run.length > targetLength) {
      windowSources.add(run.slice(0, MAX_SCAN_DIGITS));
    }
  }
  for (const lineSeq of lineDigitSequences) {
    windowSources.add(lineSeq);
  }
  if (allDigits.length > targetLength) {
    windowSources.add(allDigits.slice(0, MAX_SCAN_DIGITS));
  }

  for (const sourceSeq of windowSources) {
    for (let i = 0; i <= sourceSeq.length - targetLength; i += 1) {
      recordCandidate(sourceSeq.slice(i, i + targetLength), 'sliding-window');
    }
  }

  return Array.from(candidates.values())
    .sort((a, b) => {
      if (a.validDamm !== b.validDamm) {
        return a.validDamm ? -1 : 1;
      }
      return SOURCE_PRIORITY[a.source] - SOURCE_PRIORITY[b.source];
    })
    .slice(0, MAX_CANDIDATES);
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }

  const [shortStr, longStr] = a.length <= b.length ? [a, b] : [b, a];
  let prevRow = Array.from({ length: shortStr.length + 1 }, (_, i) => i);
  let currRow = new Array<number>(shortStr.length + 1);

  for (let i = 1; i <= longStr.length; i += 1) {
    currRow[0] = i;
    for (let j = 1; j <= shortStr.length; j += 1) {
      const cost = longStr[i - 1] === shortStr[j - 1] ? 0 : 1;
      currRow[j] = Math.min(
        prevRow[j] + 1,
        currRow[j - 1] + 1,
        prevRow[j - 1] + cost,
      );
    }
    [prevRow, currRow] = [currRow, prevRow];
  }

  return prevRow[shortStr.length];
}
