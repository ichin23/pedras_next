// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = process.cwd();

function readRepoFile(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8');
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

describe('Phase 5 SQL Migration 0009, GOV-05 Warnings & Service-Role Public Lookup Contracts', () => {
  const sql0009 = readRepoFile('supabase/migrations/0009_public_lookup_and_warnings.sql');
  const pgTapSql = readRepoFile('supabase/tests/database/04_public_lookup_and_warnings.test.sql');

  it('extends public.companies with GOV-05 retroactive suspension warning columns, CHECK, and partial index', () => {
    expect(sql0009).toMatch(/ALTER\s+TABLE\s+public\.companies/i);
    expect(sql0009).toMatch(/ADD\s+COLUMN\s+public_suspension_warning\s+boolean\s+NOT\s+NULL\s+DEFAULT\s+false/i);
    expect(sql0009).toMatch(/ADD\s+COLUMN\s+public_suspension_warning_note\s+text/i);
    expect(sql0009).toMatch(/ADD\s+COLUMN\s+public_suspension_warning_updated_at\s+timestamptz/i);
    expect(sql0009).toMatch(/ADD\s+COLUMN\s+public_suspension_warning_updated_by\s+uuid\s+REFERENCES\s+auth\.users\(id\)/i);
    expect(sql0009).toMatch(/CONSTRAINT\s+chk_companies_warning_note_when_enabled\s+CHECK/i);
    expect(sql0009).toMatch(/CREATE\s+INDEX\s+idx_companies_public_suspension_warning/i);
    expect(sql0009).toMatch(/WHERE\s+status\s*=\s*'suspended'\s+AND\s+public_suspension_warning\s*=\s*true/i);
  });

  it('hardens admin_set_suspension_warning with admin check, FOR UPDATE, suspended guard, and append-only chain_events', () => {
    const functions = extractSqlFunctions(sql0009);
    const fn = functions.find((entry) => entry.name === 'admin_set_suspension_warning');
    expect(fn).toBeDefined();
    expect(fn?.isSecurityDefiner).toBe(true);

    const body = fn?.headerAndBody ?? '';
    expect(body).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(body).toMatch(/\(\s*SELECT\s+auth\.uid\(\)\s*\)/i);
    expect(body).toMatch(/\(\s*SELECT\s+public\.is_platform_admin\(\)\s*\)/i);
    expect(body).toMatch(/FOR\s+UPDATE/i);
    expect(body).toMatch(/v_company\.status\s*<>\s*'suspended'/i);
    expect(body).toMatch(/char_length\(v_note\)\s*<\s*5/i);
    expect(body).toContain("'company_suspension_warning_enabled'");
    expect(body).toContain("'company_suspension_warning_disabled'");
    expect(body).toMatch(/INSERT\s+INTO\s+public\.chain_events/i);
    expect(body).not.toMatch(/\b(UPDATE|DELETE)\s+(FROM\s+)?public\.chain_events/i);

    expect(sql0009).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.admin_set_suspension_warning\(uuid,\s*boolean,\s*text\)\s+FROM\s+PUBLIC,\s*anon/i,
    );
    expect(sql0009).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.admin_set_suspension_warning\(uuid,\s*boolean,\s*text\)\s+TO\s+authenticated/i,
    );
  });

  it('locks lookup_certificate_public strictly to service_role, STABLE without SET LOCAL, CYCLE-bounded, and PII-sanitized', () => {
    const functions = extractSqlFunctions(sql0009);
    const fn = functions.find((entry) => entry.name === 'lookup_certificate_public');
    expect(fn).toBeDefined();
    expect(fn?.isSecurityDefiner).toBe(true);

    const body = fn?.headerAndBody ?? '';
    expect(body).toMatch(/\bSTABLE\b/i);
    expect(body).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(body).not.toMatch(/\bSET\s+LOCAL\b/i);
    expect(body).toMatch(/public\.is_valid_damm\(v_code\)/i);
    expect(body).toMatch(/\bWITH\s+RECURSIVE\s+anc\b/i);
    expect(body).toMatch(/\bCYCLE\s+id\s+SET\s+is_cycle\s+USING\s+path\b/i);
    expect(body).toMatch(/a\.hops\s*<\s*12/i);
    expect(body).toMatch(/v_cert\.status::text\s*<>\s*'claimed'/i);
    expect(body).toMatch(/co\.status\s*=\s*'suspended'\s+AND\s+co\.public_suspension_warning\s*=\s*true/i);
    expect(body).toContain("'skipped_stages'");
    expect(body).toContain("'is_direct_domestic_sale'");
    expect(body).toContain("'retroactive_warnings'");

    for (const forbidden of [
      'claim_token_hash',
      'evidence_photo_path',
      'idempotency_keys',
      'email',
      'cnpj',
      'legal_name',
      'actor_user_id',
      'rejection_reason',
      'dispatch_note',
    ]) {
      expect(body).not.toContain(forbidden);
    }

    expect(sql0009).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.lookup_certificate_public\(text\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
    );
    expect(sql0009).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.lookup_certificate_public\(text\)\s+TO\s+service_role/i,
    );
  });

  it('verifies exact pgTAP plan parity on 04_public_lookup_and_warnings.test.sql', () => {
    const planMatch = pgTapSql.match(/SELECT\s+plan\((\d+)\);/i);
    expect(planMatch).not.toBeNull();
    const declaredPlan = Number(planMatch?.[1]);
    const pgTapAssertions = pgTapSql.match(/SELECT\s+(?:ok|is|throws_ok|lives_ok|results_eq)\(/gi) ?? [];

    expect(declaredPlan).toBeGreaterThanOrEqual(28);
    expect(pgTapAssertions.length).toBe(declaredPlan);
    expect(pgTapSql).toMatch(/^\s*--\s*pgTAP[\s\S]*BEGIN;\s*SELECT\s+plan\(\d+\);/i);
    expect(pgTapSql).toMatch(/SELECT\s+\*\s+FROM\s+finish\(\);\s*ROLLBACK;/i);
    expect(pgTapSql).toContain('SET LOCAL ROLE anon');
    expect(pgTapSql).toContain('SET LOCAL ROLE service_role');
    expect(pgTapSql).toContain('42501');
    expect(pgTapSql).toContain('22023');
    expect(pgTapSql).toContain('P0001');
    expect(pgTapSql).toContain('P0002');
  });
});
