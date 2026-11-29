import { z } from 'zod';

export const QUARTZITE_DENSITY_MIN_KG_M3 = 2200;
export const QUARTZITE_DENSITY_NOMINAL_KG_M3 = 2650;
export const QUARTZITE_DENSITY_MAX_KG_M3 = 3100;

export const SCRAP_CLOSEOUT_MIN_KG = 50;
export const SCRAP_CLOSEOUT_MIN_RATIO = 0.05;
export const MIN_EQUAL_SPLIT_PARTS = 2;
export const MAX_SPLIT_BATCH_CHILDREN = 50;

export type ProductClassId = 'serrada' | 'calibrada' | 'filete' | 'caco';

export interface ProductClassPreset {
  id: ProductClassId;
  label: string;
  defaultVarietySuffix: string;
  supportsThickness: boolean;
  suggestedThicknessMm: number | null;
  helperText: string;
}

export const PRODUCT_CLASS_PRESETS: readonly ProductClassPreset[] = [
  {
    id: 'serrada',
    label: 'Serrada',
    defaultVarietySuffix: 'Chapa Serrada',
    supportsThickness: true,
    suggestedThicknessMm: 20,
    helperText:
      'Chapas ou peças serradas com espessura controlada (validação de densidade entre 2.200 e 3.100 kg/m³).',
  },
  {
    id: 'calibrada',
    label: 'Calibrada',
    defaultVarietySuffix: 'Laje Calibrada',
    supportsThickness: true,
    suggestedThicknessMm: 15,
    helperText:
      'Lajes e pisos calibrados para assentamento uniforme (validação de densidade ativa com área e espessura).',
  },
  {
    id: 'filete',
    label: 'Filete / Canjiquinha',
    defaultVarietySuffix: 'Filete / Canjiquinha',
    supportsThickness: true,
    suggestedThicknessMm: 12,
    helperText:
      'Tiras para revestimento de parede; informe área e espessura média ou deixe em branco se vendido por peso.',
  },
  {
    id: 'caco',
    label: 'Caco irregular',
    defaultVarietySuffix: 'Caco Irregular',
    supportsThickness: false,
    suggestedThicknessMm: null,
    helperText:
      'Cacos irregulares sem espessura uniforme: a espessura pode ficar em branco mantendo o controle estrito em kg.',
  },
] as const;

export type DensityValidationStatus = 'valid' | 'out_of_bounds' | 'not_applicable';

export interface DensityValidationResult {
  valid: boolean;
  status: DensityValidationStatus;
  densityKgM3: number | null;
  message: string | null;
}

export interface QuartziteDensityInput {
  weightKg: number;
  areaM2: number | null | undefined;
  thicknessMm: number | null | undefined;
}

export interface BlockMassBalanceInput {
  initialWeightKg: number;
  alreadyAllocatedKg?: number;
  alreadyWasteKg?: number;
  pendingChildrenKg?: number;
  pendingWasteKg?: number;
}

export interface BlockMassBalanceResult {
  initialWeightKg: number;
  alreadyAllocatedKg: number;
  alreadyWasteKg: number;
  alreadyUsedKg: number;
  pendingChildrenKg: number;
  pendingWasteKg: number;
  totalAllocatedAfterKg: number;
  totalWasteAfterKg: number;
  totalCommittedAfterKg: number;
  remainingBeforeKg: number;
  remainingAfterKg: number;
  alreadyAllocatedPercent: number;
  alreadyWastePercent: number;
  pendingChildrenPercent: number;
  pendingWastePercent: number;
  totalCommittedPercent: number;
  remainingPercent: number;
  overAllocated: boolean;
  overAllocatedKg: number;
  wouldExhaust: boolean;
  scrapCloseoutRecommended: boolean;
}

function roundKg(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 1000) / 1000;
}

function roundPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

function toRatioPercent(partKg: number, totalKg: number): number {
  if (totalKg <= 0 || partKg <= 0) {
    return 0;
  }
  return roundPercent(Math.min(100, (partKg / totalKg) * 100));
}

