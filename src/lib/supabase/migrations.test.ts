// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { damm as cdigitDamm } from 'cdigit';
import { describe, expect, it } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const ROOT_DIR = process.cwd();

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
}

function parseSqlDammMatrix(sql: string): number[][] {
  const arrayMatches = Array.from(sql.matchAll(/ARRAY\[([0-9,\s]+)\]/g));
  const rows = arrayMatches.map((match) =>
    match[1]
      .split(',')
      .map((cell) => Number(cell.trim())),
  );

  if (rows.length !== 10 || rows.some((row) => row.length !== 10)) {
    throw new Error(`Expected 10x10 Damm matrix in 0001_extensions_and_damm.sql, got ${rows.length} rows`);
  }

  return rows;
}

function runSqlDammAlgorithm(matrix: number[][], code: string): boolean {
  if (!/^[0-9]{2,}$/.test(code)) {
    return false;
  }

  let interim = 0;
  for (let i = 0; i < code.length; i += 1) {
    const digit = code.charCodeAt(i) - 48;
    interim = matrix[interim][digit];
  }
  return interim === 0;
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

describe('Phase 2 SQL Migrations & Damm Parity Contracts', () => {
  const sql0001 = readRepoFile('supabase/migrations/0001_extensions_and_damm.sql');
  const sql0002 = readRepoFile('supabase/migrations/0002_companies_and_rbac.sql');
  const sql0003 = readRepoFile('supabase/migrations/0003_chain_events_and_rls.sql');
  const sql0004 = readRepoFile('supabase/migrations/0004_governance_rpcs.sql');
  const seedSql = readRepoFile('supabase/seed.sql');
  const configToml = readRepoFile('supabase/config.toml');
  const pgTapSql = readRepoFile('supabase/tests/database/01_governance_rls.test.sql');
  const allMigrationSql = [sql0001, sql0002, sql0003, sql0004].join('\n');

  it('matches cdigit 10x10 Damm quasigroup across all 100 cells and validates 10/12-digit mutations', () => {
    const matrix = parseSqlDammMatrix(sql0001);

    // Map each interim state (0..9) to a 1-digit prefix whose Damm state equals that row.
    const stateToPrefix = new Map<number, number>();
    for (let d = 0; d <= 9; d += 1) {
      const state = Number(cdigitDamm.compute(String(d)));
      stateToPrefix.set(state, d);
    }
    expect(stateToPrefix.size).toBe(10);

    // Verify every single cell (row 0..9, col 0..9) matches cdigit Damm transitions.
    for (let row = 0; row <= 9; row += 1) {
      const prefixDigit = stateToPrefix.get(row);
      expect(prefixDigit).toBeDefined();
      for (let col = 0; col <= 9; col += 1) {
        const expectedCell = Number(cdigitDamm.compute(`${prefixDigit}${col}`));
        expect(matrix[row][col]).toBe(expectedCell);
      }
    }

    // Verify deterministic validation parity on 10-digit and 12-digit codes + mutations.
    const validCodes = [
      appendDammCheckDigit('123456789'),
      appendDammCheckDigit('000482917'),
      appendDammCheckDigit('12345678901'),
      appendDammCheckDigit('90817263540'),
    ];

    for (const valid of validCodes) {
      expect(runSqlDammAlgorithm(matrix, valid)).toBe(true);
      expect(cdigitDamm.validate(valid)).toBe(true);

      // Every single-digit substitution fails both SQL and cdigit.
      for (let pos = 0; pos < valid.length; pos += 1) {
        for (let d = 0; d <= 9; d += 1) {
          const ch = String(d);
          if (ch === valid[pos]) continue;
          const mutated = `${valid.slice(0, pos)}${ch}${valid.slice(pos + 1)}`;
          expect(runSqlDammAlgorithm(matrix, mutated)).toBe(false);
          expect(cdigitDamm.validate(mutated)).toBe(false);
        }
      }

      // Every adjacent transposition fails both SQL and cdigit.
      for (let pos = 0; pos < valid.length - 1; pos += 1) {
        if (valid[pos] === valid[pos + 1]) continue;
        const transposed = `${valid.slice(0, pos)}${valid[pos + 1]}${valid[pos]}${valid.slice(pos + 2)}`;
        expect(runSqlDammAlgorithm(matrix, transposed)).toBe(false);
        expect(cdigitDamm.validate(transposed)).toBe(false);
      }
    }

    expect(runSqlDammAlgorithm(matrix, '')).toBe(false);
    expect(runSqlDammAlgorithm(matrix, '123456789A')).toBe(false);
    expect(runSqlDammAlgorithm(matrix, '123-456-7894')).toBe(false);
    expect(runSqlDammAlgorithm(matrix, '0')).toBe(false);
  });

  it('enforces pgcrypto in extensions and IMMUTABLE STRICT SET search_path on is_valid_damm', () => {
    expect(sql0001).toMatch(/CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pgcrypto\s+WITH\s+SCHEMA\s+extensions/i);
    expect(sql0001).toMatch(/FUNCTION\s+public\.is_valid_damm\(p_code\s+text\)/i);
    expect(sql0001).toMatch(/\bIMMUTABLE\b/i);
    expect(sql0001).toMatch(/\bSTRICT\b/i);
    expect(sql0001).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(sql0001).toMatch(/REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.is_valid_damm\(text\)\s+FROM\s+PUBLIC,\s*anon/i);
  });

  it('enforces SELECT-only RLS, zero anon grants, and zero write policies across all governance tables', () => {
    const governanceTables = ['companies', 'company_members', 'platform_admins', 'chain_events'];

    for (const table of governanceTables) {
      expect(sql0003).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i'),
      );
    }

    expect(sql0003).toMatch(
      /REVOKE\s+ALL\s+ON\s+public\.companies,\s*public\.company_members,\s*public\.platform_admins,\s*public\.chain_events\s+FROM\s+PUBLIC,\s*anon/i,
    );
    expect(sql0003).toMatch(
      /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE\s+ON\s+public\.companies,\s*public\.company_members,\s*public\.platform_admins,\s*public\.chain_events\s+FROM\s+authenticated/i,
    );
    expect(sql0003).toMatch(
      /GRANT\s+SELECT\s+ON\s+public\.companies,\s*public\.company_members,\s*public\.platform_admins,\s*public\.chain_events\s+TO\s+authenticated/i,
    );

    // Zero permissive write RLS policies anywhere in Phase 2 migrations
    // (row-locking `SELECT ... FOR UPDATE` in RPCs is expected and verified separately).
    const policies = Array.from(allMigrationSql.matchAll(/CREATE\s+POLICY\s+([a-z0-9_]+)[\s\S]*?;/gi));
    expect(policies.length).toBe(4);
    for (const policy of policies) {
      expect(policy[0]).toMatch(/FOR\s+SELECT\b/i);
      expect(policy[0]).not.toMatch(/FOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i);
      expect(policy[0]).toMatch(/TO\s+authenticated\b/i);
    }
  });

  it('enforces append-only chain_events immutability, target integrity CHECK, and immutable approved roles', () => {
    expect(sql0003).toMatch(/target_company_id\s+uuid\s+REFERENCES\s+public\.companies\(id\)/i);
    expect(sql0003).toMatch(/certificate_id\s+uuid\b/i);
    expect(sql0003).toMatch(/root_id\s+uuid\b/i);
    expect(sql0003).toMatch(/CONSTRAINT\s+chk_chain_events_target_integrity\s+CHECK/i);
    expect(sql0003).toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.prevent_chain_event_mutation\(\)/i);
    expect(sql0003).toMatch(/ERRCODE\s*=\s*'42501'/i);
    expect(sql0003).toMatch(/BEFORE\s+UPDATE\s+OR\s+DELETE\s+ON\s+public\.chain_events/i);
    expect(sql0003).toMatch(/BEFORE\s+TRUNCATE\s+ON\s+public\.chain_events/i);

    expect(sql0002).toMatch(/CONSTRAINT\s+chk_rejection_reason_required\s+CHECK/i);
    expect(sql0002).toMatch(/CONSTRAINT\s+chk_suspension_reason_required\s+CHECK/i);
    expect(sql0002).toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.prevent_company_role_mutation_after_approval\(\)/i);
    expect(sql0002).toMatch(/BEFORE\s+UPDATE\s+ON\s+public\.companies/i);
    expect(sql0002).toMatch(/company role is immutable after approval/i);
  });

  it('secures every SECURITY DEFINER function with SET search_path = "", REVOKE PUBLIC/anon, and InitPlan (SELECT auth.uid())', () => {
    const functions = extractSqlFunctions(allMigrationSql);
    const securityDefinerFns = functions.filter((fn) => fn.isSecurityDefiner);

    expect(securityDefinerFns.map((fn) => fn.name).sort()).toEqual([
      'admin_review_company',
      'admin_set_company_suspension',
      'current_approved_company_id',
      'current_user_company_id',
      'is_platform_admin',
      'submit_company_onboarding',
    ]);

    for (const fn of securityDefinerFns) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);

      // Every auth.uid() occurrence inside SQL/PLpgSQL must be wrapped as (SELECT auth.uid()).
      const bareAuthUidCount = (fn.headerAndBody.match(/auth\.uid\(\)/gi) ?? []).length;
      const wrappedAuthUidCount = (fn.headerAndBody.match(/\(\s*SELECT\s+auth\.uid\(\)\s*\)/gi) ?? []).length;
      expect(bareAuthUidCount).toBe(wrappedAuthUidCount);

      expect(allMigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
    }

    // Also verify trigger functions set search_path = '' and revoke PUBLIC/anon execute.
    for (const fn of functions) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(allMigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
    }

    // Also ensure RLS policies wrap auth.uid() / helper calls in (SELECT ...).
    const bareRlsAuthUid = (sql0003.match(/auth\.uid\(\)/gi) ?? []).length;
    const wrappedRlsAuthUid = (sql0003.match(/\(\s*SELECT\s+auth\.uid\(\)\s*\)/gi) ?? []).length;
    expect(bareRlsAuthUid).toBe(wrappedRlsAuthUid);

    expect(sql0004).toMatch(/FOR\s+UPDATE/i);
    expect(sql0004).toMatch(/rejection reason is required[\s\S]*ERRCODE\s*=\s*'22023'/i);
    expect(sql0004).toMatch(/suspension reason is required[\s\S]*ERRCODE\s*=\s*'22023'/i);
    expect(sql0004).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*'company_onboarding_submitted'/i);
    expect(sql0004).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*'company_approved'/i);
    expect(sql0004).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*'company_rejected'/i);
    expect(sql0004).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*'company_suspended'/i);
    expect(sql0004).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*'company_reactivated'/i);
  });

  it('configures portable supabase/config.toml, GoTrue-compatible idempotent seed.sql, and complete pgTAP suite', () => {
    expect(configToml).toMatch(/enable_confirmations\s*=\s*false/);
    expect(configToml).toMatch(/sql_paths\s*=\s*\["\.\/seed\.sql"\]/);

    // seed.sql bootstraps platform_admins directly with zero self-signup admin RPC.
    expect(seedSql).toMatch(/INSERT\s+INTO\s+public\.platform_admins/i);
    expect(allMigrationSql).not.toMatch(/INSERT\s+INTO\s+public\.platform_admins/i);
    expect(seedSql).toContain('11222333000181');
    expect(seedSql).toContain('12345678000195');
    expect(seedSql).toContain('45997418000153');

    // GoTrue auth.users string token columns must be initialized to '' rather than NULL.
    for (const col of [
      'confirmation_token',
      'recovery_token',
      'email_change_token_new',
      'email_change',
    ]) {
      expect(seedSql).toContain(col);
    }

    // chain_events seed inserts must use WHERE NOT EXISTS rather than ON CONFLICT DO NOTHING.
    expect(seedSql).toMatch(/INSERT\s+INTO\s+public\.chain_events[\s\S]*WHERE\s+NOT\s+EXISTS/i);
    expect(seedSql).not.toMatch(/chain_events[\s\S]*?ON\s+CONFLICT\s+DO\s+NOTHING/i);

    // pgTAP suite completeness checks (exact plan count matches assertion count).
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
    expect(pgTapSql).toContain('current_approved_company_id()');
  });
});
