// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { damm as cdigitDamm } from 'cdigit';
import { describe, expect, it } from 'vitest';
import { isValidCnpj } from '@/lib/validation/cnpj';

const ROOT_DIR = process.cwd();

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

function parseSqlDammMatrix(sql: string): number[][] {
  const arrayMatches = Array.from(sql.matchAll(/ARRAY\[([0-9,\s]+)\]/g)).slice(0, 10);
  const rows = arrayMatches.map((match) =>
    match[1]
      .split(',')
      .map((cell) => Number(cell.trim())),
  );

  if (rows.length !== 10 || rows.some((row) => row.length !== 10)) {
    throw new Error(`Expected 10x10 Damm matrix, got ${rows.length} rows`);
  }

  return rows;
}

function computeSqlDammCheckDigit(matrix: number[][], payload: string): string {
  let interim = 0;
  for (let i = 0; i < payload.length; i += 1) {
    const digit = payload.charCodeAt(i) - 48;
    interim = matrix[interim][digit];
  }
  return String(interim);
}

const FEISTEL_KEYS = [314159n, 271828n, 161803n, 141421n] as const;

function simulateCycleWalkingFeistelDamm(seqIndex: number, length: 10 | 12): string {
  const payloadLen = length === 10 ? 9 : 11;
  const domain = length === 10 ? 1_000_000_000n : 100_000_000_000n;
  const halfBits = length === 10 ? 15n : 19n;
  const halfMask = length === 10 ? 32767n : 524287n;

  let val = BigInt(seqIndex);
  let attempts = 0;

  while (true) {
    attempts += 1;
    if (attempts > 128) {
      throw new Error(`Feistel cycle-walk exceeded 128 attempts at seq=${seqIndex}`);
    }

    let left = (val >> halfBits) & halfMask;
    let right = val & halfMask;

    for (let round = 0; round < 4; round += 1) {
      const roundIn = (right ^ FEISTEL_KEYS[round]) & 1048575n;
      const mix =
        (((roundIn * 1103515245n + 12345n) >> 7n) ^ (roundIn * 2654435761n)) & halfMask;
      const nextLeft = right;
      right = left ^ mix;
      left = nextLeft;
    }

    val = (left << halfBits) | right;
    if (val < domain) {
      break;
    }
  }

  const payload = val.toString().padStart(payloadLen, '0');
  return cdigitDamm.generate(payload);
}

function extractSqlFunctions(sql: string): Array<{
  name: string;
  headerAndBody: string;
  isSecurityDefiner: boolean;
}> {
  const fnRegex =
    /CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.([a-z_0-9]+)\s*\([^)]*\)([\s\S]*?\$\$[\s\S]*?\$\$;)/gi;
  const results: Array<{ name: string; headerAndBody: string; isSecurityDefiner: boolean }> = [];

  for (const match of sql.matchAll(fnRegex)) {
    const name = match[1];
    const headerAndBody = match[2];
    results.push({
      name,
      headerAndBody,
      isSecurityDefiner: /\bSECURITY\s+DEFINER\b/i.test(headerAndBody),
    });
  }

  return results;
}

