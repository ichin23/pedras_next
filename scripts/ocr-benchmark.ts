import fs from 'node:fs';
import path from 'node:path';
import { runOcrBenchmarkForImage } from '../src/lib/ocr/registry';
import type { OcrMimeType, OcrProviderId, OcrProviderResult } from '../src/lib/ocr/types';

export type StoneSurface = 'rough' | 'sawn';
export type StoneCondition = 'dry' | 'wet' | 'dusty';
export type LightingMode = 'shade' | 'glare';
export type DeviceClass = 'ios' | 'android' | 'whatsapp';

export interface StoneDatasetItem {
  id: string;
  filename: string;
  imagePath: string;
  groundTruthCode: string;
  formattedCode: string;
  surface: StoneSurface;
  condition: StoneCondition;
  lighting: LightingMode;
  device: DeviceClass;
}

export interface StoneDatasetManifest {
  generatedAt: string;
  codeLength: number;
  syntheticDisclaimer?: boolean;
  items: StoneDatasetItem[];
}

export interface StratifiedBucketMetrics {
  total: number;
  exactMatchCount: number;
  exactMatchRate: number;
  dammValidCount: number;
  dammValidRate: number;
  dammValidFalsePositiveCount: number;
  editDistanceLe1Count: number;
  editDistanceLe1Rate: number;
}

export interface ProviderBenchmarkSummary {
  providerId: OcrProviderId;
  label: string;
  status: 'executed' | 'not_configured' | 'error';
  skippedReason?: string;
  totalImages: number;
  executedCount: number;
  errorCount: number;
  exactMatchCount: number;
  exactMatchRate: number;
  dammValidCount: number;
  dammValidRate: number;
  dammValidAndExactCount: number;
  dammValidFalsePositiveCount: number;
  editDistanceLe1Count: number;
  editDistanceLe1Rate: number;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  estimatedCostBrlPer1k: number;
  stratified: {
    bySurface: Record<string, StratifiedBucketMetrics>;
    byCondition: Record<string, StratifiedBucketMetrics>;
    byLighting: Record<string, StratifiedBucketMetrics>;
    byDevice: Record<string, StratifiedBucketMetrics>;
  };
}

interface ImageSampleRecord {
  item: StoneDatasetItem;
  bytes: number;
  results: OcrProviderResult[];
}

interface CliArgs {
  manifestPath: string;
  outJsonPath: string;
}

function parseArgs(argv: string[]): CliArgs {
  let manifestPath = 'spikes/ocr/dataset/manifest.json';
  let outJsonPath = 'spikes/ocr/results/latest-benchmark.json';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--manifest' && argv[i + 1]) {
      manifestPath = argv[i + 1];
      i += 1;
    } else if (arg === '--out-json' && argv[i + 1]) {
      outJsonPath = argv[i + 1];
      i += 1;
    }
  }

  return { manifestPath, outJsonPath };
}

