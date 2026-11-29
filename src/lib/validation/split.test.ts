// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_SPLIT_BATCH_CHILDREN,
  MIN_EQUAL_SPLIT_PARTS,
  PRODUCT_CLASS_PRESETS,
  QUARTZITE_DENSITY_MAX_KG_M3,
  QUARTZITE_DENSITY_MIN_KG_M3,
  QUARTZITE_DENSITY_NOMINAL_KG_M3,
  SCRAP_CLOSEOUT_MIN_KG,
  SCRAP_CLOSEOUT_MIN_RATIO,
  calculateQuartziteDensityKgM3,
  closeCertificateRemainderSchema,
  computeBlockMassBalance,
  computeEqualSplitDistribution,
  formatWeightKgInput,
  isScrapCloseoutRecommended,
  splitCertificateSchema,
  splitChildItemSchema,
  validateQuartziteDensityBounds,
} from './split';

const VALID_PARENT_ID = '30000000-0000-4000-8000-000000000001';
const VALID_IDEMPOTENCY_KEY = '20000000-0000-4000-8000-000000000002';

function buildValidChild(overrides: Record<string, unknown> = {}) {
  return {
    stoneVariety: '  Pedra São Thomé Branca — Chapa Serrada  ',
    weightKg: '265',
    areaM2: '5',
    thicknessMm: '20',
    dimensionsCm: '  100 x 50 x 2  ',
    pieceCount: '10',
    notes: '  Lote serrado na serra diamantada 02  ',
    ...overrides,
  };
}