export function calculateQuartziteDensityKgM3({
  weightKg,
  areaM2,
  thicknessMm,
}: QuartziteDensityInput): number | null {
  if (
    areaM2 === null ||
    areaM2 === undefined ||
    thicknessMm === null ||
    thicknessMm === undefined
  ) {
    return null;
  }
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(areaM2) ||
    !Number.isFinite(thicknessMm) ||
    weightKg <= 0 ||
    areaM2 <= 0 ||
    thicknessMm <= 0
  ) {
    return null;
  }

  return weightKg / (areaM2 * (thicknessMm / 1000));
}

export function validateQuartziteDensityBounds(
  input: QuartziteDensityInput,
): DensityValidationResult {
  if (
    input.areaM2 === null ||
    input.areaM2 === undefined ||
    input.thicknessMm === null ||
    input.thicknessMm === undefined
  ) {
    return {
      valid: true,
      status: 'not_applicable',
      densityKgM3: null,
      message: null,
    };
  }

  const density = calculateQuartziteDensityKgM3(input);
  if (density === null) {
    return {
      valid: false,
      status: 'out_of_bounds',
      densityKgM3: null,
      message:
        'Peso, área e espessura devem ser positivos e finitos para validar a densidade do quartzito.',
    };
  }

  const roundedDensity = Math.round(density * 100) / 100;

  if (
    density < QUARTZITE_DENSITY_MIN_KG_M3 ||
    density > QUARTZITE_DENSITY_MAX_KG_M3
  ) {
    return {
      valid: false,
      status: 'out_of_bounds',
      densityKgM3: roundedDensity,
      message: `Densidade aparente calculada (${roundedDensity.toFixed(0)} kg/m³) fora da faixa física do quartzito São Thomé (2.200 a 3.100 kg/m³). Revise peso, área e espessura.`,
    };
  }

  return {
    valid: true,
    status: 'valid',
    densityKgM3: roundedDensity,
    message: null,
  };
}

export function isScrapCloseoutRecommended({
  initialWeightKg,
  remainingWeightKg,
}: {
  initialWeightKg: number;
  remainingWeightKg: number;
}): boolean {
  if (
    !Number.isFinite(initialWeightKg) ||
    !Number.isFinite(remainingWeightKg) ||
    initialWeightKg <= 0 ||
    remainingWeightKg <= 0
  ) {
    return false;
  }

  return (
    remainingWeightKg < SCRAP_CLOSEOUT_MIN_KG ||
    remainingWeightKg / initialWeightKg < SCRAP_CLOSEOUT_MIN_RATIO
  );
}

export function computeBlockMassBalance(
  input: BlockMassBalanceInput,
): BlockMassBalanceResult {
  const initialWeightKg = roundKg(Math.max(0, input.initialWeightKg));
  const alreadyAllocatedKg = roundKg(Math.max(0, input.alreadyAllocatedKg ?? 0));
  const alreadyWasteKg = roundKg(Math.max(0, input.alreadyWasteKg ?? 0));
  const pendingChildrenKg = roundKg(Math.max(0, input.pendingChildrenKg ?? 0));
  const pendingWasteKg = roundKg(Math.max(0, input.pendingWasteKg ?? 0));

  const alreadyUsedKg = roundKg(alreadyAllocatedKg + alreadyWasteKg);
  const totalAllocatedAfterKg = roundKg(alreadyAllocatedKg + pendingChildrenKg);
  const totalWasteAfterKg = roundKg(alreadyWasteKg + pendingWasteKg);
  const totalCommittedAfterKg = roundKg(totalAllocatedAfterKg + totalWasteAfterKg);

  const remainingBeforeKg = roundKg(Math.max(0, initialWeightKg - alreadyUsedKg));
  const rawRemainingAfter = roundKg(initialWeightKg - totalCommittedAfterKg);
  const overAllocated = totalCommittedAfterKg > initialWeightKg;
  const overAllocatedKg = overAllocated
    ? roundKg(totalCommittedAfterKg - initialWeightKg)
    : 0;
  const remainingAfterKg = overAllocated ? 0 : rawRemainingAfter;
  const wouldExhaust = !overAllocated && initialWeightKg > 0 && remainingAfterKg === 0;

  return {
    initialWeightKg,
    alreadyAllocatedKg,
    alreadyWasteKg,
    alreadyUsedKg,
    pendingChildrenKg,
    pendingWasteKg,
    totalAllocatedAfterKg,
    totalWasteAfterKg,
    totalCommittedAfterKg,
    remainingBeforeKg,
    remainingAfterKg,
    alreadyAllocatedPercent: toRatioPercent(alreadyAllocatedKg, initialWeightKg),
    alreadyWastePercent: toRatioPercent(alreadyWasteKg, initialWeightKg),
    pendingChildrenPercent: toRatioPercent(pendingChildrenKg, initialWeightKg),
    pendingWastePercent: toRatioPercent(pendingWasteKg, initialWeightKg),
    totalCommittedPercent:
      initialWeightKg > 0
        ? roundPercent((totalCommittedAfterKg / initialWeightKg) * 100)
        : 0,
    remainingPercent: toRatioPercent(remainingAfterKg, initialWeightKg),
    overAllocated,
    overAllocatedKg,
    wouldExhaust,
    scrapCloseoutRecommended:
      !overAllocated &&
      isScrapCloseoutRecommended({
        initialWeightKg,
        remainingWeightKg: remainingAfterKg,
      }),
  };
}