function inferMimeType(imagePath: string): OcrMimeType {
  const ext = path.extname(imagePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

function roundRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number((numerator / denominator).toFixed(4));
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const index = Math.max(0, Math.min(sorted.length - 1, rank));
  return Math.round(sorted[index]);
}

function computeBucketMetrics(
  records: Array<{ item: StoneDatasetItem; result: OcrProviderResult }>,
): StratifiedBucketMetrics {
  const total = records.length;
  let exactMatchCount = 0;
  let dammValidCount = 0;
  let dammValidFalsePositiveCount = 0;
  let editDistanceLe1Count = 0;

  for (const { result } of records) {
    if (result.exactMatch) {
      exactMatchCount += 1;
    }
    if (result.validDamm) {
      dammValidCount += 1;
      if (!result.exactMatch) {
        dammValidFalsePositiveCount += 1;
      }
    }
    if (result.editDistance !== null && result.editDistance <= 1) {
      editDistanceLe1Count += 1;
    }
  }

  return {
    total,
    exactMatchCount,
    exactMatchRate: roundRate(exactMatchCount, total),
    dammValidCount,
    dammValidRate: roundRate(dammValidCount, total),
    dammValidFalsePositiveCount,
    editDistanceLe1Count,
    editDistanceLe1Rate: roundRate(editDistanceLe1Count, total),
  };
}

function groupByDimension(
  records: Array<{ item: StoneDatasetItem; result: OcrProviderResult }>,
  selector: (item: StoneDatasetItem) => string,
): Record<string, StratifiedBucketMetrics> {
  const groups = new Map<string, Array<{ item: StoneDatasetItem; result: OcrProviderResult }>>();
  for (const record of records) {
    const key = selector(record.item);
    const list = groups.get(key) ?? [];
    list.push(record);
    groups.set(key, list);
  }

  const output: Record<string, StratifiedBucketMetrics> = {};
  for (const [key, groupRecords] of groups.entries()) {
    output[key] = computeBucketMetrics(groupRecords);
  }
  return output;
}

function summarizeProvider(
  providerId: OcrProviderId,
  samples: ImageSampleRecord[],
): ProviderBenchmarkSummary {
  const paired = samples
    .map((sample) => {
      const result = sample.results.find((r) => r.providerId === providerId);
      return result ? { item: sample.item, result } : null;
    })
    .filter((entry): entry is { item: StoneDatasetItem; result: OcrProviderResult } => entry !== null);

  const totalImages = paired.length;
  const first = paired[0]?.result;
  const label = first?.label ?? providerId;
  const estimatedCostBrlPer1k = first?.estimatedCostBrlPer1k ?? 0;

  const executedRecords = paired.filter((p) => p.result.enabled && !p.result.error);
  const disabledRecords = paired.filter((p) => !p.result.enabled);
  const errorRecords = paired.filter((p) => p.result.enabled && Boolean(p.result.error));

  let status: ProviderBenchmarkSummary['status'] = 'executed';
  let skippedReason: string | undefined;

  if (totalImages > 0 && disabledRecords.length === totalImages) {
    status = 'not_configured';
    skippedReason = disabledRecords[0]?.result.skippedReason;
  } else if (executedRecords.length === 0 && errorRecords.length > 0) {
    status = 'error';
    skippedReason = errorRecords[0]?.result.error;
  }

  let exactMatchCount = 0;
  let dammValidCount = 0;
  let dammValidAndExactCount = 0;
  let dammValidFalsePositiveCount = 0;
  let editDistanceLe1Count = 0;

  for (const { result } of paired) {
    if (result.exactMatch) {
      exactMatchCount += 1;
    }
    if (result.validDamm) {
      dammValidCount += 1;
      if (result.exactMatch) {
        dammValidAndExactCount += 1;
      } else {
        dammValidFalsePositiveCount += 1;
      }
    }
    if (result.editDistance !== null && result.editDistance <= 1) {
      editDistanceLe1Count += 1;
    }
  }

  const latencies = executedRecords.map((p) => p.result.latencyMs);

  return {
    providerId,
    label,
    status,
    ...(skippedReason ? { skippedReason } : {}),
    totalImages,
    executedCount: executedRecords.length,
    errorCount: errorRecords.length,
    exactMatchCount,
    exactMatchRate: roundRate(exactMatchCount, totalImages),
    dammValidCount,
    dammValidRate: roundRate(dammValidCount, totalImages),
    dammValidAndExactCount,
    dammValidFalsePositiveCount,
    editDistanceLe1Count,
    editDistanceLe1Rate: roundRate(editDistanceLe1Count, totalImages),
    p50LatencyMs: percentile(latencies, 50),
    p95LatencyMs: percentile(latencies, 95),
    estimatedCostBrlPer1k,
    stratified: {
      bySurface: groupByDimension(paired, (item) => item.surface),
      byCondition: groupByDimension(paired, (item) => item.condition),
      byLighting: groupByDimension(paired, (item) => item.lighting),
      byDevice: groupByDimension(paired, (item) => item.device),
    },
  };
}

function pct(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

async function main(): Promise<void> {
  const { manifestPath, outJsonPath } = parseArgs(process.argv.slice(2));
  const resolvedManifest = path.resolve(process.cwd(), manifestPath);
  const rawManifest = fs.readFileSync(resolvedManifest, 'utf8');
  const manifest = JSON.parse(rawManifest) as StoneDatasetManifest;

  if (!Array.isArray(manifest.items) || manifest.items.length === 0) {
    throw new Error(`Manifesto sem itens válidos em ${manifestPath}.`);
  }

  const samples: ImageSampleRecord[] = [];

  for (const item of manifest.items) {
    const resolvedImage = path.resolve(process.cwd(), item.imagePath);
    const buffer = new Uint8Array(fs.readFileSync(resolvedImage));
    const mimeType = inferMimeType(resolvedImage);

    // Run sequentially per image to prevent worker thread contention skewing p50/p95 latencies
    const results = await runOcrBenchmarkForImage(
      {
        buffer,
        mimeType,
        codeLength: manifest.codeLength,
        expectedCode: item.groundTruthCode,
      },
      { includeDisabled: true },
    );

    samples.push({
      item,
      bytes: buffer.byteLength,
      results,
    });
  }

  const providerIds: OcrProviderId[] = ['google-vision', 'gemini', 'tesseract'];
  const providers = providerIds.map((id) => summarizeProvider(id, samples));

  const report = {
    executedAt: new Date().toISOString(),
    manifestPath,
    syntheticDisclaimer: Boolean(manifest.syntheticDisclaimer),
    codeLength: manifest.codeLength,
    totalImages: samples.length,
    providers,
    samples: samples.map((sample) => ({
      id: sample.item.id,
      groundTruthCode: sample.item.groundTruthCode,
      formattedCode: sample.item.formattedCode,
      surface: sample.item.surface,
      condition: sample.item.condition,
      lighting: sample.item.lighting,
      device: sample.item.device,
      bytes: sample.bytes,
      results: sample.results.map((r) => ({
        providerId: r.providerId,
        enabled: r.enabled,
        skippedReason: r.skippedReason,
        error: r.error,
        rawText: r.rawText,
        normalizedDigits: r.normalizedDigits,
        validDamm: r.validDamm,
        exactMatch: r.exactMatch,
        editDistance: r.editDistance,
        latencyMs: r.latencyMs,
      })),
    })),
  };

  const resolvedOut = path.resolve(process.cwd(), outJsonPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.writeFileSync(resolvedOut, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  console.log(`\n=== Benchmark OCR (${samples.length} amostras, código ${manifest.codeLength} dígitos) ===`);
  console.log(
    'Provedor'.padEnd(36),
    'Status'.padEnd(16),
    'Exact'.padEnd(10),
    'DammValid'.padEnd(11),
    'DammFP'.padEnd(8),
    'Edit<=1'.padEnd(10),
    'p50/p95 ms'.padEnd(14),
    'R$/1k',
  );
  console.log('-'.repeat(112));

  for (const summary of providers) {
    const latencyStr =
      summary.p50LatencyMs !== null && summary.p95LatencyMs !== null
        ? `${summary.p50LatencyMs}/${summary.p95LatencyMs}`
        : '—';
    console.log(
      summary.label.padEnd(36),
      summary.status.padEnd(16),
      `${summary.exactMatchCount}/${summary.totalImages} (${pct(summary.exactMatchRate)})`.padEnd(10),
      pct(summary.dammValidRate).padEnd(11),
      String(summary.dammValidFalsePositiveCount).padEnd(8),
      pct(summary.editDistanceLe1Rate).padEnd(10),
      latencyStr.padEnd(14),
      `R$ ${summary.estimatedCostBrlPer1k.toFixed(2)}`,
    );
  }

  for (const summary of providers) {
    if (summary.status !== 'executed') continue;
    console.log(`\nEstratificação — ${summary.label}:`);
    for (const [groupName, buckets] of [
      ['Superfície', summary.stratified.bySurface],
      ['Condição', summary.stratified.byCondition],
      ['Iluminação', summary.stratified.byLighting],
      ['Dispositivo', summary.stratified.byDevice],
    ] as const) {
      const parts = Object.entries(buckets).map(
        ([k, b]) =>
          `${k}=${b.exactMatchCount}/${b.total} (${pct(b.exactMatchRate)}, edit<=1 ${pct(b.editDistanceLe1Rate)}, FP=${b.dammValidFalsePositiveCount})`,
      );
      console.log(`  ${groupName}: ${parts.join(' | ')}`);
    }
  }

  console.log(`\nRelatório JSON salvo em ${outJsonPath}`);
}

main().catch((error) => {
  console.error('Erro ao executar benchmark OCR:', error);
  process.exit(1);
});