describe('Split validation, quartzite density, and mass-balance math (src/lib/validation/split.ts)', () => {
  it('stays isomorphic with zero server-only or Node built-in imports', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/validation/split.ts'),
      'utf8',
    );
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toContain('@/lib/supabase/server');
    expect(source).not.toContain('@/lib/supabase/admin');
  });

  it('exposes locked quartzite physical constants and product class presets', () => {
    expect(QUARTZITE_DENSITY_MIN_KG_M3).toBe(2200);
    expect(QUARTZITE_DENSITY_NOMINAL_KG_M3).toBe(2650);
    expect(QUARTZITE_DENSITY_MAX_KG_M3).toBe(3100);
    expect(SCRAP_CLOSEOUT_MIN_KG).toBe(50);
    expect(SCRAP_CLOSEOUT_MIN_RATIO).toBe(0.05);
    expect(MAX_SPLIT_BATCH_CHILDREN).toBe(50);

    expect(PRODUCT_CLASS_PRESETS.length).toBeGreaterThanOrEqual(4);
    const ids = PRODUCT_CLASS_PRESETS.map((preset) => preset.id);
    expect(ids).toEqual(['serrada', 'calibrada', 'filete', 'caco']);

    const caco = PRODUCT_CLASS_PRESETS.find((preset) => preset.id === 'caco');
    expect(caco?.supportsThickness).toBe(false);
    expect(caco?.suggestedThicknessMm).toBeNull();
  });

  it('validates quartzite density inside [2200, 3100] kg/m³, rejects out-of-bounds yield, and marks omitted area/thickness as not_applicable', () => {
    // 265 kg / (5 m2 * 0.020 m) = 2650 kg/m3
    expect(
      calculateQuartziteDensityKgM3({ weightKg: 265, areaM2: 5, thicknessMm: 20 }),
    ).toBeCloseTo(2650, 4);

    const nominal = validateQuartziteDensityBounds({
      weightKg: 265,
      areaM2: 5,
      thicknessMm: 20,
    });
    expect(nominal.valid).toBe(true);
    expect(nominal.status).toBe('valid');
    expect(nominal.densityKgM3).toBe(2650);
    expect(nominal.message).toBeNull();

    // Lower and upper inclusive boundaries (2200 and 3100)
    expect(
      validateQuartziteDensityBounds({ weightKg: 220, areaM2: 5, thicknessMm: 20 }),
    ).toMatchObject({ valid: true, status: 'valid', densityKgM3: 2200 });
    expect(
      validateQuartziteDensityBounds({ weightKg: 310, areaM2: 5, thicknessMm: 20 }),
    ).toMatchObject({ valid: true, status: 'valid', densityKgM3: 3100 });

    // Too light: 100 kg / (5 * 0.020) = 1000 kg/m3 < 2200
    const tooLight = validateQuartziteDensityBounds({
      weightKg: 100,
      areaM2: 5,
      thicknessMm: 20,
    });
    expect(tooLight.valid).toBe(false);
    expect(tooLight.status).toBe('out_of_bounds');
    expect(tooLight.densityKgM3).toBe(1000);
    expect(tooLight.message).toMatch(/2\.?200/);

    // Too heavy: 400 kg / (5 * 0.020) = 4000 kg/m3 > 3100
    const tooHeavy = validateQuartziteDensityBounds({
      weightKg: 400,
      areaM2: 5,
      thicknessMm: 20,
    });
    expect(tooHeavy.valid).toBe(false);
    expect(tooHeavy.status).toBe('out_of_bounds');
    expect(tooHeavy.densityKgM3).toBe(4000);
    expect(tooHeavy.message).toMatch(/3\.?100/);

    // Irregular caco (thicknessMm or areaM2 omitted)
    expect(
      calculateQuartziteDensityKgM3({ weightKg: 120, areaM2: 4, thicknessMm: null }),
    ).toBeNull();
    expect(
      validateQuartziteDensityBounds({ weightKg: 120, areaM2: 4, thicknessMm: null }),
    ).toEqual({
      valid: true,
      status: 'not_applicable',
      densityKgM3: null,
      message: null,
    });
    expect(
      validateQuartziteDensityBounds({ weightKg: 120, areaM2: null, thicknessMm: 20 }),
    ).toEqual({
      valid: true,
      status: 'not_applicable',
      densityKgM3: null,
      message: null,
    });
  });

  it('validates splitChildItemSchema preprocessing, blank-to-null optionals, integer pieceCount, and density superRefine', () => {
    const calibrated = splitChildItemSchema.safeParse(buildValidChild());
    expect(calibrated.success).toBe(true);
    if (calibrated.success) {
      expect(calibrated.data).toEqual({
        stoneVariety: 'Pedra São Thomé Branca — Chapa Serrada',
        weightKg: 265,
        areaM2: 5,
        thicknessMm: 20,
        dimensionsCm: '100 x 50 x 2',
        pieceCount: 10,
        notes: 'Lote serrado na serra diamantada 02',
      });
    }

    const caco = splitChildItemSchema.safeParse(
      buildValidChild({
        stoneVariety: 'Pedra São Thomé Branca — Caco irregular',
        weightKg: 180,
        areaM2: '  ',
        thicknessMm: '',
        dimensionsCm: '   ',
        pieceCount: null,
        notes: '\n  ',
      }),
    );
    expect(caco.success).toBe(true);
    if (caco.success) {
      expect(caco.data.areaM2).toBeNull();
      expect(caco.data.thicknessMm).toBeNull();
      expect(caco.data.dimensionsCm).toBeNull();
      expect(caco.data.pieceCount).toBeNull();
      expect(caco.data.notes).toBeNull();
    }

    // Rejects decimal or non-positive pieceCount
    expect(
      splitChildItemSchema.safeParse(buildValidChild({ pieceCount: '10.5' })).success,
    ).toBe(false);
    expect(
      splitChildItemSchema.safeParse(buildValidChild({ pieceCount: 0 })).success,
    ).toBe(false);

    // Rejects impossible quartzite yield when both areaM2 and thicknessMm are given
    const impossibleYield = splitChildItemSchema.safeParse(
      buildValidChild({ weightKg: '50', areaM2: '10', thicknessMm: '20' }),
    );
    expect(impossibleYield.success).toBe(false);
  });

  it('validates splitCertificateSchema batch cap (1..50), declaredWasteKg >= 0, and UUID keys', () => {
    const validBatch = splitCertificateSchema.safeParse({
      parentCertificateId: VALID_PARENT_ID,
      children: [buildValidChild()],
      declaredWasteKg: '',
      notes: '   ',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(validBatch.success).toBe(true);
    if (validBatch.success) {
      expect(validBatch.data.declaredWasteKg).toBe(0);
      expect(validBatch.data.notes).toBeNull();
    }

    expect(
      splitCertificateSchema.safeParse({
        parentCertificateId: VALID_PARENT_ID,
        children: [],
        declaredWasteKg: 0,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(false);

    const fiftyOneChildren = Array.from({ length: 51 }, () => buildValidChild());
    expect(
      splitCertificateSchema.safeParse({
        parentCertificateId: VALID_PARENT_ID,
        children: fiftyOneChildren,
        declaredWasteKg: 0,
        idempotencyKey: VALID_IDEMPOTENCY_KEY,
      }).success,
    ).toBe(false);

    for (const badWaste of [-1, 'abc', Number.NaN, Infinity]) {
      expect(
        splitCertificateSchema.safeParse({
          parentCertificateId: VALID_PARENT_ID,
          children: [buildValidChild()],
          declaredWasteKg: badWaste,
          idempotencyKey: VALID_IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    }

    expect(
      splitCertificateSchema.safeParse({
        parentCertificateId: 'invalido',
        children: [buildValidChild()],
        declaredWasteKg: 0,
        idempotencyKey: 'invalido',
      }).success,
    ).toBe(false);
  });

  it('enforces >= 5-char trimmed reason in closeCertificateRemainderSchema', () => {
    for (const badReason of [undefined, null, '', '    ', 'abcd', '  12  ', 'x'.repeat(501)]) {
      expect(
        closeCertificateRemainderSchema.safeParse({
          parentCertificateId: VALID_PARENT_ID,
          reason: badReason,
          idempotencyKey: VALID_IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    }

    const valid = closeCertificateRemainderSchema.safeParse({
      parentCertificateId: VALID_PARENT_ID,
      reason: '  Aparas e pó de serra sem aproveitamento comercial.  ',
      idempotencyKey: VALID_IDEMPOTENCY_KEY,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.reason).toBe('Aparas e pó de serra sem aproveitamento comercial.');
    }
  });

  it('computes block mass balance percentages, remaining balance, over-allocation, and scrap closeout recommendation (< 5% or < 50 kg)', () => {
    const balance = computeBlockMassBalance({
      initialWeightKg: 1000,
      alreadyAllocatedKg: 400,
      alreadyWasteKg: 50,
      pendingChildrenKg: 480,
      pendingWasteKg: 30,
    });

    expect(balance).toMatchObject({
      initialWeightKg: 1000,
      alreadyAllocatedKg: 400,
      alreadyWasteKg: 50,
      alreadyUsedKg: 450,
      pendingChildrenKg: 480,
      pendingWasteKg: 30,
      totalAllocatedAfterKg: 880,
      totalWasteAfterKg: 80,
      totalCommittedAfterKg: 960,
      remainingBeforeKg: 550,
      remainingAfterKg: 40,
      overAllocated: false,
      overAllocatedKg: 0,
      wouldExhaust: false,
      scrapCloseoutRecommended: true,
    });
    expect(balance.alreadyAllocatedPercent).toBeCloseTo(40, 2);
    expect(balance.alreadyWastePercent).toBeCloseTo(5, 2);
    expect(balance.pendingChildrenPercent).toBeCloseTo(48, 2);
    expect(balance.pendingWastePercent).toBeCloseTo(3, 2);
    expect(balance.remainingPercent).toBeCloseTo(4, 2);

    const exactExhaust = computeBlockMassBalance({
      initialWeightKg: 1000,
      alreadyAllocatedKg: 500,
      alreadyWasteKg: 0,
      pendingChildrenKg: 450,
      pendingWasteKg: 50,
    });
    expect(exactExhaust.remainingAfterKg).toBe(0);
    expect(exactExhaust.wouldExhaust).toBe(true);
    expect(exactExhaust.overAllocated).toBe(false);
    expect(exactExhaust.scrapCloseoutRecommended).toBe(false);

    const overAllocated = computeBlockMassBalance({
      initialWeightKg: 1000,
      alreadyAllocatedKg: 700,
      alreadyWasteKg: 50,
      pendingChildrenKg: 300,
      pendingWasteKg: 10,
    });
    expect(overAllocated.overAllocated).toBe(true);
    expect(overAllocated.overAllocatedKg).toBe(60);
    expect(overAllocated.remainingAfterKg).toBe(0);
    expect(overAllocated.wouldExhaust).toBe(false);
    expect(overAllocated.scrapCloseoutRecommended).toBe(false);

    // isScrapCloseoutRecommended direct checks: < 5% OR < 50 kg (when > 0)
    expect(isScrapCloseoutRecommended({ initialWeightKg: 2000, remainingWeightKg: 99 })).toBe(true);
    expect(isScrapCloseoutRecommended({ initialWeightKg: 2000, remainingWeightKg: 100 })).toBe(false);
    expect(isScrapCloseoutRecommended({ initialWeightKg: 500, remainingWeightKg: 49 })).toBe(true);
    expect(isScrapCloseoutRecommended({ initialWeightKg: 500, remainingWeightKg: 50 })).toBe(false);
    expect(isScrapCloseoutRecommended({ initialWeightKg: 1000, remainingWeightKg: 0 })).toBe(false);
  });

  it('computes equal-split distribution in integer grams without over-allocating and formats weights', () => {
    expect(MIN_EQUAL_SPLIT_PARTS).toBe(2);
    expect(formatWeightKgInput(162.5)).toBe('162.5');
    expect(formatWeightKgInput(150.0)).toBe('150');
    expect(formatWeightKgInput(333.3334)).toBe('333.333');
    expect(formatWeightKgInput(0)).toBe('');

    const exact = computeEqualSplitDistribution({ totalWeightKg: 650, parts: 4 });
    expect(exact).toEqual({
      valid: true,
      parts: 4,
      totalWeightKg: 650,
      weightPerPartKg: 162.5,
      allocatedTotalKg: 650,
      roundingRemainderKg: 0,
      weightsKg: [162.5, 162.5, 162.5, 162.5],
      error: null,
    });

    const floorWithRemainder = computeEqualSplitDistribution({
      totalWeightKg: 1000,
      parts: 3,
    });
    expect(floorWithRemainder).toEqual({
      valid: true,
      parts: 3,
      totalWeightKg: 1000,
      weightPerPartKg: 333.333,
      allocatedTotalKg: 999.999,
      roundingRemainderKg: 0.001,
      weightsKg: [333.333, 333.333, 333.333],
      error: null,
    });

    expect(computeEqualSplitDistribution({ totalWeightKg: 650, parts: 1 }).valid).toBe(false);
    expect(computeEqualSplitDistribution({ totalWeightKg: 650, parts: 51 }).valid).toBe(false);
    expect(computeEqualSplitDistribution({ totalWeightKg: 650, parts: 2.5 }).valid).toBe(false);
    expect(computeEqualSplitDistribution({ totalWeightKg: 0, parts: 4 }).valid).toBe(false);
    expect(computeEqualSplitDistribution({ totalWeightKg: -10, parts: 4 }).valid).toBe(false);
    expect(computeEqualSplitDistribution({ totalWeightKg: 0.002, parts: 3 }).valid).toBe(false);
  });
});
