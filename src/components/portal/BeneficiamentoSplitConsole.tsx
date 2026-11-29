'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  GitBranch,
  Layers,
  LayoutGrid,
  Plus,
  Printer,
  RefreshCw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  closeCertificateRemainderAction,
  getCertificateLineageAction,
  splitCertificateAction,
  type CertificateLineageData,
  type LineageCertificateNode,
  type SplitActionResult,
  type SplitChildCreatedResult,
} from '@/app/painel/desdobrar/actions';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  type BadgeVariant,
} from '@/components/ui/primitives';
import { formatCertificateCode } from '@/lib/damm/damm';
import {
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
} from '@/lib/validation/mint';
import {
  MAX_SPLIT_BATCH_CHILDREN,
  MIN_EQUAL_SPLIT_PARTS,
  PRODUCT_CLASS_PRESETS,
  computeBlockMassBalance,
  computeEqualSplitDistribution,
  formatWeightKgInput,
  isScrapCloseoutRecommended,
  splitCertificateSchema,
  validateQuartziteDensityBounds,
  type ProductClassId,
} from '@/lib/validation/split';
import type { CertificateStatus, CompanyRole, Database } from '@/types/database.types';

export type SplitCertificateRow = Database['public']['Tables']['certificates']['Row'];
export type CertificateSplitRow =
  Database['public']['Tables']['certificate_splits']['Row'];

export interface SplitCounterpartySummary {
  id: string;
  trade_name: string;
  legal_name: string;
  cnpj: string;
  role: CompanyRole;
  municipality: string;
  state_uf: string;
}

export interface BeneficiamentoCompanyContext {
  id: string;
  tradeName: string;
  role?: CompanyRole;
  municipality: string;
  stateUf: string;
}

export interface BeneficiamentoSplitConsoleProps {
  company: BeneficiamentoCompanyContext;
  certificates: SplitCertificateRow[];
  splits: CertificateSplitRow[];
  companyNamesById: Record<string, SplitCounterpartySummary | undefined>;
}

interface ChildDraftRow {
  key: string;
  presetId: ProductClassId;
  stoneVariety: string;
  weightKg: string;
  areaM2: string;
  thicknessMm: string;
  pieceCount: string;
  dimensionsCm: string;
  notes: string;
}

interface ChildStampSlipData {
  certificateCode: string;
  formattedCode: string;
  parentFormattedCode: string | null;
  stoneVariety: string;
  initialWeightKg: number;
  areaM2: number | null;
  thicknessMm: number | null;
  pieceCount: number | null;
  dimensionsCm: string | null;
  originName: string;
  createdAt: string;
}

interface LastSplitBannerData {
  split: NonNullable<SplitActionResult['split']>;
  createdAt: string;
}

interface SplitBatchGroup {
  splitBatchId: string;
  parentCertificateId: string;
  createdAt: string;
  batchWasteWeightKg: number;
  totalAllocatedWeightKg: number;
  notes: string | null;
  items: CertificateSplitRow[];
}

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

const NUMBER_FORMATTER = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 3,
});

const CERTIFICATE_STATUS_BADGE_VARIANT: Record<CertificateStatus, BadgeVariant> = {
  active: 'approved',
  in_transit: 'pending',
  partially_split: 'pending',
  split_exhausted: 'neutral',
  ready_for_claim: 'approved',
  claimed: 'neutral',
  revoked: 'rejected',
};

function createIdempotencyKey(): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoApi.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  throw new Error('Web Crypto API indisponível para gerar chave de idempotência.');
}

function formatSaoPauloDateTime(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return '—';
  }
  return DATE_TIME_FORMATTER.format(parsed);
}

function formatQuantity(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return '—';
  }
  return `${NUMBER_FORMATTER.format(Number(value))} ${unit}`;
}

function parseOptionalPositiveInput(raw: string): number | null | 'invalid' {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 'invalid';
  }
  return parsed;
}

function parseNonNegativeInput(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return parsed;
}

function computeRemainingBalanceKg(cert: SplitCertificateRow): number {
  const remaining =
    Number(cert.initial_weight_kg) -
    Number(cert.allocated_weight_kg) -
    Number(cert.waste_weight_kg);
  return remaining > 0 ? Math.round(remaining * 1000) / 1000 : 0;
}

function resolveOriginCompanyLabel(
  companyNamesById: Record<string, SplitCounterpartySummary | undefined>,
  originCompanyId: string,
): string {
  const origin = companyNamesById?.[originCompanyId];
  if (!origin) {
    return 'Mineradora credenciada (informação cadastral indisponível)';
  }
  return `${origin.trade_name} (${origin.municipality}/${origin.state_uf})`;
}

function createDraftRow(key: string, defaultVariety: string): ChildDraftRow {
  return {
    key,
    presetId: 'serrada',
    stoneVariety: defaultVariety,
    weightKg: '',
    areaM2: '',
    thicknessMm: '',
    pieceCount: '',
    dimensionsCm: '',
    notes: '',
  };
}

function getPresetById(id: ProductClassId) {
  return (
    PRODUCT_CLASS_PRESETS.find((preset) => preset.id === id) ??
    PRODUCT_CLASS_PRESETS[0]
  );
}