export interface EqualSplitInput {
  totalWeightKg: number;
  parts: number;
}

export interface EqualSplitResult {
  valid: boolean;
  parts: number;
  totalWeightKg: number;
  weightPerPartKg: number;
  allocatedTotalKg: number;
  roundingRemainderKg: number;
  weightsKg: number[];
  error: string | null;
}

/**
 * Formats a positive weight in kg with up to 3 decimal places for controlled decimal inputs.
 */
export function formatWeightKgInput(weightKg: number): string {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return '';
  }
  return (Math.round(weightKg * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '');
}

/**
 * Splits totalWeightKg into equal parts using integer grams and floor division
 * so the sum of parts never over-allocates the parent block.
 */
export function computeEqualSplitDistribution({
  totalWeightKg,
  parts,
}: EqualSplitInput): EqualSplitResult {
  if (
    !Number.isInteger(parts) ||
    parts < MIN_EQUAL_SPLIT_PARTS ||
    parts > MAX_SPLIT_BATCH_CHILDREN
  ) {
    return {
      valid: false,
      parts,
      totalWeightKg,
      weightPerPartKg: 0,
      allocatedTotalKg: 0,
      roundingRemainderKg: 0,
      weightsKg: [],
      error: `Informe uma quantidade inteira entre ${MIN_EQUAL_SPLIT_PARTS} e ${MAX_SPLIT_BATCH_CHILDREN} pedaços iguais.`,
    };
  }

  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) {
    return {
      valid: false,
      parts,
      totalWeightKg,
      weightPerPartKg: 0,
      allocatedTotalKg: 0,
      roundingRemainderKg: 0,
      weightsKg: [],
      error: 'Informe um peso total positivo para dividir em pedaços iguais.',
    };
  }

  const totalGrams = Math.round(totalWeightKg * 1000);
  const baseGrams = Math.floor(totalGrams / parts);

  if (baseGrams < 1) {
    return {
      valid: false,
      parts,
      totalWeightKg: totalGrams / 1000,
      weightPerPartKg: 0,
      allocatedTotalKg: 0,
      roundingRemainderKg: totalGrams / 1000,
      weightsKg: [],
      error: `O peso disponível dividido por ${parts} resulta em menos de 0,001 kg por pedaço.`,
    };
  }

  const weightPerPartKg = baseGrams / 1000;
  const allocatedTotalKg = (baseGrams * parts) / 1000;
  const roundingRemainderKg = (totalGrams - baseGrams * parts) / 1000;

  return {
    valid: true,
    parts,
    totalWeightKg: totalGrams / 1000,
    weightPerPartKg,
    allocatedTotalKg,
    roundingRemainderKg,
    weightsKg: Array.from({ length: parts }, () => weightPerPartKg),
    error: null,
  };
}

