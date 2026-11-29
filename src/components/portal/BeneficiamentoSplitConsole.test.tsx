import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit, formatCertificateCode } from '@/lib/damm/damm';

const {
  mockRefresh,
  mockToastSuccess,
  mockToastError,
  mockSplitCertificateAction,
  mockCloseCertificateRemainderAction,
  mockGetCertificateLineageAction,
  mockClipboardWriteText,
  mockWindowPrint,
} = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
  mockSplitCertificateAction: vi.fn(),
  mockCloseCertificateRemainderAction: vi.fn(),
  mockGetCertificateLineageAction: vi.fn(),
  mockClipboardWriteText: vi.fn(),
  mockWindowPrint: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
  usePathname: () => '/painel/desdobrar',
}));

vi.mock('sonner', () => ({
  toast: {
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock('@/app/painel/desdobrar/actions', () => ({
  splitCertificateAction: mockSplitCertificateAction,
  closeCertificateRemainderAction: mockCloseCertificateRemainderAction,
  getCertificateLineageAction: mockGetCertificateLineageAction,
}));

import {
  BeneficiamentoSplitConsole,
  type BeneficiamentoCompanyContext,
  type CertificateSplitRow,
  type SplitCertificateRow,
  type SplitCounterpartySummary,
} from './BeneficiamentoSplitConsole';

const CODE_ROOT_BLOCK = appendDammCheckDigit('111222333');
const CODE_LOW_SCRAP = appendDammCheckDigit('444555666');
const CODE_CHILD_1 = appendDammCheckDigit('777888999');
const CODE_CHILD_2 = appendDammCheckDigit('222333444');
const CODE_CHILD_NEW_1 = appendDammCheckDigit('654321987');

const MINERADORA_ID = '10000000-0000-4000-8000-000000000001';
const BENEFICIAMENTO_ID = '10000000-0000-4000-8000-000000000002';

const COMPANY: BeneficiamentoCompanyContext = {
  id: BENEFICIAMENTO_ID,
  tradeName: 'Serraria Quartzito Sul',
  role: 'beneficiamento',
  municipality: 'Luminárias',
  stateUf: 'MG',
};

const COMPANY_NAMES_BY_ID: Record<string, SplitCounterpartySummary | undefined> = {
  [MINERADORA_ID]: {
    id: MINERADORA_ID,
    trade_name: 'Mineradora Serra Branca',
    legal_name: 'Mineradora Serra Branca Ltda',
    cnpj: '11222333000181',
    role: 'mineradora',
    municipality: 'São Thomé das Letras',
    state_uf: 'MG',
  },
  [BENEFICIAMENTO_ID]: {
    id: BENEFICIAMENTO_ID,
    trade_name: COMPANY.tradeName,
    legal_name: 'Serraria Quartzito Sul Ltda',
    cnpj: '12345678000195',
    role: 'beneficiamento',
    municipality: 'Luminárias',
    state_uf: 'MG',
  },
};

const PARENT_BLOCK_RAW: SplitCertificateRow = {
  id: '20000000-0000-4000-8000-000000000001',
  certificate_code: CODE_ROOT_BLOCK,
  parent_id: null,
  root_id: '20000000-0000-4000-8000-000000000001',
  depth: 0,
  origin_company_id: MINERADORA_ID,
  issuer_company_id: MINERADORA_ID,
  current_custodian_company_id: BENEFICIAMENTO_ID,
  current_stage: 'beneficiamento',
  status: 'partially_split',
  initial_weight_kg: 1000,
  allocated_weight_kg: 300,
  waste_weight_kg: 50,
  area_m2: 20,
  thickness_mm: null,
  dimensions_cm: '200 x 100 x 30',
  piece_count: null,
  stone_variety: 'Pedra São Thomé Branca',
  quarry_lot_ref: 'Frente Sul — Bancada 01',
  notes: null,
  evidence_photo_path: null,
  claim_token_hash: null,
  claim_ready_at: null,
  claim_ready_by: null,
  claim_ready_company_id: null,
  created_at: '2026-11-25T14:00:00Z',
  updated_at: '2026-11-25T14:00:00Z',
};

const PARENT_LOW_SCRAP: SplitCertificateRow = {
  ...PARENT_BLOCK_RAW,
  id: '20000000-0000-4000-8000-000000000002',
  certificate_code: CODE_LOW_SCRAP,
  root_id: '20000000-0000-4000-8000-000000000002',
  status: 'partially_split',
  initial_weight_kg: 1000,
  allocated_weight_kg: 920,
  waste_weight_kg: 45,
  stone_variety: 'Pedra São Thomé Amarela',
};

const EXISTING_CHILD_1: SplitCertificateRow = {
  ...PARENT_BLOCK_RAW,
  id: '20000000-0000-4000-8000-000000000011',
  certificate_code: CODE_CHILD_1,
  parent_id: PARENT_BLOCK_RAW.id,
  root_id: PARENT_BLOCK_RAW.id,
  depth: 1,
  issuer_company_id: BENEFICIAMENTO_ID,
  status: 'active',
  initial_weight_kg: 200,
  allocated_weight_kg: 0,
  waste_weight_kg: 0,
  area_m2: 3.77,
  thickness_mm: 20,
  stone_variety: 'Pedra São Thomé Branca — Serrada',
  created_at: '2026-11-25T15:00:00Z',
  updated_at: '2026-11-25T15:00:00Z',
};

const EXISTING_CHILD_2: SplitCertificateRow = {
  ...EXISTING_CHILD_1,
  id: '20000000-0000-4000-8000-000000000012',
  certificate_code: CODE_CHILD_2,
  initial_weight_kg: 100,
  area_m2: null,
  thickness_mm: null,
  stone_variety: 'Pedra São Thomé Branca — Caco',
};

const SAMPLE_SPLITS: CertificateSplitRow[] = [
  {
    id: '50000000-0000-4000-8000-000000000001',
    split_batch_id: '60000000-0000-4000-8000-000000000001',
    parent_certificate_id: PARENT_BLOCK_RAW.id,
    child_certificate_id: EXISTING_CHILD_1.id,
    root_id: PARENT_BLOCK_RAW.id,
    actor_company_id: BENEFICIAMENTO_ID,
    actor_user_id: '40000000-0000-4000-8000-000000000002',
    allocated_weight_kg: 200,
    batch_waste_weight_kg: 50,
    notes: 'Corte inicial serra fita',
    created_at: '2026-11-25T15:00:00Z',
  },
  {
    id: '50000000-0000-4000-8000-000000000002',
    split_batch_id: '60000000-0000-4000-8000-000000000001',
    parent_certificate_id: PARENT_BLOCK_RAW.id,
    child_certificate_id: EXISTING_CHILD_2.id,
    root_id: PARENT_BLOCK_RAW.id,
    actor_company_id: BENEFICIAMENTO_ID,
    actor_user_id: '40000000-0000-4000-8000-000000000002',
    allocated_weight_kg: 100,
    batch_waste_weight_kg: 50,
    notes: 'Corte inicial serra fita',
    created_at: '2026-11-25T15:00:00Z',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mockClipboardWriteText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: mockClipboardWriteText },
  });
  Object.defineProperty(window, 'print', {
    configurable: true,
    value: mockWindowPrint,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('BeneficiamentoSplitConsole', () => {
  it('updates live Saldo do Bloco stacked balance as child weights & waste change and blocks over-allocation', () => {
    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW, EXISTING_CHILD_1, EXISTING_CHILD_2]}
        splits={SAMPLE_SPLITS}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const metricsPanel = screen.getByTestId('saldo-bloco-metrics');
    expect(within(metricsPanel).getByText('1.000 kg')).toBeInTheDocument();
    expect(within(metricsPanel).getByText('350 kg')).toBeInTheDocument();
    expect(within(metricsPanel).getByText('650 kg')).toBeInTheDocument();

    const firstRow = screen.getByTestId('split-child-row-0');
    fireEvent.change(within(firstRow).getByLabelText(/Peso do lote filho/i), {
      target: { value: '500' },
    });
    fireEvent.change(screen.getByLabelText(/Perda de corte declarada/i), {
      target: { value: '50' },
    });

    expect(within(metricsPanel).getByText('550 kg')).toBeInTheDocument();
    expect(within(metricsPanel).getByText('100 kg')).toBeInTheDocument();

    // Over-allocate: 500 + 200 = 700 > 650 remaining
    fireEvent.change(screen.getByLabelText(/Perda de corte declarada/i), {
      target: { value: '200' },
    });

    const saldoPanel = screen.getByTestId('saldo-bloco-panel');
    expect(within(saldoPanel).getByRole('alert')).toHaveTextContent(
      /Saldo insuficiente no bloco/i,
    );
    expect(
      screen.getByRole('button', { name: /Confirmar Desdobramento/i }),
    ).toBeDisabled();
  });

  it('validates quartzite apparent density [2200, 3100] kg/m3 and allows Caco without thicknessMm', () => {
    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW]}
        splits={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const firstRow = screen.getByTestId('split-child-row-0');
    const weightInput = within(firstRow).getByLabelText(/Peso do lote filho/i);
    const areaInput = within(firstRow).getByLabelText(/Área \(m²\)/i);
    const thicknessInput = within(firstRow).getByLabelText(/Espessura \(mm\)/i);

    // 100 kg / (10 m2 * 0.02 m) = 500 kg/m3 -> out of bounds (< 2200)
    fireEvent.change(weightInput, { target: { value: '100' } });
    fireEvent.change(areaInput, { target: { value: '10' } });
    fireEvent.change(thicknessInput, { target: { value: '20' } });

    expect(within(firstRow).getByRole('alert')).toHaveTextContent(
      /Densidade aparente calculada \(500 kg\/m³\) fora da faixa física/i,
    );
    expect(
      screen.getByRole('button', { name: /Confirmar Desdobramento/i }),
    ).toBeDisabled();

    // Valid quartzite: 530 kg / (10 m2 * 0.02 m) = 2650 kg/m3
    fireEvent.change(weightInput, { target: { value: '530' } });
    expect(within(firstRow).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(firstRow).getByText(/2650 kg\/m³/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Confirmar Desdobramento/i }),
    ).not.toBeDisabled();

    // Add second row as Caco irregular without thicknessMm
    fireEvent.click(screen.getByRole('button', { name: /Adicionar lote filho/i }));
    const secondRow = screen.getByTestId('split-child-row-1');
    fireEvent.change(within(secondRow).getByLabelText(/Tipo de produto \/ classe/i), {
      target: { value: 'caco' },
    });
    fireEvent.change(within(secondRow).getByLabelText(/Peso do lote filho/i), {
      target: { value: '80' },
    });
    fireEvent.change(within(secondRow).getByLabelText(/Área \(m²\)/i), {
      target: { value: '2' },
    });

    expect(within(secondRow).queryByRole('alert')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Confirmar Desdobramento/i }),
    ).not.toBeDisabled();
  });

  it('preserves idempotencyKey across failed/rejected retries, rotates on ok: true, copies child code, and opens Ficha 1 cm calling window.print()', async () => {
    const formattedChildNew = formatCertificateCode(CODE_CHILD_NEW_1);

    mockSplitCertificateAction
      .mockResolvedValueOnce({
        ok: false,
        error: 'Oscilação de rede 3G.',
      })
      .mockRejectedValueOnce(new Error('Network timeout'))
      .mockResolvedValueOnce({
        ok: true,
        message: '1 lote(s) filho(s) emitido(s) com sucesso.',
        split: {
          splitBatchId: '60000000-0000-4000-8000-000000000099',
          parentCertificateId: PARENT_BLOCK_RAW.id,
          parentCertificateCode: PARENT_BLOCK_RAW.certificate_code,
          formattedParentCode: formatCertificateCode(PARENT_BLOCK_RAW.certificate_code),
          parentStatus: 'partially_split',
          initialWeightKg: 1000,
          allocatedWeightKg: 830,
          wasteWeightKg: 70,
          remainingWeightKg: 100,
          idempotentReplay: false,
          children: [
            {
              certificateId: '20000000-0000-4000-8000-000000000099',
              certificateCode: CODE_CHILD_NEW_1,
              formattedCode: formattedChildNew,
              stoneVariety: 'Pedra São Thomé Branca',
              initialWeightKg: 530,
              areaM2: 10,
              thicknessMm: 20,
              pieceCount: 40,
              dimensionsCm: '50 x 50 x 2',
              depth: 1,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        message: '1 lote(s) filho(s) emitido(s) com sucesso.',
        split: {
          splitBatchId: '60000000-0000-4000-8000-000000000100',
          parentCertificateId: PARENT_BLOCK_RAW.id,
          parentCertificateCode: PARENT_BLOCK_RAW.certificate_code,
          formattedParentCode: formatCertificateCode(PARENT_BLOCK_RAW.certificate_code),
          parentStatus: 'split_exhausted',
          initialWeightKg: 1000,
          allocatedWeightKg: 930,
          wasteWeightKg: 70,
          remainingWeightKg: 0,
          idempotentReplay: false,
          children: [],
        },
      });

    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW]}
        splits={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const firstRow = screen.getByTestId('split-child-row-0');
    fireEvent.change(within(firstRow).getByLabelText(/Peso do lote filho/i), {
      target: { value: '530' },
    });
    fireEvent.change(within(firstRow).getByLabelText(/Área \(m²\)/i), {
      target: { value: '10' },
    });
    fireEvent.change(within(firstRow).getByLabelText(/Espessura \(mm\)/i), {
      target: { value: '20' },
    });
    fireEvent.change(screen.getByLabelText(/Perda de corte declarada/i), {
      target: { value: '20' },
    });

    const submitButton = screen.getByRole('button', {
      name: /Confirmar Desdobramento/i,
    });

    // Attempt 1: ok: false
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockSplitCertificateAction).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText(/Chave de idempotência preservada para reenvio seguro/i),
    ).toBeInTheDocument();

    // Attempt 2: network rejection
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockSplitCertificateAction).toHaveBeenCalledTimes(2));

    // Attempt 3: succeeds
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockSplitCertificateAction).toHaveBeenCalledTimes(3));

    const k1 = mockSplitCertificateAction.mock.calls[0][0].idempotencyKey;
    const k2 = mockSplitCertificateAction.mock.calls[1][0].idempotencyKey;
    const k3 = mockSplitCertificateAction.mock.calls[2][0].idempotencyKey;
    expect(k1).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(k2).toBe(k1);
    expect(k3).toBe(k1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);

    const mintedCard = screen.getByTestId(
      'minted-child-20000000-0000-4000-8000-000000000099',
    );
    expect(within(mintedCard).getByText(formattedChildNew)).toBeInTheDocument();

    fireEvent.click(within(mintedCard).getByRole('button', { name: /Copiar código/i }));
    await waitFor(() =>
      expect(mockClipboardWriteText).toHaveBeenCalledWith(formattedChildNew),
    );

    fireEvent.click(
      within(mintedCard).getByRole('button', { name: /Imprimir Ficha 1 cm/i }),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Ficha de Carimbo 1 cm/i)).toBeInTheDocument();
    expect(within(dialog).getByText(formattedChildNew)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Imprimir Ficha/i }));
    expect(mockWindowPrint).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole('button', { name: /^Fechar$/i }));

    // Next submission must rotate idempotencyKey
    const nextRow = screen.getByTestId('split-child-row-0');
    fireEvent.change(within(nextRow).getByLabelText(/Peso do lote filho/i), {
      target: { value: '100' },
    });
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockSplitCertificateAction).toHaveBeenCalledTimes(4));
    expect(mockSplitCertificateAction.mock.calls[3][0].idempotencyKey).not.toBe(k1);
  });

  it('highlights low scrap remainder (<5% or <50 kg), enforces >=5 char reason, and submits closeCertificateRemainderAction', async () => {
    mockCloseCertificateRemainderAction.mockResolvedValueOnce({
      ok: true,
      message: 'Saldo residual encerrado como perda.',
      closeout: {
        certificateId: PARENT_LOW_SCRAP.id,
        certificateCode: PARENT_LOW_SCRAP.certificate_code,
        formattedCode: formatCertificateCode(PARENT_LOW_SCRAP.certificate_code),
        status: 'split_exhausted',
        closedWeightKg: 35,
        allocatedWeightKg: 920,
        wasteWeightKg: 80,
        remainingWeightKg: 0,
        reason: 'Sobras irregulares de corte sem valor comercial.',
        idempotentReplay: false,
      },
    });

    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_LOW_SCRAP]}
        splits={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const lowScrapCallout = screen.getByTestId(
      `scrap-closeout-callout-${PARENT_LOW_SCRAP.id}`,
    );
    expect(lowScrapCallout).toHaveTextContent(/abaixo de 5% ou 50 kg/i);

    fireEvent.click(
      within(lowScrapCallout).getByRole('button', {
        name: /Encerrar saldo residual como perda/i,
      }),
    );

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(
      /Justificativa do encerramento como perda/i,
    );

    fireEvent.change(textarea, { target: { value: 'abc' } });
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Confirmar Encerramento como Perda/i }),
    );
    expect(mockCloseCertificateRemainderAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      /pelo menos 5 caracteres/i,
    );

    fireEvent.change(textarea, {
      target: { value: 'Sobras irregulares de corte sem valor comercial.' },
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Confirmar Encerramento como Perda/i }),
    );

    await waitFor(() =>
      expect(mockCloseCertificateRemainderAction).toHaveBeenCalledTimes(1),
    );
    expect(mockCloseCertificateRemainderAction.mock.calls[0][0]).toMatchObject({
      parentCertificateId: PARENT_LOW_SCRAP.id,
      reason: 'Sobras irregulares de corte sem valor comercial.',
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('opens lineage modal via getCertificateLineageAction and groups certificate_splits by split_batch_id showing batch_waste_weight_kg once per batch', async () => {
    const parentFormatted = formatCertificateCode(PARENT_BLOCK_RAW.certificate_code);
    const child1Formatted = formatCertificateCode(EXISTING_CHILD_1.certificate_code);
    const child2Formatted = formatCertificateCode(EXISTING_CHILD_2.certificate_code);

    mockGetCertificateLineageAction.mockResolvedValueOnce({
      ok: true,
      lineage: {
        root: {
          id: PARENT_BLOCK_RAW.id,
          certificateCode: PARENT_BLOCK_RAW.certificate_code,
          formattedCode: parentFormatted,
          parentId: null,
          rootId: PARENT_BLOCK_RAW.id,
          depth: 0,
          originCompanyId: MINERADORA_ID,
          issuerCompanyId: MINERADORA_ID,
          currentCustodianCompanyId: BENEFICIAMENTO_ID,
          currentStage: 'beneficiamento',
          status: 'partially_split',
          initialWeightKg: 1000,
          allocatedWeightKg: 300,
          wasteWeightKg: 50,
          areaM2: 20,
          thicknessMm: null,
          dimensionsCm: '200 x 100 x 30',
          pieceCount: null,
          stoneVariety: 'Pedra São Thomé Branca',
          quarryLotRef: 'Frente Sul — Bancada 01',
          createdAt: '2026-11-25T14:00:00Z',
        },
        ancestors: [
          {
            id: PARENT_BLOCK_RAW.id,
            certificateCode: PARENT_BLOCK_RAW.certificate_code,
            formattedCode: parentFormatted,
            parentId: null,
            rootId: PARENT_BLOCK_RAW.id,
            depth: 0,
            originCompanyId: MINERADORA_ID,
            issuerCompanyId: MINERADORA_ID,
            currentCustodianCompanyId: BENEFICIAMENTO_ID,
            currentStage: 'beneficiamento',
            status: 'partially_split',
            initialWeightKg: 1000,
            allocatedWeightKg: 300,
            wasteWeightKg: 50,
            areaM2: 20,
            thicknessMm: null,
            dimensionsCm: '200 x 100 x 30',
            pieceCount: null,
            stoneVariety: 'Pedra São Thomé Branca',
            quarryLotRef: 'Frente Sul — Bancada 01',
            createdAt: '2026-11-25T14:00:00Z',
          },
        ],
        target: {
          id: EXISTING_CHILD_1.id,
          certificateCode: EXISTING_CHILD_1.certificate_code,
          formattedCode: child1Formatted,
          parentId: PARENT_BLOCK_RAW.id,
          rootId: PARENT_BLOCK_RAW.id,
          depth: 1,
          originCompanyId: MINERADORA_ID,
          issuerCompanyId: BENEFICIAMENTO_ID,
          currentCustodianCompanyId: BENEFICIAMENTO_ID,
          currentStage: 'beneficiamento',
          status: 'active',
          initialWeightKg: 200,
          allocatedWeightKg: 0,
          wasteWeightKg: 0,
          areaM2: 3.77,
          thicknessMm: 20,
          dimensionsCm: null,
          pieceCount: null,
          stoneVariety: 'Pedra São Thomé Branca — Serrada',
          quarryLotRef: 'Frente Sul — Bancada 01',
          createdAt: '2026-11-25T15:00:00Z',
        },
        directChildren: [
          {
            id: EXISTING_CHILD_2.id,
            certificateCode: EXISTING_CHILD_2.certificate_code,
            formattedCode: child2Formatted,
            parentId: EXISTING_CHILD_1.id,
            rootId: PARENT_BLOCK_RAW.id,
            depth: 2,
            originCompanyId: MINERADORA_ID,
            issuerCompanyId: BENEFICIAMENTO_ID,
            currentCustodianCompanyId: BENEFICIAMENTO_ID,
            currentStage: 'beneficiamento',
            status: 'active',
            initialWeightKg: 100,
            allocatedWeightKg: 0,
            wasteWeightKg: 0,
            areaM2: null,
            thicknessMm: null,
            dimensionsCm: null,
            pieceCount: null,
            stoneVariety: 'Pedra São Thomé Branca — Caco',
            quarryLotRef: 'Frente Sul — Bancada 01',
            createdAt: '2026-11-25T15:30:00Z',
          },
        ],
        descendants: [],
        companiesById: {
          [MINERADORA_ID]: {
            id: MINERADORA_ID,
            tradeName: 'Mineradora Serra Branca',
            role: 'mineradora',
            municipality: 'São Thomé das Letras',
            stateUf: 'MG',
          },
          [BENEFICIAMENTO_ID]: {
            id: BENEFICIAMENTO_ID,
            tradeName: COMPANY.tradeName,
            role: 'beneficiamento',
            municipality: 'Luminárias',
            stateUf: 'MG',
          },
        },
      },
    });

    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW, EXISTING_CHILD_1, EXISTING_CHILD_2]}
        splits={SAMPLE_SPLITS}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const batchCard = screen.getByTestId(
      'split-batch-60000000-0000-4000-8000-000000000001',
    );
    expect(within(batchCard).getByText(`Pai: ${parentFormatted}`)).toBeInTheDocument();
    expect(within(batchCard).getByText('25/11/2026, 12:00')).toBeInTheDocument();
    expect(within(batchCard).getByText(/Total alocado no lote: 300 kg/i)).toBeInTheDocument();
    expect(
      within(batchCard).getAllByText(/Perda declarada do lote: 50 kg/i),
    ).toHaveLength(1);
    expect(within(batchCard).getByText(child1Formatted)).toBeInTheDocument();
    expect(within(batchCard).getByText(child2Formatted)).toBeInTheDocument();

    const childCustodyCard = screen.getByTestId(
      `custody-split-cert-${EXISTING_CHILD_1.id}`,
    );
    fireEvent.click(
      within(childCustodyCard).getByRole('button', { name: /Ver Linhagem/i }),
    );

    await waitFor(() =>
      expect(mockGetCertificateLineageAction).toHaveBeenCalledWith(EXISTING_CHILD_1.id),
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Bloco de Origem na Jazida/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ancestrais \(1\)/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/Filhos Diretos \(1\)/i)).toBeInTheDocument();
    expect(within(dialog).getAllByText(/Mineradora Serra Branca/i).length).toBeGreaterThan(
      0,
    );
  });

  it('generates X equal child lots accounting for declared waste, updates Saldo do Bloco, and submits all equal lots', async () => {
    mockSplitCertificateAction.mockResolvedValueOnce({
      ok: true,
      message: '4 lote(s) filho(s) emitido(s) com sucesso.',
      split: {
        splitBatchId: '60000000-0000-4000-8000-000000000105',
        parentCertificateId: PARENT_BLOCK_RAW.id,
        parentCertificateCode: PARENT_BLOCK_RAW.certificate_code,
        formattedParentCode: formatCertificateCode(PARENT_BLOCK_RAW.certificate_code),
        parentStatus: 'split_exhausted',
        initialWeightKg: 1000,
        allocatedWeightKg: 900,
        wasteWeightKg: 100,
        remainingWeightKg: 0,
        idempotentReplay: false,
        children: [],
      },
    });

    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW]}
        splits={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    // PARENT_BLOCK_RAW has 650 kg remaining; declare 50 kg waste -> 600 kg available
    fireEvent.change(screen.getByLabelText(/Perda de corte declarada/i), {
      target: { value: '50' },
    });

    fireEvent.click(
      screen.getByRole('button', { name: /Dividir em pedaços iguais/i }),
    );
    const panel = screen.getByTestId('equal-split-panel');

    fireEvent.click(within(panel).getByRole('button', { name: '4x' }));
    expect(within(panel).getByTestId('equal-split-preview')).toHaveTextContent(
      /Serão gerados 4 lotes iguais de 150 kg cada \(total 600 kg\)/i,
    );

    fireEvent.click(
      within(panel).getByRole('button', { name: /Gerar 4 lotes iguais/i }),
    );

    expect(screen.queryByTestId('equal-split-panel')).not.toBeInTheDocument();
    for (let i = 0; i < 4; i += 1) {
      const row = screen.getByTestId(`split-child-row-${i}`);
      expect(within(row).getByLabelText(/Peso do lote filho/i)).toHaveValue(150);
    }

    const metricsPanel = screen.getByTestId('saldo-bloco-metrics');
    expect(within(metricsPanel).getByText('0 kg')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Confirmar Desdobramento/i }),
    );

    await waitFor(() => expect(mockSplitCertificateAction).toHaveBeenCalledTimes(1));
    const submitted = mockSplitCertificateAction.mock.calls[0][0];
    expect(submitted.declaredWasteKg).toBe('50');
    expect(submitted.children).toHaveLength(4);
    expect(submitted.children.map((c: { weightKg: string }) => c.weightKg)).toEqual([
      '150',
      '150',
      '150',
      '150',
    ]);
  });

  it('shows rounding remainder without over-allocating and blocks total weight exceeding available balance in equal-split panel', () => {
    render(
      <BeneficiamentoSplitConsole
        company={COMPANY}
        certificates={[PARENT_BLOCK_RAW]}
        splits={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Dividir em pedaços iguais/i }),
    );
    const panel = screen.getByTestId('equal-split-panel');

    fireEvent.change(within(panel).getByLabelText(/Quantidade de pedaços iguais/i), {
      target: { value: '3' },
    });

    const preview = within(panel).getByTestId('equal-split-preview');
    expect(preview).toHaveTextContent(
      /Serão gerados 3 lotes iguais de 216,666 kg cada \(total 649,998 kg\)/i,
    );
    expect(preview).toHaveTextContent(/Sobra de arredondamento: 0,002 kg/i);

    fireEvent.change(within(panel).getByLabelText(/Peso total a dividir/i), {
      target: { value: '700' },
    });
    expect(within(preview).getByRole('alert')).toHaveTextContent(
      /excede o saldo disponível após perda/i,
    );
    expect(
      within(panel).getByRole('button', { name: /Gerar 2 lotes iguais/i }),
    ).toBeDisabled();
  });

  it('keeps BeneficiamentoSplitConsole free of Node built-ins and server/admin imports while pinning America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/portal/BeneficiamentoSplitConsole.tsx'),
      'utf8',
    );

    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });
});
