// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isValidCnpj } from '@/lib/validation/cnpj';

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

describe('Phase 4 SQL Migrations, Yield Bounds, Splitting & Lineage Contracts', () => {
  const sql0007 = readRepoFile('supabase/migrations/0007_splits_and_lineage.sql');
  const sql0008 = readRepoFile('supabase/migrations/0008_split_and_routing_rpcs.sql');
  const seedSql = readRepoFile('supabase/seed.sql');
  const pgTapSql = readRepoFile('supabase/tests/database/03_splitting_and_routing.test.sql');
  const phase4MigrationSql = [sql0007, sql0008].join('\n');

  it('creates parameterized stone_yield_params and append-only certificate_splits with SELECT-only RLS in 0007', () => {
    expect(sql0007).toMatch(/CREATE\s+TABLE\s+public\.stone_yield_params/i);
    expect(sql0007).toContain("'default_quartzite'");
    expect(sql0007).toContain('2200.00');
    expect(sql0007).toContain('2650.00');
    expect(sql0007).toContain('3100.00');
    expect(sql0007).toMatch(/ON\s+CONFLICT\s*\(code\)\s*DO\s+NOTHING/i);

    expect(sql0007).toMatch(/CREATE\s+TABLE\s+public\.certificate_splits/i);
    expect(sql0007).toMatch(/child_certificate_id\s+uuid\s+NOT\s+NULL\s+UNIQUE\s+REFERENCES\s+public\.certificates\(id\)/i);
    expect(sql0007).toMatch(/CONSTRAINT\s+chk_certificate_splits_no_self\s+CHECK\s*\(parent_certificate_id\s*<>\s*child_certificate_id\)/i);
    expect(sql0007).toMatch(/CREATE\s+INDEX\s+idx_certificate_splits_parent_time/i);
    expect(sql0007).toMatch(/CREATE\s+INDEX\s+idx_certificate_splits_root_time/i);
    expect(sql0007).toMatch(/CREATE\s+INDEX\s+idx_certificate_splits_batch_id/i);

    expect(sql0007).toMatch(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.prevent_certificate_split_mutation\(\)/i);
    expect(sql0007).toMatch(/ERRCODE\s*=\s*'42501'/i);
    expect(sql0007).toMatch(/BEFORE\s+UPDATE\s+OR\s+DELETE\s+ON\s+public\.certificate_splits/i);
    expect(sql0007).toMatch(/BEFORE\s+TRUNCATE\s+ON\s+public\.certificate_splits/i);

    for (const table of ['stone_yield_params', 'certificate_splits']) {
      expect(sql0007).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+public\\.${table}\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
      expect(sql0007).toMatch(
        new RegExp(`REVOKE\\s+INSERT,\\s*UPDATE,\\s*DELETE,\\s*TRUNCATE\\s+ON\\s+public\\.${table}\\s+FROM\\s+authenticated`, 'i'),
      );
      expect(sql0007).toMatch(
        new RegExp(`GRANT\\s+SELECT\\s+ON\\s+public\\.${table}\\s+TO\\s+authenticated`, 'i'),
      );
      expect(sql0007).toMatch(
        new RegExp(`ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`, 'i'),
      );
    }

    const policies = Array.from(phase4MigrationSql.matchAll(/CREATE\s+POLICY\s+([a-z0-9_]+)[\s\S]*?;/gi));
    expect(policies.length).toBe(2);
    for (const policy of policies) {
      expect(policy[0]).toMatch(/FOR\s+SELECT\b/i);
      expect(policy[0]).not.toMatch(/FOR\s+(INSERT|UPDATE|DELETE|ALL)\b/i);
      expect(policy[0]).toMatch(/TO\s+authenticated\b/i);
      expect(policy[0]).not.toMatch(/\bauth\.uid\(\)/i);
    }

    expect(sql0007).toMatch(/\(\s*SELECT\s+public\.is_platform_admin\(\)\s*\)/i);
  });

  it('hardens every SECURITY DEFINER and trigger function across 0007 and 0008', () => {
    const functions = extractSqlFunctions(phase4MigrationSql);
    const securityDefinerFns = functions.filter((fn) => fn.isSecurityDefiner);

    expect(securityDefinerFns.map((fn) => fn.name).sort()).toEqual([
      'close_certificate_remainder',
      'get_certificate_lineage',
      'initiate_transfer',
      'split_certificate',
    ]);

    for (const fn of securityDefinerFns) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);
      const bareAuthUidCount = (fn.headerAndBody.match(/auth\.uid\(\)/gi) ?? []).length;
      const wrappedAuthUidCount = (fn.headerAndBody.match(/\(\s*SELECT\s+auth\.uid\(\)\s*\)/gi) ?? []).length;
      expect(bareAuthUidCount).toBeGreaterThan(0);
      expect(bareAuthUidCount).toBe(wrappedAuthUidCount);

      expect(phase4MigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
      expect(phase4MigrationSql).toMatch(
        new RegExp(`GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+TO\\s+authenticated`, 'i'),
      );
    }

    for (const fn of functions) {
      expect(fn.headerAndBody).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(phase4MigrationSql).toMatch(
        new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn.name}\\([^)]*\\)\\s+FROM\\s+PUBLIC,\\s*anon`, 'i'),
      );
    }
  });

  it('tightens initiate_transfer and implements mass-conserving split_certificate and close_certificate_remainder in 0008', () => {
    const functions = extractSqlFunctions(sql0008);
    const byName = new Map(functions.map((fn) => [fn.name, fn.headerAndBody]));

    const initiateTransfer = byName.get('initiate_transfer') ?? '';
    expect(initiateTransfer).toMatch(/IF\s+v_cert\.status\s*<>\s*'active'\s+THEN/i);
    expect(initiateTransfer).toMatch(
      /IF\s+v_cert\.current_stage\s*=\s*'beneficiamento'\s+AND\s*\(v_cert\.depth\s*<\s*1\s+OR\s+v_cert\.parent_id\s+IS\s+NULL\)\s+THEN/i,
    );
    expect(initiateTransfer).toMatch(/public\.is_valid_b2b_transition\(v_cert\.current_stage,\s*v_to_stage\)/i);
    expect(initiateTransfer).toMatch(/FOR\s+UPDATE/i);
    expect(initiateTransfer).toMatch(/pg_advisory_xact_lock/i);
    expect(initiateTransfer).toMatch(/public\.idempotency_keys/i);

    const splitCertificate = byName.get('split_certificate') ?? '';
    expect(splitCertificate).toMatch(/v_company\.status\s*<>\s*'approved'\s+OR\s+v_company\.role\s*<>\s*'beneficiamento'/i);
    expect(splitCertificate).toMatch(/pg_advisory_xact_lock/i);
    expect(splitCertificate).toMatch(/public\.idempotency_keys/i);
    expect(splitCertificate).toMatch(/FOR\s+UPDATE/i);
    expect(splitCertificate).toMatch(/v_child_count\s*<\s*1\s+OR\s+v_child_count\s*>\s*50/i);
    expect(splitCertificate).toMatch(/v_parent\.depth\s*>=\s*10/i);
    expect(splitCertificate).toMatch(/public\.stone_yield_params/i);
    expect(splitCertificate).toContain("'default_quartzite'");
    expect(splitCertificate).toMatch(/v_area_m2\s+IS\s+NOT\s+NULL\s+AND\s+v_thickness_mm\s+IS\s+NOT\s+NULL/i);
    expect(splitCertificate).toContain('quartzite density yield bounds');
    expect(splitCertificate).toContain('mass balance exceeded');
    expect(splitCertificate).toMatch(/INSERT\s+INTO\s+public\.certificate_splits/i);
    expect(splitCertificate).toContain("'certificate_split_child_minted'");
    expect(splitCertificate).toContain("'certificate_split'");
    expect(splitCertificate).toContain("'split_exhausted'");
    expect(splitCertificate).toContain("'partially_split'");

    const closeRemainder = byName.get('close_certificate_remainder') ?? '';
    expect(closeRemainder).toMatch(/v_company\.status\s*<>\s*'approved'\s+OR\s+v_company\.role\s*<>\s*'beneficiamento'/i);
    expect(closeRemainder).toMatch(/char_length\(v_reason\)\s*<\s*5/i);
    expect(closeRemainder).toMatch(/pg_advisory_xact_lock/i);
    expect(closeRemainder).toMatch(/public\.idempotency_keys/i);
    expect(closeRemainder).toMatch(/FOR\s+UPDATE/i);
    expect(closeRemainder).toMatch(/v_remaining\s*<=\s*0/i);
    expect(closeRemainder).toContain("'certificate_remainder_closed'");
    expect(closeRemainder).toContain("'split_exhausted'");
  });

  it('implements STABLE get_certificate_lineage with bounded CYCLE traversal, exact JSONB keys, and zero SET LOCAL', () => {
    const functions = extractSqlFunctions(sql0008);
    const lineageFn = functions.find((fn) => fn.name === 'get_certificate_lineage');
    expect(lineageFn).toBeDefined();

    const body = lineageFn?.headerAndBody ?? '';
    expect(body).toMatch(/\bSTABLE\b/i);
    expect(body).not.toMatch(/\bSET\s+LOCAL\b/i);
    expect(body).toMatch(/\bWITH\s+RECURSIVE\b/i);
    expect(body).toMatch(/\bCYCLE\s+id\s+SET\s+is_cycle\s+USING\s+path\b/i);
    expect(body).toMatch(/hops\s*<\s*12/i);

    for (const key of ['root', 'ancestors', 'target', 'direct_children', 'descendants', 'companies']) {
      expect(body).toContain(`'${key}'`);
    }

    expect(body).not.toContain('claim_token_hash');
    expect(body).not.toContain('evidence_photo_path');
  });

  it('extends seed.sql idempotently with Importadora and verifies exact pgTAP plan count on 03_splitting_and_routing.test.sql', () => {
    expect(seedSql).toContain('importadora@pedrasaothome.local');
    expect(seedSql).toContain('Importadora Atlântico Pedras');
    expect(seedSql).toContain('27865757000102');
    expect(isValidCnpj('27865757000102')).toBe(true);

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
    expect(declaredPlan).toBeGreaterThanOrEqual(50);

    expect(pgTapSql).toMatch(/^\s*--\s*pgTAP[\s\S]*BEGIN;\s*SELECT\s+plan\(\d+\);/i);
    expect(pgTapSql).toMatch(/SELECT\s+\*\s+FROM\s+finish\(\);\s*ROLLBACK;/i);
    expect(pgTapSql).toContain('SET LOCAL ROLE anon');
    expect(pgTapSql).toContain('42501');
    expect(pgTapSql).toContain('22023');
    expect(pgTapSql).toContain('P0001');
    expect(pgTapSql).toContain('P0002');
  });
});