export function BeneficiamentoSplitConsole({
  company,
  certificates,
  splits,
  companyNamesById,
}: BeneficiamentoSplitConsoleProps) {
  const router = useRouter();
  const slipTitleId = useId();
  const slipDescId = useId();
  const rowSeqRef = useRef(1);

  const nextRowKey = () => {
    rowSeqRef.current += 1;
    return `child-row-${rowSeqRef.current}`;
  };

  const certificatesById = useMemo(() => {
    const map: Record<string, SplitCertificateRow | undefined> = {};
    for (const cert of certificates) {
      map[cert.id] = cert;
    }
    return map;
  }, [certificates]);

  const splittableParents = useMemo(
    () =>
      certificates.filter(
        (cert) =>
          cert.current_custodian_company_id === company.id &&
          cert.current_stage === 'beneficiamento' &&
          (cert.status === 'active' || cert.status === 'partially_split') &&
          cert.depth < 10,
      ),
    [certificates, company.id],
  );

  const heldInCustody = useMemo(
    () =>
      certificates.filter(
        (cert) =>
          cert.current_custodian_company_id === company.id &&
          cert.current_stage === 'beneficiamento',
      ),
    [certificates, company.id],
  );

  const [selectedParentId, setSelectedParentId] = useState<string>(
    () => splittableParents[0]?.id ?? '',
  );

  const effectiveParent = useMemo(() => {
    return (
      splittableParents.find((cert) => cert.id === selectedParentId) ??
      splittableParents[0] ??
      null
    );
  }, [splittableParents, selectedParentId]);

  const [childRows, setChildRows] = useState<ChildDraftRow[]>(() => [
    createDraftRow('child-row-1', splittableParents[0]?.stone_variety ?? ''),
  ]);
  const [declaredWasteKg, setDeclaredWasteKg] = useState('0');
  const [batchNotes, setBatchNotes] = useState('');

  const [equalSplitOpen, setEqualSplitOpen] = useState(false);
  const [equalParts, setEqualParts] = useState('2');
  const [equalTotalWeightKg, setEqualTotalWeightKg] = useState('');
  const [equalPresetId, setEqualPresetId] = useState<ProductClassId>('serrada');
  const [equalVariety, setEqualVariety] = useState(
    () => splittableParents[0]?.stone_variety ?? '',
  );
  const [equalAreaM2, setEqualAreaM2] = useState('');
  const [equalThicknessMm, setEqualThicknessMm] = useState('');
  const [equalPieceCount, setEqualPieceCount] = useState('');
  const [equalDimensionsCm, setEqualDimensionsCm] = useState('');
  const [equalNotes, setEqualNotes] = useState('');

  const [splitIdempotencyKey, setSplitIdempotencyKey] = useState<string>(() =>
    createIdempotencyKey(),
  );
  const [splitRetryArmed, setSplitRetryArmed] = useState(false);
  const [isSplitting, setIsSplitting] = useState(false);
  const [splitError, setSplitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [lastSplit, setLastSplit] = useState<LastSplitBannerData | null>(null);

  const [stampSlip, setStampSlip] = useState<ChildStampSlipData | null>(null);

  const [closeoutActionKeys, setCloseoutActionKeys] = useState<Record<string, string>>(
    {},
  );
  const [closeoutRetryArmedIds, setCloseoutRetryArmedIds] = useState<
    Record<string, boolean>
  >({});
  const [closeoutModalCert, setCloseoutModalCert] =
    useState<SplitCertificateRow | null>(null);
  const [closeoutReason, setCloseoutReason] = useState('');
  const [closeoutError, setCloseoutError] = useState<string | null>(null);
  const [isClosingRemainder, setIsClosingRemainder] = useState(false);

  const [lineageModalOpen, setLineageModalOpen] = useState(false);
  const [lineageTargetCode, setLineageTargetCode] = useState<string>('');
  const [lineageLoading, setLineageLoading] = useState(false);
  const [lineageError, setLineageError] = useState<string | null>(null);
  const [lineageData, setLineageData] = useState<CertificateLineageData | null>(null);

  useEffect(() => {
    if (!stampSlip) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setStampSlip(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stampSlip]);

  const rowDensityChecks = useMemo(() => {
    return childRows.map((row) => {
      const weight = parseOptionalPositiveInput(row.weightKg);
      const area = parseOptionalPositiveInput(row.areaM2);
      const thickness = parseOptionalPositiveInput(row.thicknessMm);

      if (area === null || thickness === null) {
        return {
          status: 'not_applicable' as const,
          valid: true,
          densityKgM3: null,
          message: null,
        };
      }

      if (weight === null || weight === 'invalid' || area === 'invalid' || thickness === 'invalid') {
        return {
          status: 'not_applicable' as const,
          valid: true,
          densityKgM3: null,
          message: null,
        };
      }

      return validateQuartziteDensityBounds({
        weightKg: weight,
        areaM2: area,
        thicknessMm: thickness,
      });
    });
  }, [childRows]);

  const hasDensityError = rowDensityChecks.some((check) => !check.valid);

  const pendingChildrenKg = useMemo(() => {
    return childRows.reduce((sum, row) => {
      const parsed = parseOptionalPositiveInput(row.weightKg);
      if (typeof parsed === 'number') {
        return sum + parsed;
      }
      return sum;
    }, 0);
  }, [childRows]);

  const parsedPendingWasteKg = useMemo(
    () => parseNonNegativeInput(declaredWasteKg),
    [declaredWasteKg],
  );

  const massBalance = useMemo(() => {
    if (!effectiveParent) {
      return null;
    }
    return computeBlockMassBalance({
      initialWeightKg: Number(effectiveParent.initial_weight_kg),
      alreadyAllocatedKg: Number(effectiveParent.allocated_weight_kg),
      alreadyWasteKg: Number(effectiveParent.waste_weight_kg),
      pendingChildrenKg,
      pendingWasteKg: parsedPendingWasteKg,
    });
  }, [effectiveParent, pendingChildrenKg, parsedPendingWasteKg]);

  const availableWeightForEqualSplitKg = useMemo(() => {
    if (!massBalance) {
      return 0;
    }
    return Math.max(
      0,
      Math.round((massBalance.remainingBeforeKg - parsedPendingWasteKg) * 1000) / 1000,
    );
  }, [massBalance, parsedPendingWasteKg]);

  const equalSplitAnalysis = useMemo(() => {
    const trimmedParts = equalParts.trim();
    const parsedParts = trimmedParts.length > 0 ? Number(trimmedParts) : Number.NaN;
    const isCustomTotal = equalTotalWeightKg.trim().length > 0;
    const parsedTotal = isCustomTotal
      ? parseOptionalPositiveInput(equalTotalWeightKg)
      : availableWeightForEqualSplitKg;

    const totalWeightNumber = typeof parsedTotal === 'number' ? parsedTotal : Number.NaN;
    const baseDistribution = computeEqualSplitDistribution({
      totalWeightKg: totalWeightNumber,
      parts: parsedParts,
    });

    const exceedsAvailable =
      typeof parsedTotal === 'number' &&
      parsedTotal > availableWeightForEqualSplitKg;

    const distributionError = exceedsAvailable
      ? `Peso total informado (${formatQuantity(parsedTotal, 'kg')}) excede o saldo disponível após perda (${formatQuantity(availableWeightForEqualSplitKg, 'kg')}).`
      : baseDistribution.error;

    const distribution = exceedsAvailable
      ? {
          ...baseDistribution,
          valid: false,
          error: distributionError,
        }
      : baseDistribution;

    const area = parseOptionalPositiveInput(equalAreaM2);
    const thickness =
      equalPresetId === 'caco' ? null : parseOptionalPositiveInput(equalThicknessMm);

    const densityCheck =
      !distribution.valid ||
      area === null ||
      thickness === null ||
      area === 'invalid' ||
      thickness === 'invalid'
        ? {
            status: 'not_applicable' as const,
            valid: true,
            densityKgM3: null,
            message: null,
          }
        : validateQuartziteDensityBounds({
            weightKg: distribution.weightPerPartKg,
            areaM2: area,
            thicknessMm: thickness,
          });

    return {
      distribution,
      densityCheck,
      parsedParts,
    };
  }, [
    availableWeightForEqualSplitKg,
    equalAreaM2,
    equalParts,
    equalPresetId,
    equalThicknessMm,
    equalTotalWeightKg,
  ]);

  const splitBatchGroups = useMemo<SplitBatchGroup[]>(() => {
    const groupsById = new Map<string, SplitBatchGroup>();

    for (const split of splits) {
      const existing = groupsById.get(split.split_batch_id);
      const allocated = Number(split.allocated_weight_kg);
      const batchWaste = Number(split.batch_waste_weight_kg);

      if (!existing) {
        groupsById.set(split.split_batch_id, {
          splitBatchId: split.split_batch_id,
          parentCertificateId: split.parent_certificate_id,
          createdAt: split.created_at,
          batchWasteWeightKg: Number.isFinite(batchWaste) ? batchWaste : 0,
          totalAllocatedWeightKg: Number.isFinite(allocated) ? allocated : 0,
          notes: split.notes,
          items: [split],
        });
      } else {
        existing.items.push(split);
        if (Number.isFinite(allocated)) {
          existing.totalAllocatedWeightKg =
            Math.round((existing.totalAllocatedWeightKg + allocated) * 1000) / 1000;
        }
        if (
          new Date(split.created_at).getTime() > new Date(existing.createdAt).getTime()
        ) {
          existing.createdAt = split.created_at;
        }
      }
    }

    return Array.from(groupsById.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [splits]);

  function handleParentChange(nextParentId: string) {
    const prevVariety = effectiveParent?.stone_variety ?? '';
    const nextParent =
      splittableParents.find((cert) => cert.id === nextParentId) ?? null;
    setSelectedParentId(nextParentId);
    setSplitError(null);
    setFieldErrors({});
    setEqualTotalWeightKg('');

    if (nextParent) {
      setChildRows((prev) =>
        prev.map((row) =>
          row.stoneVariety === '' || row.stoneVariety === prevVariety
            ? { ...row, stoneVariety: nextParent.stone_variety }
            : row,
        ),
      );
      setEqualVariety((prev) =>
        prev === '' || prev === prevVariety ? nextParent.stone_variety : prev,
      );
    }
  }

  function updateChildRow(key: string, patch: Partial<ChildDraftRow>) {
    setChildRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
    setSplitError(null);
  }

  function handleAddChildRow() {
    if (childRows.length >= MAX_SPLIT_BATCH_CHILDREN) {
      return;
    }
    const defaultVariety = effectiveParent?.stone_variety ?? '';
    setChildRows((prev) => [...prev, createDraftRow(nextRowKey(), defaultVariety)]);
  }

  function handleRemoveChildRow(key: string) {
    if (childRows.length <= 1) {
      return;
    }
    setChildRows((prev) => prev.filter((row) => row.key !== key));
    setFieldErrors({});
  }

  function handleGenerateEqualChildren() {
    if (!effectiveParent) {
      return;
    }

    const { distribution, densityCheck } = equalSplitAnalysis;
    const trimmedVariety = equalVariety.trim();

    if (!distribution.valid || !densityCheck.valid || trimmedVariety.length < 2) {
      return;
    }

    const formattedWeightPerPart = formatWeightKgInput(distribution.weightPerPartKg);
    const trimmedArea = equalAreaM2.trim();
    const trimmedThickness = equalPresetId === 'caco' ? '' : equalThicknessMm.trim();
    const trimmedPieces = equalPieceCount.trim();
    const trimmedDimensions = equalDimensionsCm.trim();
    const trimmedNotes = equalNotes.trim();

    const generatedRows: ChildDraftRow[] = distribution.weightsKg.map(() => ({
      key: nextRowKey(),
      presetId: equalPresetId,
      stoneVariety: trimmedVariety,
      weightKg: formattedWeightPerPart,
      areaM2: trimmedArea,
      thicknessMm: trimmedThickness,
      pieceCount: trimmedPieces,
      dimensionsCm: trimmedDimensions,
      notes: trimmedNotes,
    }));

    setChildRows(generatedRows);
    setSplitError(null);
    setFieldErrors({});
    setEqualSplitOpen(false);
    toast.success(
      `${distribution.parts} lotes iguais de ${formatQuantity(distribution.weightPerPartKg, 'kg')} gerados. Revise e clique em Confirmar Desdobramento.`,
    );
  }

  async function handleCopyCode(formattedCode: string) {
    try {
      if (!navigator?.clipboard?.writeText) {
        toast.error('Área de transferência indisponível neste navegador.');
        return;
      }
      await navigator.clipboard.writeText(formattedCode);
      toast.success(`Código ${formattedCode} copiado.`);
    } catch {
      toast.error('Não foi possível copiar o código automaticamente.');
    }
  }

  function openStampSlipForCreatedChild(
    child: SplitChildCreatedResult,
    parentFormattedCode: string,
    parentOriginId: string | null,
    createdAt: string,
  ) {
    setStampSlip({
      certificateCode: child.certificateCode,
      formattedCode: child.formattedCode,
      parentFormattedCode,
      stoneVariety: child.stoneVariety,
      initialWeightKg: child.initialWeightKg,
      areaM2: child.areaM2,
      thicknessMm: child.thicknessMm,
      pieceCount: child.pieceCount,
      dimensionsCm: child.dimensionsCm,
      originName: parentOriginId
        ? resolveOriginCompanyLabel(companyNamesById, parentOriginId)
        : 'Mineradora de origem rastreada',
      createdAt,
    });
  }

  function openStampSlipForCertificateRow(cert: SplitCertificateRow) {
    const parentCert = cert.parent_id ? certificatesById[cert.parent_id] : undefined;
    setStampSlip({
      certificateCode: cert.certificate_code,
      formattedCode: formatCertificateCode(cert.certificate_code),
      parentFormattedCode: parentCert
        ? formatCertificateCode(parentCert.certificate_code)
        : null,
      stoneVariety: cert.stone_variety,
      initialWeightKg: Number(cert.initial_weight_kg),
      areaM2: cert.area_m2 !== null ? Number(cert.area_m2) : null,
      thicknessMm: cert.thickness_mm !== null ? Number(cert.thickness_mm) : null,
      pieceCount: cert.piece_count,
      dimensionsCm: cert.dimensions_cm,
      originName: resolveOriginCompanyLabel(companyNamesById, cert.origin_company_id),
      createdAt: cert.created_at,
    });
  }

  async function handleSplitSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSplitError(null);

    if (!effectiveParent || !massBalance) {
      setSplitError('Selecione um bloco ou sub-lote ativo para desdobrar.');
      return;
    }

    if (massBalance.overAllocated) {
      setSplitError(
        `Saldo do bloco excedido em ${formatQuantity(massBalance.overAllocatedKg, 'kg')}. Reduza o peso dos lotes filhos ou a perda declarada.`,
      );
      return;
    }

    const payload = {
      parentCertificateId: effectiveParent.id,
      children: childRows.map((row) => ({
        stoneVariety: row.stoneVariety.trim(),
        weightKg: row.weightKg.trim(),
        areaM2: row.areaM2.trim() ? row.areaM2.trim() : null,
        thicknessMm: row.thicknessMm.trim() ? row.thicknessMm.trim() : null,
        dimensionsCm: row.dimensionsCm.trim() ? row.dimensionsCm.trim() : null,
        pieceCount: row.pieceCount.trim() ? row.pieceCount.trim() : null,
        notes: row.notes.trim() ? row.notes.trim() : null,
      })),
      declaredWasteKg: declaredWasteKg.trim() ? declaredWasteKg.trim() : '0',
      notes: batchNotes.trim() ? batchNotes.trim() : null,
      idempotencyKey: splitIdempotencyKey,
    };

    const parsed = splitCertificateSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join('.');
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSplitError(
        parsed.error.issues[0]?.message ??
          'Revise os lotes filhos e a perda declarada antes de desdobrar.',
      );
      return;
    }

    setFieldErrors({});
    setIsSplitting(true);

    try {
      const result = await splitCertificateAction(payload);

      if (!result.ok || !result.split) {
        if (result.fieldErrors) {
          const nextServerErrors: Record<string, string> = {};
          for (const [key, messages] of Object.entries(result.fieldErrors)) {
            if (messages && messages.length > 0) {
              nextServerErrors[key] = messages[0];
            }
          }
          setFieldErrors(nextServerErrors);
        }
        const message =
          result.error ??
          'Não foi possível concluir o desdobramento. Reenvie usando a mesma chave.';
        setSplitError(message);
        setSplitRetryArmed(true);
        toast.error(message);
        return;
      }

      setLastSplit({
        split: result.split,
        createdAt: new Date().toISOString(),
      });
      setSplitIdempotencyKey(createIdempotencyKey());
      setSplitRetryArmed(false);
      setSplitError(null);
      setFieldErrors({});
      setChildRows([createDraftRow(nextRowKey(), effectiveParent.stone_variety)]);
      setDeclaredWasteKg('0');
      setBatchNotes('');
      setEqualSplitOpen(false);
      setEqualTotalWeightKg('');
      setEqualVariety(effectiveParent.stone_variety);

      if (result.split.idempotentReplay) {
        toast.success(
          `Reenvio seguro confirmado: ${result.split.children.length} lote(s) preservado(s) sem duplicação.`,
        );
      } else {
        toast.success(
          result.message ??
            `${result.split.children.length} lote(s) filho(s) emitido(s) com sucesso.`,
        );
      }

      router.refresh();
    } catch {
      const networkMsg =
        'Falha de conexão ao registrar o desdobramento. Reenvie para manter a mesma chave sem duplicação.';
      setSplitError(networkMsg);
      setSplitRetryArmed(true);
      toast.error(networkMsg);
    } finally {
      setIsSplitting(false);
    }
  }

  function getOrAssignCloseoutKey(certId: string): string {
    const existing = closeoutActionKeys[certId];
    if (existing) {
      return existing;
    }
    const created = createIdempotencyKey();
    setCloseoutActionKeys((prev) => (prev[certId] ? prev : { ...prev, [certId]: created }));
    return created;
  }

  function openCloseoutModal(cert: SplitCertificateRow) {
    getOrAssignCloseoutKey(cert.id);
    setCloseoutModalCert(cert);
    setCloseoutReason('');
    setCloseoutError(null);
  }

  async function handleCloseoutSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!closeoutModalCert) {
      return;
    }

    const trimmed = closeoutReason.trim();
    if (trimmed.length < 5) {
      setCloseoutError(
        'Informe uma justificativa com pelo menos 5 caracteres para encerrar o saldo residual.',
      );
      return;
    }

    const idempotencyKey = getOrAssignCloseoutKey(closeoutModalCert.id);
    setCloseoutError(null);
    setIsClosingRemainder(true);

    try {
      const result = await closeCertificateRemainderAction({
        parentCertificateId: closeoutModalCert.id,
        reason: trimmed,
        idempotencyKey,
      });

      if (!result.ok || !result.closeout) {
        const message =
          result.error ?? 'Não foi possível encerrar o saldo residual agora.';
        setCloseoutError(message);
        setCloseoutRetryArmedIds((prev) => ({
          ...prev,
          [closeoutModalCert.id]: true,
        }));
        toast.error(message);
        return;
      }

      setCloseoutActionKeys((prev) => ({
        ...prev,
        [closeoutModalCert.id]: createIdempotencyKey(),
      }));
      setCloseoutRetryArmedIds((prev) => {
        const next = { ...prev };
        delete next[closeoutModalCert.id];
        return next;
      });
      setCloseoutModalCert(null);
      setCloseoutReason('');
      setCloseoutError(null);
      toast.success(
        result.message ??
          `Saldo residual de ${formatQuantity(result.closeout.closedWeightKg, 'kg')} encerrado como perda.`,
      );
      router.refresh();
    } catch {
      const networkMsg =
        'Falha de conexão ao encerrar o saldo residual. Reenvie para reutilizar a mesma chave.';
      setCloseoutError(networkMsg);
      setCloseoutRetryArmedIds((prev) => ({
        ...prev,
        [closeoutModalCert.id]: true,
      }));
      toast.error(networkMsg);
    } finally {
      setIsClosingRemainder(false);
    }
  }

  async function handleOpenLineage(cert: SplitCertificateRow) {
    setLineageModalOpen(true);
    setLineageTargetCode(formatCertificateCode(cert.certificate_code));
    setLineageLoading(true);
    setLineageError(null);
    setLineageData(null);

    try {
      const result = await getCertificateLineageAction(cert.id);
      if (!result.ok || !result.lineage) {
        setLineageError(
          result.error ?? 'Não foi possível carregar a linhagem do certificado.',
        );
        return;
      }
      setLineageData(result.lineage);
    } catch {
      setLineageError('Falha de conexão ao consultar a linhagem do certificado.');
    } finally {
      setLineageLoading(false);
    }
  }

  function renderLineageNodeCard(
    node: LineageCertificateNode,
    highlightLabel: string,
    lineage: CertificateLineageData,
  ) {
    const custodian = lineage.companiesById[node.currentCustodianCompanyId];
    const origin = lineage.companiesById[node.originCompanyId];

    return (
      <div
        key={node.id}
        className="rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/55 p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base font-extrabold text-[var(--foreground)]">
              {node.formattedCode}
            </span>
            <Badge variant={CERTIFICATE_STATUS_BADGE_VARIANT[node.status]}>
              {CERTIFICATE_STATUS_LABELS[node.status]}
            </Badge>
            <Badge variant="neutral">Profundidade {node.depth}</Badge>
          </div>
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--stone-emerald-strong)]">
            {highlightLabel}
          </span>
        </div>
        <p className="mt-1.5 text-sm font-semibold text-[var(--foreground)]">
          {node.stoneVariety} • {formatQuantity(node.initialWeightKg, 'kg')}
          {node.areaM2 !== null ? ` • ${formatQuantity(node.areaM2, 'm²')}` : ''}
          {node.thicknessMm !== null ? ` • ${node.thicknessMm} mm` : ''}
        </p>
        <p className="mt-1 text-xs text-[var(--stone-muted)]">
          Etapa: {CHAIN_STAGE_LABELS[node.currentStage]}
          {custodian
            ? ` • Custódia: ${custodian.tradeName} (${custodian.municipality}/${custodian.stateUf})`
            : ''}
          {origin
            ? ` • Origem: ${origin.tradeName} (${origin.municipality}/${origin.stateUf})`
            : ''}
        </p>
      </div>
    );
  }

  const lastSplitParentCert = lastSplit
    ? certificatesById[lastSplit.split.parentCertificateId]
    : undefined;

  return (
    <>
      <div className={stampSlip ? 'print-hidden space-y-6' : 'space-y-6'}>
        {lastSplit ? (
          <section
            aria-label="Resultado do último desdobramento"
            className="rounded-2xl border-2 border-emerald-700/45 bg-emerald-50 p-5 text-[#064e3b] shadow-sm sm:p-6"
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="approved">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {lastSplit.split.idempotentReplay
                      ? 'Reenvio Seguro Confirmado'
                      : 'Desdobramento Registrado'}
                  </Badge>
                  <Badge variant="neutral">
                    Bloco pai {lastSplit.split.formattedParentCode}
                  </Badge>
                </div>
                <h2 className="text-lg font-extrabold tracking-tight">
                  {lastSplit.split.children.length} lote(s) filho(s) com código Damm emitido(s)
                </h2>
                <p className="text-xs font-medium text-[#064e3b]/90">
                  Alocado acumulado: {formatQuantity(lastSplit.split.allocatedWeightKg, 'kg')} •
                  Perda acumulada: {formatQuantity(lastSplit.split.wasteWeightKg, 'kg')} • Saldo
                  restante: {formatQuantity(lastSplit.split.remainingWeightKg, 'kg')} (
                  {CERTIFICATE_STATUS_LABELS[lastSplit.split.parentStatus]})
                </p>
              </div>
              <Link
                href="/painel/transferir"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-[var(--stone-emerald)] bg-white px-4 py-2 text-sm font-bold text-[var(--stone-emerald-strong)] transition-colors hover:bg-emerald-100/70"
              >
                Transferir Lotes Filhos
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {lastSplit.split.children.map((child) => (
                <li
                  key={child.certificateId}
                  data-testid={`minted-child-${child.certificateId}`}
                  className="rounded-xl border border-emerald-700/30 bg-white p-4 text-[var(--foreground)] shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xl font-black tracking-wider text-[#064e3b]">
                      {child.formattedCode}
                    </span>
                    <Badge variant="neutral">Profundidade {child.depth}</Badge>
                  </div>
                  <p className="mt-1 text-sm font-bold">{child.stoneVariety}</p>
                  <p className="mt-0.5 text-xs text-[var(--stone-muted)]">
                    {formatQuantity(child.initialWeightKg, 'kg')}
                    {child.areaM2 !== null ? ` • ${formatQuantity(child.areaM2, 'm²')}` : ''}
                    {child.thicknessMm !== null ? ` • ${child.thicknessMm} mm` : ''}
                    {child.pieceCount !== null ? ` • ${child.pieceCount} peças` : ''}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopyCode(child.formattedCode)}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copiar código
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        openStampSlipForCreatedChild(
                          child,
                          lastSplit.split.formattedParentCode,
                          lastSplitParentCert?.origin_company_id ?? null,
                          lastSplit.createdAt,
                        )
                      }
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      Imprimir Ficha 1 cm
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-1.5 flex items-center gap-2">
                  <Scissors
                    className="h-5 w-5 text-[var(--stone-emerald)]"
                    aria-hidden="true"
                  />
                  <CardTitle>Desdobrar Bloco com Balanço de Massa</CardTitle>
                </div>
                <CardDescription>
                  Selecione um bloco recebido da Mineradora (ou sub-lote com profundidade &lt; 10)
                  e componha 1 a {MAX_SPLIT_BATCH_CHILDREN} lotes filhos em uma única transação.
                </CardDescription>
              </div>
              <Badge variant="neutral">
                {company.tradeName} • {company.municipality}/{company.stateUf}
              </Badge>
            </div>
          </CardHeader>

          <CardContent>
            {!effectiveParent || !massBalance ? (
              <div className="rounded-xl border border-dashed border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-6 text-sm text-[var(--stone-muted)]">
                <p>
                  Nenhum bloco ou sub-lote ativo em custódia disponível para desdobramento no
                  momento. Confirme o recebimento de um bloco vindo da Mineradora para iniciar.
                </p>
                <Link
                  href="/painel/transferir"
                  className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--stone-emerald)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--stone-emerald-strong)]"
                >
                  Ir para Recebimentos Pendentes
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSplitSubmit} noValidate className="space-y-6">
                {splitError ? (
                  <div
                    role="alert"
                    className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-950"
                  >
                    <p>{splitError}</p>
                  </div>
                ) : null}

                {splitRetryArmed ? (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-xs font-semibold text-amber-950"
                  >
                    <RefreshCw
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]"
                      aria-hidden="true"
                    />
                    <div>
                      <p>
                        Chave de idempotência preservada para reenvio seguro sem duplicação.
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] opacity-80">
                        ID da tentativa: {splitIdempotencyKey}
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
                  <Field
                    label="Bloco pai ou sub-lote para desdobrar"
                    htmlFor="split-parent-select"
                    required
                  >
                    <Select
                      id="split-parent-select"
                      value={effectiveParent.id}
                      disabled={isSplitting}
                      onChange={(event) => handleParentChange(event.target.value)}
                    >
                      {splittableParents.map((cert) => {
                        const rem = computeRemainingBalanceKg(cert);
                        const depthTag =
                          cert.depth === 0
                            ? 'Bloco bruto (Prof. 0)'
                            : `Lote filho (Prof. ${cert.depth})`;
                        return (
                          <option key={cert.id} value={cert.id}>
                            {formatCertificateCode(cert.certificate_code)} — {depthTag} •{' '}
                            {cert.stone_variety} • Saldo {formatQuantity(rem, 'kg')}
                          </option>
                        );
                      })}
                    </Select>
                  </Field>

                  <div className="flex flex-col justify-end gap-2 rounded-xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/45 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant={effectiveParent.depth === 0 ? 'approved' : 'pending'}>
                        {effectiveParent.depth === 0
                          ? 'Bloco bruto da jazida (Prof. 0)'
                          : `Sub-lote filho (Prof. ${effectiveParent.depth})`}
                      </Badge>
                      <Badge variant={CERTIFICATE_STATUS_BADGE_VARIANT[effectiveParent.status]}>
                        {CERTIFICATE_STATUS_LABELS[effectiveParent.status]}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--stone-muted)]">
                      <strong>Origem:</strong>{' '}
                      {resolveOriginCompanyLabel(
                        companyNamesById,
                        effectiveParent.origin_company_id,
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleOpenLineage(effectiveParent)}
                      >
                        <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                        Ver Linhagem
                      </Button>
                      {massBalance.remainingBeforeKg > 0 ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => openCloseoutModal(effectiveParent)}
                        >
                          Encerrar saldo residual como perda
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>

                {isScrapCloseoutRecommended({
                  initialWeightKg: massBalance.initialWeightKg,
                  remainingWeightKg: massBalance.remainingBeforeKg,
                }) ? (
                  <div
                    role="note"
                    data-testid={`scrap-closeout-callout-${effectiveParent.id}`}
                    className="flex flex-col gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-amber)]"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-bold">
                          Saldo residual baixo ({formatQuantity(massBalance.remainingBeforeKg, 'kg')}) —
                          abaixo de 5% ou 50 kg
                        </p>
                        <p className="mt-0.5 text-xs">
                          Caso este restante seja apara ou pó de serra sem lote comercializável,
                          encerre-o explicitamente como perda operacional.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openCloseoutModal(effectiveParent)}
                    >
                      Encerrar saldo residual como perda
                    </Button>
                  </div>
                ) : null}

                <section
                  aria-label="Saldo do Bloco"
                  data-testid="saldo-bloco-panel"
                  className="space-y-3 rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-elevated)]/35 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Layers
                        className="h-4 w-4 text-[var(--stone-emerald)]"
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-extrabold uppercase tracking-wider text-[var(--foreground)]">
                        Saldo do Bloco (Conservação de Massa)
                      </h3>
                    </div>
                    <Badge variant={massBalance.overAllocated ? 'rejected' : 'approved'}>
                      {massBalance.overAllocated
                        ? `Excesso de ${formatQuantity(massBalance.overAllocatedKg, 'kg')}`
                        : `Saldo após lote: ${formatQuantity(massBalance.remainingAfterKg, 'kg')}`}
                    </Badge>
                  </div>

                  <div
                    role="img"
                    aria-label={`Saldo do bloco: ${massBalance.totalCommittedPercent.toFixed(1)}% comprometido de ${massBalance.initialWeightKg} kg`}
                    data-testid="saldo-bloco-gauge"
                    className="flex h-5 w-full overflow-hidden rounded-full border border-[var(--stone-border)] bg-stone-200"
                  >
                    {massBalance.alreadyAllocatedPercent > 0 ? (
                      <div
                        title={`Já alocado: ${formatQuantity(massBalance.alreadyAllocatedKg, 'kg')}`}
                        style={{
                          width: `${Math.min(100, massBalance.alreadyAllocatedPercent)}%`,
                        }}
                        className="h-full bg-emerald-800 transition-all"
                      />
                    ) : null}
                    {massBalance.alreadyWastePercent > 0 ? (
                      <div
                        title={`Perdas anteriores: ${formatQuantity(massBalance.alreadyWasteKg, 'kg')}`}
                        style={{
                          width: `${Math.min(100, massBalance.alreadyWastePercent)}%`,
                        }}
                        className="h-full bg-stone-600 transition-all"
                      />
                    ) : null}
                    {massBalance.pendingChildrenPercent > 0 ? (
                      <div
                        title={`Novo lote: ${formatQuantity(massBalance.pendingChildrenKg, 'kg')}`}
                        style={{
                          width: `${Math.min(100, massBalance.pendingChildrenPercent)}%`,
                        }}
                        className={`h-full transition-all ${
                          massBalance.overAllocated ? 'bg-red-600' : 'bg-emerald-500'
                        }`}
                      />
                    ) : null}
                    {massBalance.pendingWastePercent > 0 ? (
                      <div
                        title={`Perda deste lote: ${formatQuantity(massBalance.pendingWasteKg, 'kg')}`}
                        style={{
                          width: `${Math.min(100, massBalance.pendingWastePercent)}%`,
                        }}
                        className="h-full bg-amber-500 transition-all"
                      />
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--stone-muted)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-800" />
                      Já alocado ({formatQuantity(massBalance.alreadyAllocatedKg, 'kg')})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-stone-600" />
                      Perdas anteriores ({formatQuantity(massBalance.alreadyWasteKg, 'kg')})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          massBalance.overAllocated ? 'bg-red-600' : 'bg-emerald-500'
                        }`}
                      />
                      Novo lote ({formatQuantity(massBalance.pendingChildrenKg, 'kg')})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                      Perda declarada ({formatQuantity(massBalance.pendingWasteKg, 'kg')})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-stone-300" />
                      Saldo livre ({formatQuantity(massBalance.remainingAfterKg, 'kg')})
                    </span>
                  </div>

                  <dl
                    data-testid="saldo-bloco-metrics"
                    className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    <div className="rounded-xl border border-[var(--stone-border)] bg-white p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                        Capacidade inicial
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-extrabold text-[var(--foreground)]">
                        {formatQuantity(massBalance.initialWeightKg, 'kg')}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-[var(--stone-border)] bg-white p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                        Alocado + perda acumulada
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-extrabold text-[var(--foreground)]">
                        {formatQuantity(massBalance.alreadyUsedKg, 'kg')}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-[var(--stone-border)] bg-white p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                        Novo lote + perda declarada
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-extrabold text-[var(--stone-emerald-strong)]">
                        {formatQuantity(
                          massBalance.pendingChildrenKg + massBalance.pendingWasteKg,
                          'kg',
                        )}
                      </dd>
                    </div>
                    <div
                      className={`rounded-xl border p-3 ${
                        massBalance.overAllocated
                          ? 'border-red-400 bg-red-50 text-red-950'
                          : 'border-emerald-700/30 bg-emerald-50/70 text-[#064e3b]'
                      }`}
                    >
                      <dt className="text-[11px] font-bold uppercase tracking-wider opacity-85">
                        Saldo restante
                      </dt>
                      <dd className="mt-0.5 font-mono text-base font-extrabold">
                        {massBalance.overAllocated
                          ? `-${formatQuantity(massBalance.overAllocatedKg, 'kg')}`
                          : formatQuantity(massBalance.remainingAfterKg, 'kg')}
                      </dd>
                    </div>
                  </dl>

                  {massBalance.overAllocated ? (
                    <div
                      role="alert"
                      className="rounded-xl border-2 border-red-400 bg-red-50 p-3.5 text-sm font-bold text-red-950"
                    >
                      Saldo insuficiente no bloco: a soma de novos lotes filhos e perda
                      declarada excede a capacidade disponível em{' '}
                      {formatQuantity(massBalance.overAllocatedKg, 'kg')}.
                    </div>
                  ) : massBalance.scrapCloseoutRecommended ? (
                    <p className="text-xs font-semibold text-amber-900">
                      Após este desdobramento, o saldo restante ({formatQuantity(massBalance.remainingAfterKg, 'kg')}) ficará abaixo de 5% ou 50 kg e poderá ser encerrado como perda.
                    </p>
                  ) : null}
                </section>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-[var(--foreground)]">
                        Lotes Filhos deste Desdobramento ({childRows.length}/
                        {MAX_SPLIT_BATCH_CHILDREN})
                      </h3>
                      <p className="text-xs text-[var(--stone-muted)]">
                        Para cortes serrados, calibrados ou filetes com área e espessura, a
                        densidade aparente é validada entre 2.200 e 3.100 kg/m³. Para caco
                        irregular, deixe a espessura em branco.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-expanded={equalSplitOpen}
                        disabled={isSplitting || availableWeightForEqualSplitKg <= 0}
                        onClick={() => setEqualSplitOpen((prev) => !prev)}
                      >
                        <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                        Dividir em pedaços iguais
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isSplitting || childRows.length >= MAX_SPLIT_BATCH_CHILDREN}
                        onClick={handleAddChildRow}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Adicionar lote filho
                      </Button>
                    </div>
                  </div>

                  {equalSplitOpen ? (
                    <section
                      aria-label="Dividir bloco em pedaços iguais"
                      data-testid="equal-split-panel"
                      className="space-y-4 rounded-2xl border-2 border-emerald-700/35 bg-emerald-50/45 p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-emerald-700/20 pb-3">
                        <div>
                          <h4 className="text-sm font-extrabold text-[var(--foreground)]">
                            Gerador de Lotes Iguais
                          </h4>
                          <p className="text-xs text-[var(--stone-muted)]">
                            Divida o saldo disponível ({formatQuantity(availableWeightForEqualSplitKg, 'kg')}{' '}
                            após perda declarada) ou um peso parcial em X lotes idênticos.
                          </p>
                        </div>
                        <Badge variant="neutral">
                          {MIN_EQUAL_SPLIT_PARTS} a {MAX_SPLIT_BATCH_CHILDREN} pedaços
                        </Badge>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-2">
                          <Field
                            label="Quantidade de pedaços iguais"
                            htmlFor="equal-split-parts"
                            required
                            hint="Escolha entre 2 e 50 pedaços."
                          >
                            <Input
                              id="equal-split-parts"
                              type="number"
                              step="1"
                              min={MIN_EQUAL_SPLIT_PARTS}
                              max={MAX_SPLIT_BATCH_CHILDREN}
                              inputMode="numeric"
                              value={equalParts}
                              disabled={isSplitting}
                              onChange={(event) => setEqualParts(event.target.value)}
                            />
                          </Field>
                          <div className="flex flex-wrap gap-1.5">
                            {[2, 4, 5, 10].map((quickCount) => (
                              <Button
                                key={quickCount}
                                type="button"
                                variant={
                                  equalParts.trim() === String(quickCount)
                                    ? 'primary'
                                    : 'outline'
                                }
                                size="sm"
                                disabled={isSplitting}
                                onClick={() => setEqualParts(String(quickCount))}
                              >
                                {quickCount}x
                              </Button>
                            ))}
                          </div>
                        </div>

                        <Field
                          label="Peso total a dividir (kg)"
                          htmlFor="equal-split-total-weight"
                          hint="Em branco utiliza todo o saldo disponível após a perda declarada."
                        >
                          <Input
                            id="equal-split-total-weight"
                            type="number"
                            step="0.001"
                            min="0.001"
                            inputMode="decimal"
                            value={equalTotalWeightKg}
                            disabled={isSplitting}
                            placeholder={`Todo o saldo (${formatWeightKgInput(availableWeightForEqualSplitKg)} kg)`}
                            onChange={(event) => setEqualTotalWeightKg(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Tipo de produto / classe (lotes iguais)"
                          htmlFor="equal-split-preset"
                        >
                          <Select
                            id="equal-split-preset"
                            value={equalPresetId}
                            disabled={isSplitting}
                            onChange={(event) => {
                              const nextPreset = event.target.value as ProductClassId;
                              setEqualPresetId(nextPreset);
                              if (nextPreset === 'caco') {
                                setEqualThicknessMm('');
                              }
                            }}
                          >
                            {PRODUCT_CLASS_PRESETS.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.label}
                              </option>
                            ))}
                          </Select>
                        </Field>

                        <Field
                          label="Produto / Variedade (lotes iguais)"
                          htmlFor="equal-split-variety"
                          required
                          error={
                            equalVariety.trim().length < 2
                              ? 'Informe o produto / variedade (mínimo 2 caracteres).'
                              : undefined
                          }
                        >
                          <Input
                            id="equal-split-variety"
                            type="text"
                            value={equalVariety}
                            disabled={isSplitting}
                            hasError={equalVariety.trim().length < 2}
                            onChange={(event) => setEqualVariety(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Área por pedaço (m²)"
                          htmlFor="equal-split-area"
                        >
                          <Input
                            id="equal-split-area"
                            type="number"
                            step="0.001"
                            min="0.001"
                            inputMode="decimal"
                            value={equalAreaM2}
                            disabled={isSplitting}
                            hasError={!equalSplitAnalysis.densityCheck.valid}
                            placeholder="Opcional"
                            onChange={(event) => setEqualAreaM2(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Espessura (mm) (lotes iguais)"
                          htmlFor="equal-split-thickness"
                        >
                          <Input
                            id="equal-split-thickness"
                            type="number"
                            step="0.01"
                            min="0.01"
                            inputMode="decimal"
                            value={equalThicknessMm}
                            disabled={isSplitting || equalPresetId === 'caco'}
                            hasError={!equalSplitAnalysis.densityCheck.valid}
                            placeholder={
                              equalPresetId === 'caco' ? 'Em branco (caco)' : 'Opcional'
                            }
                            onChange={(event) => setEqualThicknessMm(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Peças por lote (lotes iguais)"
                          htmlFor="equal-split-pieces"
                        >
                          <Input
                            id="equal-split-pieces"
                            type="number"
                            step="1"
                            min="1"
                            inputMode="numeric"
                            value={equalPieceCount}
                            disabled={isSplitting}
                            placeholder="Opcional"
                            onChange={(event) => setEqualPieceCount(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Dimensões (cm) (lotes iguais)"
                          htmlFor="equal-split-dimensions"
                        >
                          <Input
                            id="equal-split-dimensions"
                            type="text"
                            value={equalDimensionsCm}
                            disabled={isSplitting}
                            placeholder="Ex.: 50 x 50 x 2"
                            onChange={(event) => setEqualDimensionsCm(event.target.value)}
                          />
                        </Field>

                        <Field
                          label="Observações por lote (lotes iguais)"
                          htmlFor="equal-split-notes"
                        >
                          <Input
                            id="equal-split-notes"
                            type="text"
                            value={equalNotes}
                            disabled={isSplitting}
                            placeholder="Opcional"
                            onChange={(event) => setEqualNotes(event.target.value)}
                          />
                        </Field>
                      </div>

                      <div
                        data-testid="equal-split-preview"
                        className="space-y-2 rounded-xl border border-[var(--stone-border)] bg-white p-3.5 text-xs"
                      >
                        {!equalSplitAnalysis.distribution.valid ? (
                          <div
                            role="alert"
                            className="font-bold text-red-900"
                          >
                            {equalSplitAnalysis.distribution.error}
                          </div>
                        ) : (
                          <>
                            <p className="font-bold text-[#064e3b]">
                              Serão gerados {equalSplitAnalysis.distribution.parts} lotes iguais de{' '}
                              {formatQuantity(equalSplitAnalysis.distribution.weightPerPartKg, 'kg')}{' '}
                              cada (total{' '}
                              {formatQuantity(equalSplitAnalysis.distribution.allocatedTotalKg, 'kg')}
                              ).
                            </p>
                            {equalSplitAnalysis.distribution.roundingRemainderKg > 0 ? (
                              <p className="font-semibold text-amber-900">
                                Sobra de arredondamento:{' '}
                                {formatQuantity(
                                  equalSplitAnalysis.distribution.roundingRemainderKg,
                                  'kg',
                                )}{' '}
                                permanecerá no saldo livre do bloco (você pode ajustar o último lote ou somar à perda declarada).
                              </p>
                            ) : null}
                            {equalSplitAnalysis.densityCheck.status === 'valid' &&
                            equalSplitAnalysis.densityCheck.densityKgM3 !== null ? (
                              <p className="font-semibold text-[#064e3b]">
                                Densidade aparente por lote:{' '}
                                <span className="font-mono font-bold">
                                  {equalSplitAnalysis.densityCheck.densityKgM3.toFixed(0)} kg/m³
                                </span>{' '}
                                (dentro da faixa física 2.200–3.100 kg/m³).
                              </p>
                            ) : equalSplitAnalysis.densityCheck.status === 'out_of_bounds' &&
                              equalSplitAnalysis.densityCheck.message ? (
                              <div role="alert" className="font-bold text-red-900">
                                {equalSplitAnalysis.densityCheck.message}
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSplitting}
                          onClick={() => setEqualSplitOpen(false)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={
                            isSplitting ||
                            !equalSplitAnalysis.distribution.valid ||
                            !equalSplitAnalysis.densityCheck.valid ||
                            equalVariety.trim().length < 2
                          }
                          onClick={handleGenerateEqualChildren}
                        >
                          Gerar{' '}
                          {equalSplitAnalysis.distribution.valid
                            ? equalSplitAnalysis.distribution.parts
                            : MIN_EQUAL_SPLIT_PARTS}{' '}
                          lotes iguais
                        </Button>
                      </div>
                    </section>
                  ) : null}

                  {childRows.map((row, idx) => {
                    const preset = getPresetById(row.presetId);
                    const densityCheck = rowDensityChecks[idx];
                    const rowErrPrefix = `children.${idx}`;

                    return (
                      <div
                        key={row.key}
                        data-testid={`split-child-row-${idx}`}
                        className="space-y-4 rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-4 sm:p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--stone-border)]/70 pb-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-[var(--foreground)]">
                              Lote Filho #{idx + 1}
                            </span>
                            <Badge variant="neutral">{preset.label}</Badge>
                          </div>

                          {childRows.length > 1 ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isSplitting}
                              onClick={() => handleRemoveChildRow(row.key)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Remover lote
                            </Button>
                          ) : null}
                        </div>

                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          <Field
                            label="Tipo de produto / classe"
                            htmlFor={`${row.key}-preset`}
                            hint={preset.helperText}
                          >
                            <Select
                              id={`${row.key}-preset`}
                              value={row.presetId}
                              disabled={isSplitting}
                              onChange={(event) => {
                                const nextPreset = event.target.value as ProductClassId;
                                updateChildRow(row.key, {
                                  presetId: nextPreset,
                                  thicknessMm:
                                    nextPreset === 'caco' ? '' : row.thicknessMm,
                                });
                              }}
                            >
                              {PRODUCT_CLASS_PRESETS.map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.label}
                                </option>
                              ))}
                            </Select>
                          </Field>

                          <Field
                            label="Produto / Variedade do lote filho"
                            htmlFor={`${row.key}-variety`}
                            required
                            hint={`Sugestão: ${effectiveParent.stone_variety} (${preset.defaultVarietySuffix})`}
                            error={fieldErrors[`${rowErrPrefix}.stoneVariety`]}
                          >
                            <Input
                              id={`${row.key}-variety`}
                              type="text"
                              value={row.stoneVariety}
                              disabled={isSplitting}
                              hasError={Boolean(fieldErrors[`${rowErrPrefix}.stoneVariety`])}
                              placeholder={`${effectiveParent.stone_variety} — ${preset.defaultVarietySuffix}`}
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  stoneVariety: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Peso do lote filho (kg)"
                            htmlFor={`${row.key}-weight`}
                            required
                            error={fieldErrors[`${rowErrPrefix}.weightKg`]}
                          >
                            <Input
                              id={`${row.key}-weight`}
                              type="number"
                              step="0.001"
                              min="0.001"
                              inputMode="decimal"
                              value={row.weightKg}
                              disabled={isSplitting}
                              hasError={Boolean(fieldErrors[`${rowErrPrefix}.weightKg`])}
                              placeholder="Ex.: 530"
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  weightKg: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Área (m²)"
                            htmlFor={`${row.key}-area`}
                            error={fieldErrors[`${rowErrPrefix}.areaM2`]}
                          >
                            <Input
                              id={`${row.key}-area`}
                              type="number"
                              step="0.001"
                              min="0.001"
                              inputMode="decimal"
                              value={row.areaM2}
                              disabled={isSplitting}
                              hasError={
                                Boolean(fieldErrors[`${rowErrPrefix}.areaM2`]) ||
                                !densityCheck.valid
                              }
                              placeholder="Ex.: 10"
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  areaM2: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Espessura (mm)"
                            htmlFor={`${row.key}-thickness`}
                            hint={
                              preset.supportsThickness
                                ? 'Opcional; quando preenchida junto à área, valida a densidade.'
                                : 'Caco irregular: deixe em branco para dispensar validação por espessura.'
                            }
                            error={fieldErrors[`${rowErrPrefix}.thicknessMm`]}
                          >
                            <Input
                              id={`${row.key}-thickness`}
                              type="number"
                              step="0.01"
                              min="0.01"
                              inputMode="decimal"
                              value={row.thicknessMm}
                              disabled={isSplitting}
                              hasError={
                                Boolean(fieldErrors[`${rowErrPrefix}.thicknessMm`]) ||
                                !densityCheck.valid
                              }
                              placeholder={
                                preset.suggestedThicknessMm
                                  ? `Ex.: ${preset.suggestedThicknessMm}`
                                  : 'Em branco (caco)'
                              }
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  thicknessMm: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Quantidade de peças"
                            htmlFor={`${row.key}-pieces`}
                            error={fieldErrors[`${rowErrPrefix}.pieceCount`]}
                          >
                            <Input
                              id={`${row.key}-pieces`}
                              type="number"
                              step="1"
                              min="1"
                              inputMode="numeric"
                              value={row.pieceCount}
                              disabled={isSplitting}
                              hasError={Boolean(fieldErrors[`${rowErrPrefix}.pieceCount`])}
                              placeholder="Ex.: 40"
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  pieceCount: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Dimensões (cm)"
                            htmlFor={`${row.key}-dimensions`}
                            error={fieldErrors[`${rowErrPrefix}.dimensionsCm`]}
                          >
                            <Input
                              id={`${row.key}-dimensions`}
                              type="text"
                              value={row.dimensionsCm}
                              disabled={isSplitting}
                              hasError={Boolean(fieldErrors[`${rowErrPrefix}.dimensionsCm`])}
                              placeholder="Ex.: 50 x 50 x 2"
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  dimensionsCm: event.target.value,
                                })
                              }
                            />
                          </Field>

                          <Field
                            label="Observações do lote"
                            htmlFor={`${row.key}-notes`}
                            className="sm:col-span-2"
                            error={fieldErrors[`${rowErrPrefix}.notes`]}
                          >
                            <Input
                              id={`${row.key}-notes`}
                              type="text"
                              value={row.notes}
                              disabled={isSplitting}
                              hasError={Boolean(fieldErrors[`${rowErrPrefix}.notes`])}
                              placeholder="Acabamento, palete ou identificação interna."
                              onChange={(event) =>
                                updateChildRow(row.key, {
                                  notes: event.target.value,
                                })
                              }
                            />
                          </Field>
                        </div>

                        {densityCheck.status === 'valid' &&
                        densityCheck.densityKgM3 !== null ? (
                          <div className="rounded-xl border border-emerald-700/30 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-[#064e3b]">
                            Densidade aparente calculada:{' '}
                            <span className="font-mono font-bold">
                              {densityCheck.densityKgM3.toFixed(0)} kg/m³
                            </span>{' '}
                            (dentro da faixa física 2.200–3.100 kg/m³).
                          </div>
                        ) : densityCheck.status === 'out_of_bounds' &&
                          densityCheck.message ? (
                          <div
                            role="alert"
                            className="rounded-xl border-2 border-red-400 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-950"
                          >
                            {densityCheck.message}
                          </div>
                        ) : (
                          <p className="text-xs text-[var(--stone-muted)]">
                            Conservação em kg ativa; informe área e espessura apenas quando o
                            corte tiver espessura uniforme.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Perda de corte declarada (kg)"
                    htmlFor="split-declared-waste"
                    hint="Apara de corte, refilo ou pó perdido nesta batelada (0 ou maior)."
                    error={fieldErrors.declaredWasteKg}
                  >
                    <Input
                      id="split-declared-waste"
                      type="number"
                      step="0.001"
                      min="0"
                      inputMode="decimal"
                      value={declaredWasteKg}
                      disabled={isSplitting}
                      hasError={Boolean(fieldErrors.declaredWasteKg)}
                      onChange={(event) => {
                        setDeclaredWasteKg(event.target.value);
                        setSplitError(null);
                      }}
                    />
                  </Field>

                  <Field
                    label="Observações gerais do desdobramento (opcional)"
                    htmlFor="split-batch-notes"
                    error={fieldErrors.notes}
                  >
                    <Input
                      id="split-batch-notes"
                      type="text"
                      value={batchNotes}
                      disabled={isSplitting}
                      hasError={Boolean(fieldErrors.notes)}
                      placeholder="Ex.: Serra fita turno manhã — Ordem 14."
                      onChange={(event) => setBatchNotes(event.target.value)}
                    />
                  </Field>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-[var(--stone-muted)]">
                    Desdobramento protegido com bloqueio de linha (FOR UPDATE) e chave UUID contra
                    duplo toque.
                  </p>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={isSplitting || massBalance.overAllocated || hasDensityError}
                    className="w-full sm:w-auto"
                  >
                    <Scissors className="h-5 w-5" aria-hidden="true" />
                    {isSplitting
                      ? 'Registrando desdobramento...'
                      : 'Confirmar Desdobramento'}
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Blocos e Lotes Filhos em Custódia no Beneficiamento</CardTitle>
                <CardDescription>
                  Acompanhe o saldo residual, imprima Fichas de Carimbo 1 cm para lotes filhos,
                  consulte a linhagem completa ou encerre saldos residuais como perda.
                </CardDescription>
              </div>
              <Badge variant="approved">{heldInCustody.length} em custódia</Badge>
            </div>
          </CardHeader>

          <CardContent>
            {heldInCustody.length === 0 ? (
              <p className="text-sm text-[var(--stone-muted)]">
                Nenhum bloco bruto ou lote filho em custódia nesta unidade de Beneficiamento.
              </p>
            ) : (
              <ul className="space-y-4">
                {heldInCustody.map((cert) => {
                  const formattedCode = formatCertificateCode(cert.certificate_code);
                  const remainingKg = computeRemainingBalanceKg(cert);
                  const recommendCloseout =
                    (cert.status === 'active' || cert.status === 'partially_split') &&
                    isScrapCloseoutRecommended({
                      initialWeightKg: Number(cert.initial_weight_kg),
                      remainingWeightKg: remainingKg,
                    });

                  return (
                    <li
                      key={cert.id}
                      data-testid={`custody-split-cert-${cert.id}`}
                      className="rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xl font-extrabold tracking-wider text-[var(--foreground)]">
                              {formattedCode}
                            </span>
                            <Badge variant={CERTIFICATE_STATUS_BADGE_VARIANT[cert.status]}>
                              {CERTIFICATE_STATUS_LABELS[cert.status]}
                            </Badge>
                            <Badge variant={cert.depth === 0 ? 'neutral' : 'approved'}>
                              {cert.depth === 0
                                ? 'Bloco bruto (Prof. 0)'
                                : `Lote filho (Prof. ${cert.depth})`}
                            </Badge>
                          </div>

                          <p className="text-sm font-bold text-[var(--foreground)]">
                            {cert.stone_variety}
                          </p>

                          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-medium text-[var(--stone-muted)]">
                            <span>
                              <strong>Peso inicial:</strong>{' '}
                              {formatQuantity(Number(cert.initial_weight_kg), 'kg')}
                            </span>
                            <span>
                              <strong>Já alocado:</strong>{' '}
                              {formatQuantity(Number(cert.allocated_weight_kg), 'kg')}
                            </span>
                            <span>
                              <strong>Perdas:</strong>{' '}
                              {formatQuantity(Number(cert.waste_weight_kg), 'kg')}
                            </span>
                            <span>
                              <strong>Saldo livre:</strong>{' '}
                              {formatQuantity(remainingKg, 'kg')}
                            </span>
                            {cert.area_m2 !== null ? (
                              <span>
                                <strong>Área:</strong>{' '}
                                {formatQuantity(Number(cert.area_m2), 'm²')}
                              </span>
                            ) : null}
                            {cert.thickness_mm !== null ? (
                              <span>
                                <strong>Espessura:</strong> {cert.thickness_mm} mm
                              </span>
                            ) : null}
                            <span>
                              <strong>Origem:</strong>{' '}
                              {resolveOriginCompanyLabel(
                                companyNamesById,
                                cert.origin_company_id,
                              )}
                            </span>
                          </div>

                          {recommendCloseout ? (
                            <div
                              role="note"
                              data-testid={`custody-scrap-callout-${cert.id}`}
                              className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-amber-950"
                            >
                              <AlertTriangle
                                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]"
                                aria-hidden="true"
                              />
                              <span>
                                Saldo residual abaixo de 5% ou 50 kg ({formatQuantity(remainingKg, 'kg')}).
                                Recomenda-se encerrar como perda operacional.
                              </span>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap gap-2 lg:shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleCopyCode(formattedCode)}
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copiar código
                          </Button>
                          {cert.depth >= 1 ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => openStampSlipForCertificateRow(cert)}
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              Imprimir Ficha 1 cm
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleOpenLineage(cert)}
                          >
                            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                            Ver Linhagem
                          </Button>
                          {(cert.status === 'active' || cert.status === 'partially_split') &&
                          remainingKg > 0 ? (
                            <Button
                              type="button"
                              variant={recommendCloseout ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() => openCloseoutModal(cert)}
                            >
                              Encerrar saldo residual como perda
                            </Button>
                          ) : null}
                          {cert.depth >= 1 && cert.status === 'active' ? (
                            <Link
                              href="/painel/transferir"
                              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--stone-emerald)] px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--stone-emerald-strong)]"
                            >
                              Transferir
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Histórico Recente de Desdobramentos (por Lote)</CardTitle>
                <CardDescription>
                  Registros imutáveis de desdobramento agrupados por batelada (horário
                  America/Sao_Paulo).
                </CardDescription>
              </div>
              <Badge variant="neutral">{splitBatchGroups.length} batelada(s)</Badge>
            </div>
          </CardHeader>

          <CardContent>
            {splitBatchGroups.length === 0 ? (
              <p className="text-sm text-[var(--stone-muted)]">
                Nenhum desdobramento registrado até o momento.
              </p>
            ) : (
              <ul className="space-y-4">
                {splitBatchGroups.map((group) => {
                  const parentCert = certificatesById[group.parentCertificateId];
                  const parentCode = parentCert
                    ? formatCertificateCode(parentCert.certificate_code)
                    : `Bloco ${group.parentCertificateId.slice(0, 8)}`;

                  return (
                    <li
                      key={group.splitBatchId}
                      data-testid={`split-batch-${group.splitBatchId}`}
                      className="space-y-3 rounded-2xl border border-[var(--stone-border)] bg-[var(--stone-elevated)]/40 p-4"
                    >
                      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-base font-extrabold text-[var(--foreground)]">
                            Pai: {parentCode}
                          </span>
                          <Badge variant="approved">
                            {group.items.length} lote(s) filho(s)
                          </Badge>
                        </div>
                        <time
                          dateTime={group.createdAt}
                          className="font-mono text-xs font-semibold text-[var(--stone-muted)]"
                        >
                          {formatSaoPauloDateTime(group.createdAt)}
                        </time>
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-semibold text-[var(--foreground)]">
                        <span>
                          Total alocado no lote:{' '}
                          {formatQuantity(group.totalAllocatedWeightKg, 'kg')}
                        </span>
                        <span>
                          Perda declarada do lote:{' '}
                          {formatQuantity(group.batchWasteWeightKg, 'kg')}
                        </span>
                        {group.notes ? (
                          <span className="font-normal text-[var(--stone-muted)]">
                            Observação: {group.notes}
                          </span>
                        ) : null}
                      </div>

                      <ul className="grid gap-2 sm:grid-cols-2">
                        {group.items.map((item) => {
                          const childCert = certificatesById[item.child_certificate_id];
                          const childCode = childCert
                            ? formatCertificateCode(childCert.certificate_code)
                            : item.child_certificate_id;

                          return (
                            <li
                              key={item.id}
                              data-testid={`split-item-${item.id}`}
                              className="flex items-center justify-between gap-3 rounded-xl border border-[var(--stone-border)] bg-white px-3.5 py-2.5 text-xs"
                            >
                              <div>
                                <p className="font-mono text-sm font-bold text-[var(--foreground)]">
                                  {childCode}
                                </p>
                                {childCert ? (
                                  <p className="text-[var(--stone-muted)]">
                                    {childCert.stone_variety}
                                  </p>
                                ) : null}
                              </div>
                              <span className="font-mono font-bold text-[var(--stone-emerald-strong)]">
                                {formatQuantity(Number(item.allocated_weight_kg), 'kg')}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {stampSlip ? (
        <div
          className="stamp-slip-overlay fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-[1px]"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setStampSlip(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={slipTitleId}
            aria-describedby={slipDescId}
            className="stamp-slip-sheet w-full max-w-xl rounded-2xl border-2 border-[var(--stone-border)] bg-[var(--stone-surface)] p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--stone-border)] pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--stone-emerald-strong)]">
                  Selo Pedras de São Thomé • Lote Beneficiado
                </p>
                <h2
                  id={slipTitleId}
                  className="mt-1 text-xl font-extrabold tracking-tight text-[var(--foreground)]"
                >
                  Ficha de Carimbo 1 cm
                </h2>
                <p id={slipDescId} className="mt-0.5 text-xs text-[var(--stone-muted)]">
                  Guia operacional de marcação física na borda do lote filho antes da
                  expedição downstream.
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar ficha de carimbo"
                onClick={() => setStampSlip(null)}
                className="print-hidden inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--stone-border)] bg-[var(--stone-surface)] text-[var(--foreground)] hover:bg-[var(--stone-elevated)] cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border-2 border-stone-900 bg-white p-5 text-center text-stone-950">
              <p className="text-xs font-bold uppercase tracking-widest text-stone-600">
                Código Formatado para Carimbo (Damm)
              </p>
              <p className="mt-2 font-mono text-4xl font-black tracking-widest sm:text-5xl">
                {stampSlip.formattedCode}
              </p>
              <p className="mt-2 font-mono text-base font-bold tracking-wider text-stone-700">
                Dígitos contínuos: {stampSlip.certificateCode}
              </p>
              <p className="mt-2 text-xs font-semibold text-stone-700">
                O último algarismo é o dígito verificador Damm. Somente dígitos numéricos
                0–9 (sem letras nem QR code).
              </p>
            </div>

            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Beneficiamento Emissor
                </dt>
                <dd className="mt-1 font-bold text-[var(--foreground)]">
                  {company.tradeName} ({company.municipality}/{company.stateUf})
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Jazida de Origem
                </dt>
                <dd className="mt-1 font-semibold text-[var(--foreground)]">
                  {stampSlip.originName}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Produto / Variedade
                </dt>
                <dd className="mt-1 font-bold text-[var(--foreground)]">
                  {stampSlip.stoneVariety}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--stone-border)] p-3">
                <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                  Peso / Emissão (Brasília)
                </dt>
                <dd className="mt-1 font-semibold text-[var(--foreground)]">
                  {formatQuantity(stampSlip.initialWeightKg, 'kg')} •{' '}
                  {formatSaoPauloDateTime(stampSlip.createdAt)}
                </dd>
              </div>
              {stampSlip.parentFormattedCode ||
              stampSlip.areaM2 !== null ||
              stampSlip.thicknessMm !== null ||
              stampSlip.pieceCount !== null ||
              stampSlip.dimensionsCm ? (
                <div className="rounded-xl border border-[var(--stone-border)] p-3 sm:col-span-2">
                  <dt className="text-xs font-bold uppercase tracking-wider text-[var(--stone-muted)]">
                    Especificações do Lote Filho
                  </dt>
                  <dd className="mt-1 font-semibold text-[var(--foreground)]">
                    {[
                      stampSlip.parentFormattedCode
                        ? `Bloco pai: ${stampSlip.parentFormattedCode}`
                        : null,
                      stampSlip.areaM2 !== null
                        ? `Área: ${formatQuantity(stampSlip.areaM2, 'm²')}`
                        : null,
                      stampSlip.thicknessMm !== null
                        ? `Espessura: ${stampSlip.thicknessMm} mm`
                        : null,
                      stampSlip.pieceCount !== null
                        ? `Peças: ${stampSlip.pieceCount}`
                        : null,
                      stampSlip.dimensionsCm
                        ? `Dimensões: ${stampSlip.dimensionsCm}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-4 rounded-xl border border-stone-300 bg-stone-50 p-3.5 text-xs leading-relaxed text-stone-800">
              <p className="font-bold uppercase tracking-wider text-stone-900">
                Padrão Físico de Carimbo 1 cm
              </p>
              <p className="mt-1">
                Utilize tipografia de abertura ampla <strong>OCR-B</strong> ou{' '}
                <strong>DIN 1451</strong> (altura de 6,0 a 7,5 mm em borda ≥ 10 mm) com{' '}
                <strong>tinta solvente preta ou pigmento opaco resistente à água</strong> e
                espaçamento mínimo de +10% entre dígitos.
              </p>
            </div>

            <div className="print-hidden mt-5 flex flex-wrap justify-end gap-2.5">
              <Button type="button" variant="outline" onClick={() => setStampSlip(null)}>
                Fechar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                Imprimir Ficha
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={Boolean(closeoutModalCert)}
        onClose={() => {
          if (!isClosingRemainder) {
            setCloseoutModalCert(null);
            setCloseoutError(null);
          }
        }}
        title={
          closeoutModalCert
            ? `Encerrar Saldo Residual — ${formatCertificateCode(closeoutModalCert.certificate_code)}`
            : 'Encerrar Saldo Residual'
        }
        description={
          closeoutModalCert
            ? `Esta ação converte o saldo residual atual (${formatQuantity(computeRemainingBalanceKg(closeoutModalCert), 'kg')}) em perda operacional e encerra novos desdobramentos deste certificado.`
            : undefined
        }
      >
        <form onSubmit={handleCloseoutSubmit} noValidate className="space-y-4">
          {closeoutModalCert && closeoutRetryArmedIds[closeoutModalCert.id] ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-semibold text-amber-950"
            >
              <RefreshCw
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-amber)]"
                aria-hidden="true"
              />
              <p>
                Chave de idempotência preservada para reenvio seguro do encerramento.
              </p>
            </div>
          ) : null}

          <Field
            label="Justificativa do encerramento como perda"
            htmlFor="closeout-remainder-reason"
            required
            hint="Mínimo de 5 caracteres (ex.: aparas finais de corte e pó de serra)."
            error={closeoutError ?? undefined}
          >
            <Textarea
              id="closeout-remainder-reason"
              value={closeoutReason}
              disabled={isClosingRemainder}
              hasError={Boolean(closeoutError)}
              placeholder="Ex.: Sobras irregulares abaixo do tamanho comercial e perda de disco."
              onChange={(event) => {
                setCloseoutReason(event.target.value);
                if (closeoutError) {
                  setCloseoutError(null);
                }
              }}
            />
          </Field>

          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isClosingRemainder}
              onClick={() => {
                setCloseoutModalCert(null);
                setCloseoutError(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="danger" disabled={isClosingRemainder}>
              {isClosingRemainder
                ? 'Encerrando saldo...'
                : 'Confirmar Encerramento como Perda'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={lineageModalOpen}
        onClose={() => setLineageModalOpen(false)}
        maxWidthClassName="max-w-3xl"
        title={`Linhagem do Certificado ${lineageTargetCode}`}
        description="Árvore completa da jazida de origem até os lotes filhos desdobrados."
      >
        {lineageLoading ? (
          <p className="py-6 text-center text-sm font-semibold text-[var(--stone-muted)]">
            Carregando linhagem auditável...
          </p>
        ) : lineageError ? (
          <div
            role="alert"
            className="rounded-xl border-2 border-red-300 bg-red-50 p-4 text-sm font-semibold text-red-950"
          >
            {lineageError}
          </div>
        ) : lineageData ? (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
            {lineageData.root ? (
              <section className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--stone-muted)]">
                  Bloco de Origem na Jazida (Raiz)
                </h3>
                {renderLineageNodeCard(lineageData.root, 'Raiz na Jazida', lineageData)}
              </section>
            ) : null}

            {lineageData.ancestors.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--stone-muted)]">
                  Ancestrais ({lineageData.ancestors.length})
                </h3>
                <div className="space-y-2">
                  {lineageData.ancestors.map((node) =>
                    renderLineageNodeCard(node, `Ancestral • Nível ${node.depth}`, lineageData),
                  )}
                </div>
              </section>
            ) : null}

            <section className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--stone-muted)]">
                Certificado Selecionado
              </h3>
              {renderLineageNodeCard(lineageData.target, 'Certificado Atual', lineageData)}
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--stone-muted)]">
                Filhos Diretos ({lineageData.directChildren.length})
              </h3>
              {lineageData.directChildren.length === 0 ? (
                <p className="text-xs text-[var(--stone-muted)]">
                  Nenhum lote filho direto gerado a partir deste certificado ainda.
                </p>
              ) : (
                <div className="space-y-2">
                  {lineageData.directChildren.map((node) =>
                    renderLineageNodeCard(node, 'Filho Direto', lineageData),
                  )}
                </div>
              )}
            </section>

            {lineageData.descendants.length > lineageData.directChildren.length ? (
              <section className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--stone-muted)]">
                  Todos os Descendentes ({lineageData.descendants.length})
                </h3>
                <div className="space-y-2">
                  {lineageData.descendants
                    .filter(
                      (desc) =>
                        !lineageData.directChildren.some((direct) => direct.id === desc.id),
                    )
                    .map((node) =>
                      renderLineageNodeCard(
                        node,
                        `Sub-lote • Nível ${node.depth}`,
                        lineageData,
                      ),
                    )}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </>
  );
}
