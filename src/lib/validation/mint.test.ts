// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CERTIFICATE_EVENT_LABELS,
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
  STONE_VARIETY_PRESETS,
  mintOriginBlockSchema,
} from './mint';

const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000001';

function buildValidMintPayload(overrides: Record<string, unknown> = {}) {
  return {
    stoneVariety: '  Pedra São Thomé Branca  ',
    quarryLotRef: '  Setor Norte - Frente B  ',
    initialWeightKg: '1250.5',
    idempotencyKey: VALID_IDEMPOTENCY_KEY,
    ...overrides,
  };
}

describe('Mint validation schema and pt-BR dictionaries (src/lib/validation/mint.ts)', () => {
  it('stays isomorphic with zero server-only or Node built-in imports', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/validation/mint.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toContain('@/lib/supabase/server');
    expect(source).not.toContain('@/lib/supabase/admin');
  });

  it('exposes complete pt-BR presets and certificate/stage/event dictionaries', () => {
    expect(STONE_VARIETY_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const preset of STONE_VARIETY_PRESETS) {
      expect(preset.trim().length).toBeGreaterThanOrEqual(2);
    }

    expect(Object.keys(CERTIFICATE_STATUS_LABELS).sort()).toEqual([
      'active',
      'claimed',
      'in_transit',
      'partially_split',
      'ready_for_claim',
      'revoked',
      'split_exhausted',
    ]);

    expect(Object.keys(CHAIN_STAGE_LABELS).sort()).toEqual([
      'beneficiamento',
      'consumidor_final',
      'distribuidora',
      'importadora',
      'loja',
      'mineradora',
    ]);

    expect(Object.keys(CERTIFICATE_EVENT_LABELS).sort()).toEqual([
      'certificate_claim_cancelled',
      'certificate_claim_pin_reissued',
      'certificate_minted',
      'certificate_ready_for_claim',
      'certificate_remainder_closed',
      'certificate_split',
      'certificate_split_child_minted',
      'consumer_claimed',
      'transfer_cancelled',
      'transfer_confirmed',
      'transfer_initiated',
      'transfer_rejected',
    ]);
  });

  it('validates minimal required quarry payload, coerces numeric strings, and normalizes blank optionals to null', () => {
    const parsed = mintOriginBlockSchema.safeParse(buildValidMintPayload());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        stoneVariety: 'Pedra São Thomé Branca',
        quarryLotRef: 'Setor Norte - Frente B',
        initialWeightKg: 1250.5,
        areaM2: null,
        dimensionsCm: null,
        notes: null,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      });
    }

    const withBlankOptionals = mintOriginBlockSchema.safeParse(
      buildValidMintPayload({
        initialWeightKg: 2400,
        areaM2: '   ',
        dimensionsCm: '  ',
        notes: '\n  ',
      }),
    );
    expect(withBlankOptionals.success).toBe(true);
    if (withBlankOptionals.success) {
      expect(withBlankOptionals.data.initialWeightKg).toBe(2400);
      expect(withBlankOptionals.data.areaM2).toBeNull();
      expect(withBlankOptionals.data.dimensionsCm).toBeNull();
      expect(withBlankOptionals.data.notes).toBeNull();
    }

    const withFullOptionals = mintOriginBlockSchema.safeParse(
      buildValidMintPayload({
        areaM2: '18.75',
        dimensionsCm: '  220 x 140 x 90  ',
        notes: '  Bloco extraído sem fissuras visíveis.  ',
      }),
    );
    expect(withFullOptionals.success).toBe(true);
    if (withFullOptionals.success) {
      expect(withFullOptionals.data.areaM2).toBe(18.75);
      expect(withFullOptionals.data.dimensionsCm).toBe('220 x 140 x 90');
      expect(withFullOptionals.data.notes).toBe('Bloco extraído sem fissuras visíveis.');
    }
  });

  it('rejects non-positive/blank/non-numeric weights, invalid areaM2, short texts, and non-UUID keys', () => {
    for (const badWeight of [0, -10, '', '   ', 'abc', Infinity, Number.NaN, 500001, null]) {
      const res = mintOriginBlockSchema.safeParse(
        buildValidMintPayload({ initialWeightKg: badWeight }),
      );
      expect(res.success).toBe(false);
    }

    for (const badArea of ['abc', 0, -2.5, Infinity, 100001]) {
      const res = mintOriginBlockSchema.safeParse(buildValidMintPayload({ areaM2: badArea }));
      expect(res.success).toBe(false);
    }

    for (const badText of ['', ' ', 'A']) {
      expect(
        mintOriginBlockSchema.safeParse(buildValidMintPayload({ stoneVariety: badText })).success,
      ).toBe(false);
      expect(
        mintOriginBlockSchema.safeParse(buildValidMintPayload({ quarryLotRef: badText })).success,
      ).toBe(false);
    }

    for (const badUuid of ['', 'nao-e-uuid', '12345']) {
      expect(
        mintOriginBlockSchema.safeParse(buildValidMintPayload({ idempotencyKey: badUuid })).success,
      ).toBe(false);
    }
  });
});