function preprocessRequiredNumber(value: unknown): unknown {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function preprocessOptionalPositiveNumber(value: unknown): unknown {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function preprocessOptionalWasteNumber(value: unknown): unknown {
  if (value === undefined || value === null) {
    return 0;
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return 0;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function normalizeOptionalText(maxLen: number, maxErrorMessage: string) {
  return z
    .string()
    .trim()
    .max(maxLen, maxErrorMessage)
    .optional()
    .nullable()
    .transform((value) => (value && value.length > 0 ? value : null));
}

export const splitChildItemSchema = z
  .object({
    stoneVariety: z
      .string({ error: 'Informe o produto / variedade do lote filho.' })
      .trim()
      .min(2, 'Informe o produto / variedade (mínimo 2 caracteres).')
      .max(120, 'O produto / variedade deve ter no máximo 120 caracteres.'),
    weightKg: z.preprocess(
      preprocessRequiredNumber,
      z
        .number({ error: 'Informe o peso do lote filho em kg.' })
        .finite('O peso do lote filho deve ser um número finito.')
        .gt(0, 'O peso do lote filho deve ser maior que zero.')
        .max(500_000, 'O peso do lote filho não pode exceder 500.000 kg.'),
    ),
    areaM2: z.preprocess(
      preprocessOptionalPositiveNumber,
      z
        .number({ error: 'Informe uma área numérica válida em m².' })
        .finite('A área deve ser um número finito.')
        .gt(0, 'A área deve ser maior que zero.')
        .max(100_000, 'A área não pode exceder 100.000 m².')
        .nullable(),
    ),
    thicknessMm: z.preprocess(
      preprocessOptionalPositiveNumber,
      z
        .number({ error: 'Informe uma espessura numérica válida em mm.' })
        .finite('A espessura deve ser um número finito.')
        .gt(0, 'A espessura deve ser maior que zero.')
        .max(9999.99, 'A espessura não pode exceder 9.999,99 mm.')
        .nullable(),
    ),
    dimensionsCm: normalizeOptionalText(
      120,
      'As dimensões devem ter no máximo 120 caracteres.',
    ),
    pieceCount: z.preprocess(
      preprocessOptionalPositiveNumber,
      z
        .number({ error: 'Informe uma quantidade inteira válida de peças.' })
        .finite('A quantidade de peças deve ser um número finito.')
        .int('A quantidade de peças deve ser um número inteiro.')
        .gt(0, 'A quantidade de peças deve ser maior que zero.')
        .max(2_147_483_647, 'A quantidade de peças excede o limite suportado.')
        .nullable(),
    ),
    notes: normalizeOptionalText(
      500,
      'As observações do lote filho devem ter no máximo 500 caracteres.',
    ),
  })
  .superRefine((data, ctx) => {
    const densityCheck = validateQuartziteDensityBounds({
      weightKg: data.weightKg,
      areaM2: data.areaM2,
      thicknessMm: data.thicknessMm,
    });

    if (!densityCheck.valid && densityCheck.message) {
      ctx.addIssue({
        code: 'custom',
        path: ['areaM2'],
        message: densityCheck.message,
      });
    }
  });

export type SplitChildItemInput = z.infer<typeof splitChildItemSchema>;

export const splitCertificateSchema = z.object({
  parentCertificateId: z.uuid('Identificador do bloco pai inválido.'),
  children: z
    .array(splitChildItemSchema, {
      error: 'Informe ao menos 1 lote filho para desdobramento.',
    })
    .min(1, 'Adicione pelo menos 1 lote filho para desdobramento.')
    .max(
      MAX_SPLIT_BATCH_CHILDREN,
      `Cada operação de desdobramento aceita no máximo ${MAX_SPLIT_BATCH_CHILDREN} lotes filhos.`,
    ),
  declaredWasteKg: z.preprocess(
    preprocessOptionalWasteNumber,
    z
      .number({ error: 'Informe a perda declarada em kg.' })
      .finite('A perda declarada deve ser um número finito.')
      .min(0, 'A perda declarada não pode ser negativa.')
      .max(500_000, 'A perda declarada não pode exceder 500.000 kg.'),
  ),
  notes: normalizeOptionalText(
    500,
    'As observações do desdobramento devem ter no máximo 500 caracteres.',
  ),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type SplitCertificateInput = z.infer<typeof splitCertificateSchema>;

export const closeCertificateRemainderSchema = z.object({
  parentCertificateId: z.uuid('Identificador do bloco inválido.'),
  reason: z
    .string({ error: 'Informe a justificativa do encerramento.' })
    .trim()
    .min(
      5,
      'Informe uma justificativa com pelo menos 5 caracteres para encerrar o saldo residual.',
    )
    .max(500, 'A justificativa deve ter no máximo 500 caracteres.'),
  idempotencyKey: z.uuid('Chave de idempotência inválida.'),
});

export type CloseCertificateRemainderInput = z.infer<
  typeof closeCertificateRemainderSchema
>;
