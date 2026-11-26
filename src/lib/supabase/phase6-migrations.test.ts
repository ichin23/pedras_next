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

describe('Phase 6 SQL Migration 0010: Delivery Claim PIN, Atomic Consumer Claims & Lookup Contracts', () => {
  const sql0010 = readRepoFile('supabase/migrations/0010_consumer_claims_and_pin.sql');
  const pgTapSql = readRepoFile('supabase/tests/database/05_consumer_claims.test.sql');

  it('adds readiness metadata on certificates and creates append-only UNIQUE consumer_claims without buyer PII', () => {
    expect(sql0010).toMatch(/ALTER\s+TABLE\s+public\.certificates/i);
    expect(sql0010).toMatch(/ADD\s+COLUMN\s+claim_ready_at\s+timestamptz/i);
    expect(sql0010).toMatch(/ADD\s+COLUMN\s+claim_ready_by\s+uuid\s+REFERENCES\s+auth\.users\(id\)/i);
    expect(sql0010).toMatch(/ADD\s+COLUMN\s+claim_ready_company_id\s+uuid\s+REFERENCES\s+public\.companies\(id\)/i);

    expect(sql0010).toMatch(/CREATE\s+TABLE\s+public\.consumer_claims/i);
    expect(sql0010).toMatch(/certificate_id\s+uuid\s+NOT\s+NULL\s+UNIQUE\s+REFERENCES\s+public\.certificates\(id\)/i);
    expect(sql0010).toMatch(/CREATE\s+TRIGGER\s+trg_consumer_claims_immutable/i);
    expect(sql0010).toMatch(/REVOKE\s+ALL\s+ON\s+public\.consumer_claims\s+FROM\s+PUBLIC,\s*anon/i);
    expect(sql0010).toMatch(
      /REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE\s+ON\s+public\.consumer_claims\s+FROM\s+authenticated/i,
    );
    expect(sql0010).toMatch(/GRANT\s+SELECT\s+ON\s+public\.consumer_claims\s+TO\s+authenticated/i);

    for (const piiField of ['buyer_name', 'cpf', 'rg', 'email', 'phone', 'address']) {
      expect(sql0010).not.toMatch(new RegExp(`\\b${piiField}\\b`, 'i'));
    }
  });

  it('hardens mark_ready_for_claim and cancel_ready_for_claim with approved seller guards, idempotency, and bcrypt hashing', () => {
    const functions = extractSqlFunctions(sql0010);
    const markFn = functions.find((entry) => entry.name === 'mark_ready_for_claim');
    const cancelFn = functions.find((entry) => entry.name === 'cancel_ready_for_claim');

    expect(markFn?.isSecurityDefiner).toBe(true);
    expect(cancelFn?.isSecurityDefiner).toBe(true);

    const markBody = markFn?.headerAndBody ?? '';
    expect(markBody).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(markBody).toMatch(/v_company\.role\s+NOT\s+IN\s*\('beneficiamento',\s*'distribuidora',\s*'loja'\)/i);
    expect(markBody).toMatch(/v_cert\.depth\s*<\s*1/i);
    expect(markBody).toMatch(/extensions\.gen_random_bytes\(4\)/i);
    expect(markBody).toMatch(/extensions\.crypt\(v_pin,\s*extensions\.gen_salt\('bf',\s*10\)\)/i);
    expect(markBody).toMatch(/pg_advisory_xact_lock/i);
    expect(markBody).toContain("'delivery_pin', NULL");
    expect(markBody).toContain("'certificate_ready_for_claim'");
    expect(markBody).toContain("'certificate_claim_pin_reissued'");
    expect(markBody).toMatch(/UPDATE\s+public\.certificates[\s\S]*claim_token_hash\s*=\s*v_pin_hash/i);
    expect(markBody).not.toMatch(/jsonb_build_object\([^;]*v_pin_hash/i);

    // Ensure idempotency payload stored in idempotency_keys excludes delivery_pin
    expect(markBody).toMatch(/v_stored_payload\s*:=\s*jsonb_build_object\([\s\S]*?'reissued',\s*v_was_ready\s*\)/i);

    const cancelBody = cancelFn?.headerAndBody ?? '';
    expect(cancelBody).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(cancelBody).toMatch(/v_cert\.status\s*<>\s*'ready_for_claim'/i);
    expect(cancelBody).toMatch(/claim_token_hash\s*=\s*NULL/i);
    expect(cancelBody).toContain("'certificate_claim_cancelled'");

    expect(sql0010).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.mark_ready_for_claim\(uuid,\s*uuid\)\s+FROM\s+PUBLIC,\s*anon/i,
    );
    expect(sql0010).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.cancel_ready_for_claim\(uuid,\s*uuid\)\s+FROM\s+PUBLIC,\s*anon/i,
    );
  });

  it('restricts claim_certificate_public strictly to service_role and locks claimed certificates atomically', () => {
    const functions = extractSqlFunctions(sql0010);
    const claimFn = functions.find((entry) => entry.name === 'claim_certificate_public');
    expect(claimFn?.isSecurityDefiner).toBe(true);

    const body = claimFn?.headerAndBody ?? '';
    expect(body).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(body).toMatch(/public\.is_valid_damm\(v_code\)/i);
    expect(body).toMatch(/v_pin\s*!~\s*'\^\[0-9\]\{6\}\$'/i);
    expect(body).toMatch(/FOR\s+UPDATE/i);
    expect(body).toMatch(/extensions\.crypt\(v_pin,\s*v_cert\.claim_token_hash\)\s+IS\s+DISTINCT\s+FROM/i);
    expect(body).toMatch(/INSERT\s+INTO\s+public\.consumer_claims/i);
    expect(body).toMatch(/status\s*=\s*'claimed'/i);
    expect(body).toMatch(/current_stage\s*=\s*'consumidor_final'/i);
    expect(body).toMatch(/claim_token_hash\s*=\s*NULL/i);
    expect(body).toContain("'consumer_claimed'");
    expect(body).toContain("'already_claimed'");

    expect(sql0010).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.claim_certificate_public\(text,\s*text\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
    );
    expect(sql0010).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.claim_certificate_public\(text,\s*text\)\s+TO\s+service_role/i,
    );
  });

  it('keeps lookup_certificate_public service_role-only, STABLE without SET LOCAL, exposing claim_info safely', () => {
    const functions = extractSqlFunctions(sql0010);
    const lookupFn = functions.find((entry) => entry.name === 'lookup_certificate_public');
    expect(lookupFn?.isSecurityDefiner).toBe(true);

    const body = lookupFn?.headerAndBody ?? '';
    expect(body).toMatch(/\bSTABLE\b/i);
    expect(body).toMatch(/SET\s+search_path\s*=\s*''/i);
    expect(body).not.toMatch(/\bSET\s+LOCAL\b/i);
    expect(body).toContain("'claim_info'");
    expect(body).toContain("'is_claimed'");
    expect(body).toContain("'is_ready_for_claim'");
    expect(body).toContain("'claimed_at'");
    expect(body).not.toContain('claim_token_hash');
    expect(body).not.toContain('claim_ready_by');
    expect(body).not.toContain('email');
    expect(body).not.toContain('cnpj');

    expect(sql0010).toMatch(
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.lookup_certificate_public\(text\)\s+FROM\s+PUBLIC,\s*anon,\s*authenticated/i,
    );
    expect(sql0010).toMatch(
      /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.lookup_certificate_public\(text\)\s+TO\s+service_role/i,
    );
  });

  it('verifies exact pgTAP plan parity on 05_consumer_claims.test.sql', () => {
    const planMatch = pgTapSql.match(/SELECT\s+plan\((\d+)\);/i);
    expect(planMatch).not.toBeNull();
    const declaredPlan = Number(planMatch?.[1]);
    const assertionCount = (pgTapSql.match(/SELECT\s+(?:ok|is|throws_ok|lives_ok)\s*\(/gi) ?? []).length;
    expect(declaredPlan).toBe(assertionCount);
    expect(declaredPlan).toBeGreaterThanOrEqual(25);
  });
});