describe('Phase 3 SQL Migrations, Feistel+Damm Bijection & First-Hop Contracts', () => {
  const sql0001 = readRepoFile('supabase/migrations/0001_extensions_and_damm.sql');
  const sql0005 = readRepoFile('supabase/migrations/0005_certificates_and_transfers.sql');
  const sql0006 = readRepoFile('supabase/migrations/0006_mint_and_first_hop_rpcs.sql');
  const seedSql = readRepoFile('supabase/seed.sql');
  const pgTapSql = readRepoFile('supabase/tests/database/02_mint_and_first_hop.test.sql');
  const phase3MigrationSql = [sql0005, sql0006].join('\n');

  it('mirrors 0001 Damm quasigroup matrix in compute_damm_check_digit and matches cdigit', () => {
    const matrix0001 = parseSqlDammMatrix(sql0001);
    const matrix0005 = parseSqlDammMatrix(sql0005);

    expect(matrix0005).toEqual(matrix0001);

    for (const payload of ['000000000', '123456789', '000482917', '635067628', '12345678901', '90817263540']) {
      const sqlDigit = computeSqlDammCheckDigit(matrix0005, payload);
      const expectedCode = cdigitDamm.generate(payload);
      expect(`${payload}${sqlDigit}`).toBe(expectedCode);
      expect(cdigitDamm.validate(`${payload}${sqlDigit}`)).toBe(true);
    }

    expect(sql0005).toMatch(/FUNCTION\s+public\.compute_damm_check_digit\(p_payload\s+text\)/i);
    expect(sql0005).toMatch(/IMMUTABLE\s+STRICT\s+SET\s+search_path\s*=\s*''/i);
  });

  it('verifies cycle-walking 4-round Feistel + Damm bijection across 1,000 codes for 10 and 12 digits', () => {
    expect(sql0005).toContain('ARRAY[314159::bigint, 271828::bigint, 161803::bigint, 141421::bigint]');
    expect(sql0005).toContain('v_half_bits := 15;');
    expect(sql0005).toContain('v_half_mask := 32767::bigint;');
    expect(sql0005).toContain('v_half_bits := 19;');
    expect(sql0005).toContain('v_half_mask := 524287::bigint;');
    expect(sql0005).toMatch(/v_r\s+#\s+v_keys\[r\]/);

    for (const length of [10, 12] as const) {
      const seen = new Set<string>();
      const payloads: bigint[] = [];

      for (let seqIdx = 0; seqIdx < 1000; seqIdx += 1) {
        const code = simulateCycleWalkingFeistelDamm(seqIdx, length);
        expect(code).toMatch(new RegExp(`^[0-9]{${length}}$`));
        expect(cdigitDamm.validate(code)).toBe(true);
        expect(seen.has(code)).toBe(false);
        seen.add(code);
        payloads.push(BigInt(code.slice(0, length - 1)));
      }

      expect(seen.size).toBe(1000);

      // Verify consecutive generated payloads are non-sequential (none differ by +/-1 across 1,000 draws).
      let sequentialNeighbors = 0;
      for (let i = 1; i < payloads.length; i += 1) {
        const delta = payloads[i] - payloads[i - 1];
        if (delta === 1n || delta === -1n) {
          sequentialNeighbors += 1;
        }
      }
      expect(sequentialNeighbors).toBe(0);
    }
  });

  it('enforces schema constraints, partial unique lock, chain_events FKs, and SELECT-only RLS in 0005', () => {
    for (const table of ['certificates', 'transfers', 'idempotency_keys']) {
      expect(sql0005).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i'),
      );
    }

    expect(sql0005).toMatch(
      /REVOKE\s+ALL\s+ON\s+public\.certificates,\s*public\.transfers,\s*public\.idempotency_keys\s+FROM\s+PUBLIC,\s*anon/i,
    );
    expect(sql0005).toMatch(
      /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE\s+ON\s+public\.certificates,\s*public\.transfers,\s*public\.idempotency_keys\s+FROM\s+authenticated/i,
    );
    expect(sql0005).toMatch(/REVOKE\s+SELECT\s+ON\s+public\.idempotency_keys\s+FROM\s+authenticated/i);
    expect(sql0005).toMatch(/GRANT\s+SELECT\s+ON\s+public\.certificates,\s*public\.transfers\s+TO\s+authenticated/i);
    expect(sql0005).toMatch(/REVOKE\s+ALL\s+ON\s+SEQUENCE\s+public\.certificate_code_seq\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);
    expect(sql0005).toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.generate_certificate_code\(integer\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i);

    const policies = Array.from(phase3MigrationSql.matchAll(/CREATE\s+POLICY\s+([a-z0-9_]+)[\s\S]*?;/gi));
    expect(policies.length).toBe(4);
    for (const policy of policies) {
      expect(policy[0]).toMatch(/FOR\s+SELECT\b/i);
      expect(policy[0]).not.toMatch(/FOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i);
      expect(policy[0]).toMatch(/TO\s+authenticated\b/i);
      expect(policy[0]).not.toMatch(/\bauth\.uid\(\)/i);
    }

    expect(sql0005).toMatch(/char_length\(certificate_code\)\s+IN\s*\(10,\s*12\)\s+AND\s+public\.is_valid_damm\(certificate_code\)/i);
    expect(sql0005).toMatch(/CONSTRAINT\s+chk_certificates_mass_balance\s+CHECK\s*\(allocated_weight_kg\s*\+\s*waste_weight_kg\s*<=\s*initial_weight_kg\)/i);
    expect(sql0005).toMatch(/CREATE\s+UNIQUE\s+INDEX\s+uq_transfers_one_pending_per_cert\s+ON\s+public\.transfers\s*\(certificate_id\)\s+WHERE\s+status\s*=\s*'pending'/i);
    expect(sql0005).toMatch(/CONSTRAINT\s+chk_transfers_rejection_reason_required\s+CHECK/i);
    expect(sql0005).toMatch(/PRIMARY\s+KEY\s*\(company_id,\s*operation,\s*idempotency_key\)/i);
    expect(sql0005).toMatch(/fk_chain_events_certificate_id/i);
    expect(sql0005).toMatch(/fk_chain_events_root_id/i);
    expect(sql0005).toMatch(/fk_chain_events_related_transfer_id/i);
    expect(sql0005).toMatch(/evidence_photo_path\s+text/i);
    expect(sql0005).toMatch(/claim_token_hash\s+text/i);
  });

  it('hardens every SECURITY DEFINER function and transfer/mint RPC invariant in 0005 and 0006', () => {
    const functions = extractSqlFunctions(phase3MigrationSql);
    const securityDefinerFns = functions.filter((fn) => fn.isSecurityDefiner);

    expect(securityDefinerFns.map((fn) => fn.name).sort()).toEqual([
      'cancel_transfer',
      'confirm_transfer',
      'generate_certificate_code',
      'initiate_transfer',
      'list_approved_counterparties',
      'mint_origin_certificate',
      'reject_transfer',
    ]);

    for (const fn of securityDefinerFns) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);
      const bareAuthUidCount = (fn.headerAndBody.match(/auth\.uid\(\)/gi) ?? []).length;
      const wrappedAuthUidCount = (fn.headerAndBody.match(/\(\s*SELECT\s+auth\.uid\(\)\s*\)/gi) ?? []).length;
      expect(bareAuthUidCount).toBe(wrappedAuthUidCount);

      expect(phase3MigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
    }

    for (const fn of functions) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(phase3MigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
    }

    expect(sql0006).toMatch(/WHEN\s+p_from\s*=\s*'mineradora'\s+THEN\s+p_to\s*=\s*'beneficiamento'/i);
    expect(sql0006).toMatch(/pg_advisory_xact_lock/i);
    expect(sql0006).toMatch(/INSERT\s+INTO\s+public\.idempotency_keys/i);
    expect(sql0006).toMatch(/IF\s+p_initial_weight_kg\s+IS\s+NULL\s+OR\s+p_initial_weight_kg\s*<=\s*0\s+THEN/i);
    expect(sql0006).toContain("NULLIF(btrim(coalesce(p_dimensions_cm, '')), '')");
    expect(sql0006).toContain("NULLIF(btrim(coalesce(p_notes, '')), '')");
    expect(sql0006).toContain("'certificate_code', v_cert.certificate_code");
    expect(sql0006).toContain("WHEN v_cert.allocated_weight_kg > 0 THEN 'partially_split'::public.certificate_status");

    for (const eventType of [
      'certificate_minted',
      'transfer_initiated',
      'transfer_cancelled',
      'transfer_confirmed',
      'transfer_rejected',
    ]) {
      expect(sql0006).toContain(`'${eventType}'`);
    }
  });

  it('extends seed.sql idempotently and verifies exact pgTAP plan count on 02_mint_and_first_hop.test.sql', () => {
    for (const email of [
      'admin@pedrasaothome.local',
      'mineradora@pedrasaothome.local',
      'beneficiamento@pedrasaothome.local',
      'loja.pendente@pedrasaothome.local',
      'distribuidora@pedrasaothome.local',
      'loja@pedrasaothome.local',
    ]) {
      expect(seedSql).toContain(email);
    }

    for (const cnpj of ['11222333000181', '12345678000195', '45997418000153', '33000167000101', '19131243000197']) {
      expect(seedSql).toContain(cnpj);
      expect(isValidCnpj(cnpj)).toBe(true);
    }

    for (const col of ['confirmation_token', 'recovery_token', 'email_change_token_new', 'email_change']) {
      expect(seedSql).toContain(col);
    }

    expect(seedSql).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*WHERE\s+NOT\s+EXISTS/i);
    expect(seedSql).not.toMatch(/chain_events[\s\S]*?ON\s+CONFLICT\s+DO\s+NOTHING/i);

    const planMatch = pgTapSql.match(/SELECT\s+plan\((\d+)\);/i);
    expect(planMatch).not.toBeNull();
    const declaredPlan = Number(planMatch?.[1]);
    const pgTapAssertions = pgTapSql.match(/SELECT\s+(?:ok|is|throws_ok|lives_ok|results_eq)\(/gi) ?? [];
    expect(pgTapAssertions.length).toBe(declaredPlan);
    expect(pgTapSql).toMatch(/^\s*--\s*pgTAP[\s\S]*BEGIN;\s*SELECT\s+plan\(\d+\);/i);
    expect(pgTapSql).toMatch(/SELECT\s+\*\s+FROM\s+finish\(\);\s*ROLLBACK;/i);
    expect(pgTapSql).toContain('SET LOCAL ROLE anon');
    expect(pgTapSql).toContain('42501');
    expect(pgTapSql).toContain('22023');
    expect(pgTapSql).toContain('23505');
    expect(pgTapSql).toContain('23514');
  });
});
