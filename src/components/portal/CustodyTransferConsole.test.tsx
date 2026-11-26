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
import { appendDammCheckDigit } from '@/lib/damm/damm';

const {
  mockRefresh,
  mockToastSuccess,
  mockToastError,
  mockInitiateTransferAction,
  mockCancelTransferAction,
  mockConfirmTransferAction,
  mockRejectTransferAction,
  mockCropStoneEdgeStrip,
  mockFetch,
} = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
  mockInitiateTransferAction: vi.fn(),
  mockCancelTransferAction: vi.fn(),
  mockConfirmTransferAction: vi.fn(),
  mockRejectTransferAction: vi.fn(),
  mockCropStoneEdgeStrip: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
  usePathname: () => '/painel/transferir',
}));

vi.mock('sonner', () => ({
  toast: {
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock('@/app/painel/transferir/actions', () => ({
  initiateTransferAction: mockInitiateTransferAction,
  cancelTransferAction: mockCancelTransferAction,
  confirmTransferAction: mockConfirmTransferAction,
  rejectTransferAction: mockRejectTransferAction,
}));

vi.mock('@/lib/ocr/crop', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ocr/crop')>('@/lib/ocr/crop');
  return {
    ...actual,
    cropStoneEdgeStrip: mockCropStoneEdgeStrip,
  };
});

import {
  CustodyTransferConsole,
  type CounterpartySummary,
  type TransferCertificateRow,
  type TransferCompanyContext,
  type TransferRow,
} from './CustodyTransferConsole';

const CODE_ACTIVE = appendDammCheckDigit('192837465');
const CODE_PENDING = appendDammCheckDigit('564738291');
const CODE_IN_CUSTODY = appendDammCheckDigit('817263549');
const CODE_CHILD_LOT = appendDammCheckDigit('334455667');

const MINERADORA_COMPANY: TransferCompanyContext = {
  id: '10000000-0000-4000-8000-000000000001',
  tradeName: 'Mineradora Serra Branca',
  role: 'mineradora',
  municipality: 'São Thomé das Letras',
  stateUf: 'MG',
};

const BENEFICIAMENTO_COMPANY: TransferCompanyContext = {
  id: '10000000-0000-4000-8000-000000000002',
  tradeName: 'Serraria Quartzito Sul',
  role: 'beneficiamento',
  municipality: 'Luminárias',
  stateUf: 'MG',
};

const IMPORTADORA_COMPANY: TransferCompanyContext = {
  id: '10000000-0000-4000-8000-000000000003',
  tradeName: 'Importadora Atlântico Pedras',
  role: 'importadora',
  municipality: 'Vitória',
  stateUf: 'ES',
};

const DISTRIBUIDORA_COMPANY: TransferCompanyContext = {
  id: '10000000-0000-4000-8000-000000000004',
  tradeName: 'Distribuidora Paulista',
  role: 'distribuidora',
  municipality: 'Campinas',
  stateUf: 'SP',
};

const LOJA_COMPANY: TransferCompanyContext = {
  id: '10000000-0000-4000-8000-000000000006',
  tradeName: 'Loja São Thomé Revestimentos',
  role: 'loja',
  municipality: 'São Paulo',
  stateUf: 'SP',
};

const BENEFICIAMENTO_COUNTERPARTIES: CounterpartySummary[] = [
  {
    id: BENEFICIAMENTO_COMPANY.id,
    trade_name: 'Serraria Quartzito Sul',
    legal_name: 'Serraria Quartzito Sul Ltda',
    cnpj: '12345678000195',
    role: 'beneficiamento',
    municipality: 'Luminárias',
    state_uf: 'MG',
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    trade_name: 'Beneficiamento Pedra Nobre',
    legal_name: 'Beneficiamento Pedra Nobre Ltda',
    cnpj: '45997418000153',
    role: 'beneficiamento',
    municipality: 'Três Corações',
    state_uf: 'MG',
  },
];

const DOWNSTREAM_COUNTERPARTIES: CounterpartySummary[] = [
  {
    id: IMPORTADORA_COMPANY.id,
    trade_name: IMPORTADORA_COMPANY.tradeName,
    legal_name: 'Importadora Atlântico Pedras Ltda',
    cnpj: '22333444000170',
    role: 'importadora',
    municipality: 'Vitória',
    state_uf: 'ES',
  },
  {
    id: DISTRIBUIDORA_COMPANY.id,
    trade_name: DISTRIBUIDORA_COMPANY.tradeName,
    legal_name: 'Distribuidora Paulista Ltda',
    cnpj: '33444555000180',
    role: 'distribuidora',
    municipality: 'Campinas',
    state_uf: 'SP',
  },
  {
    id: LOJA_COMPANY.id,
    trade_name: LOJA_COMPANY.tradeName,
    legal_name: 'Loja São Thomé Revestimentos Ltda',
    cnpj: '55666777000190',
    role: 'loja',
    municipality: 'São Paulo',
    state_uf: 'SP',
  },
];

const COMPANY_NAMES_BY_ID: Record<string, CounterpartySummary | undefined> = {
  [MINERADORA_COMPANY.id]: {
    id: MINERADORA_COMPANY.id,
    trade_name: MINERADORA_COMPANY.tradeName,
    legal_name: 'Mineradora Serra Branca Ltda',
    cnpj: '11222333000181',
    role: 'mineradora',
    municipality: 'São Thomé das Letras',
    state_uf: 'MG',
  },
  [BENEFICIAMENTO_COMPANY.id]: BENEFICIAMENTO_COUNTERPARTIES[0],
  [BENEFICIAMENTO_COUNTERPARTIES[1].id]: BENEFICIAMENTO_COUNTERPARTIES[1],
  [IMPORTADORA_COMPANY.id]: DOWNSTREAM_COUNTERPARTIES[0],
  [DISTRIBUIDORA_COMPANY.id]: DOWNSTREAM_COUNTERPARTIES[1],
  [LOJA_COMPANY.id]: DOWNSTREAM_COUNTERPARTIES[2],
};

const CERT_ACTIVE: TransferCertificateRow = {
  id: '20000000-0000-4000-8000-000000000001',
  certificate_code: CODE_ACTIVE,
  parent_id: null,
  root_id: '20000000-0000-4000-8000-000000000001',
  depth: 0,
  origin_company_id: MINERADORA_COMPANY.id,
  issuer_company_id: MINERADORA_COMPANY.id,
  current_custodian_company_id: MINERADORA_COMPANY.id,
  current_stage: 'mineradora',
  status: 'active',
  initial_weight_kg: 3200,
  allocated_weight_kg: 0,
  waste_weight_kg: 0,
  area_m2: null,
  thickness_mm: null,
  dimensions_cm: null,
  piece_count: null,
  stone_variety: 'Pedra São Thomé Branca',
  quarry_lot_ref: 'Frente Sul — Lote 01',
  notes: null,
  evidence_photo_path: null,
  claim_token_hash: null,
  claim_ready_at: null,
  claim_ready_by: null,
  claim_ready_company_id: null,
  created_at: '2026-11-25T14:00:00Z',
  updated_at: '2026-11-25T14:00:00Z',
};

const CERT_IN_TRANSIT: TransferCertificateRow = {
  ...CERT_ACTIVE,
  id: '20000000-0000-4000-8000-000000000002',
  certificate_code: CODE_PENDING,
  root_id: '20000000-0000-4000-8000-000000000002',
  status: 'in_transit',
  stone_variety: 'Pedra São Thomé Amarela',
  quarry_lot_ref: 'Setor Norte — Lote 04',
};

const CERT_BENEFICIAMENTO_CUSTODY: TransferCertificateRow = {
  ...CERT_ACTIVE,
  id: '20000000-0000-4000-8000-000000000003',
  certificate_code: CODE_IN_CUSTODY,
  root_id: '20000000-0000-4000-8000-000000000003',
  current_custodian_company_id: BENEFICIAMENTO_COMPANY.id,
  current_stage: 'beneficiamento',
  status: 'active',
  stone_variety: 'Pedra São Thomé Rosa',
};

const CERT_PROCESSED_CHILD: TransferCertificateRow = {
  ...CERT_ACTIVE,
  id: '20000000-0000-4000-8000-000000000004',
  certificate_code: CODE_CHILD_LOT,
  parent_id: CERT_BENEFICIAMENTO_CUSTODY.id,
  root_id: CERT_BENEFICIAMENTO_CUSTODY.id,
  depth: 1,
  issuer_company_id: BENEFICIAMENTO_COMPANY.id,
  current_custodian_company_id: BENEFICIAMENTO_COMPANY.id,
  current_stage: 'beneficiamento',
  status: 'active',
  initial_weight_kg: 530,
  area_m2: 10,
  thickness_mm: 20,
  piece_count: 40,
  stone_variety: 'Pedra São Thomé Branca — Serrada',
};

const PENDING_TRANSFER: TransferRow = {
  id: '30000000-0000-4000-8000-000000000001',
  certificate_id: CERT_IN_TRANSIT.id,
  from_company_id: MINERADORA_COMPANY.id,
  to_company_id: BENEFICIAMENTO_COMPANY.id,
  from_stage: 'mineradora',
  to_stage: 'beneficiamento',
  status: 'pending',
  initiated_by: '40000000-0000-4000-8000-000000000001',
  confirmed_by: null,
  cancelled_by: null,
  rejected_by: null,
  dispatch_note: 'Prancha 04 — saída manhã',
  rejection_reason: null,
  initiated_at: '2026-11-25T15:00:00Z',
  resolved_at: null,
  created_at: '2026-11-25T15:00:00Z',
  updated_at: '2026-11-25T15:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockCropStoneEdgeStrip.mockResolvedValue({
    blob: new Blob([new Uint8Array(2048)], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    bytes: 2048,
    width: 720,
    height: 120,
    quality: 0.85,
    scaleFactor: 1,
    cropRect: { x: 0, y: 0, width: 720, height: 120 },
    sourceWidth: 1600,
    sourceHeight: 900,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CustodyTransferConsole', () => {
  it('shows only approved Beneficiamento targets for Mineradora, initiates transfer, and preserves idempotencyKey across failed retry', async () => {
    mockInitiateTransferAction
      .mockResolvedValueOnce({
        ok: false,
        error: 'Oscilação de rede 3G.',
      })
      .mockResolvedValueOnce({
        ok: true,
        transferId: '30000000-0000-4000-8000-000000000010',
        message: 'Transferência iniciada.',
      });

    render(
      <CustodyTransferConsole
        company={MINERADORA_COMPANY}
        certificates={[CERT_ACTIVE, CERT_IN_TRANSIT]}
        transfers={[PENDING_TRANSFER]}
        outboundCounterparties={BENEFICIAMENTO_COUNTERPARTIES}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const counterpartySelect = screen.getByLabelText(
      /Beneficiamento destinatário/i,
    ) as HTMLSelectElement;
    const optionTexts = Array.from(counterpartySelect.options).map((opt) => opt.text);
    expect(optionTexts).toHaveLength(2);
    expect(optionTexts[0]).toContain('Serraria Quartzito Sul');
    expect(optionTexts[1]).toContain('Beneficiamento Pedra Nobre');

    fireEvent.change(counterpartySelect, {
      target: { value: BENEFICIAMENTO_COUNTERPARTIES[1].id },
    });
    fireEvent.change(screen.getByLabelText(/Observação de despacho/i), {
      target: { value: 'Caminhão placa ABC-1234' },
    });

    const submitButton = screen.getByRole('button', {
      name: /Iniciar Transferência/i,
    });

    fireEvent.click(submitButton);
    await waitFor(() => expect(mockInitiateTransferAction).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText(/Chave de idempotência preservada para reenvio seguro/i),
    ).toBeInTheDocument();

    fireEvent.click(submitButton);
    await waitFor(() => expect(mockInitiateTransferAction).toHaveBeenCalledTimes(2));

    const firstPayload = mockInitiateTransferAction.mock.calls[0][0];
    const secondPayload = mockInitiateTransferAction.mock.calls[1][0];
    expect(firstPayload.certificateId).toBe(CERT_ACTIVE.id);
    expect(firstPayload.toCompanyId).toBe(BENEFICIAMENTO_COUNTERPARTIES[1].id);
    expect(firstPayload.notes).toBe('Caminhão placa ABC-1234');
    expect(secondPayload.idempotencyKey).toBe(firstPayload.idempotencyKey);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('allows Mineradora to cancel pending outbound transfer while preserving cancel key across failures', async () => {
    mockCancelTransferAction
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockResolvedValueOnce({
        ok: true,
        transferId: PENDING_TRANSFER.id,
        message: 'Transferência cancelada.',
      });

    render(
      <CustodyTransferConsole
        company={MINERADORA_COMPANY}
        certificates={[CERT_ACTIVE, CERT_IN_TRANSIT]}
        transfers={[PENDING_TRANSFER]}
        outboundCounterparties={BENEFICIAMENTO_COUNTERPARTIES}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const outboundCard = screen.getByTestId(`pending-outbound-${PENDING_TRANSFER.id}`);
    expect(within(outboundCard).getByText('25/11/2026, 12:00')).toBeInTheDocument();

    const cancelButton = within(outboundCard).getByRole('button', {
      name: /Cancelar Transferência/i,
    });

    fireEvent.click(cancelButton);
    await waitFor(() => expect(mockCancelTransferAction).toHaveBeenCalledTimes(1));

    fireEvent.click(cancelButton);
    await waitFor(() => expect(mockCancelTransferAction).toHaveBeenCalledTimes(2));

    expect(mockCancelTransferAction.mock.calls[0][0].transferId).toBe(PENDING_TRANSFER.id);
    expect(mockCancelTransferAction.mock.calls[1][0].idempotencyKey).toBe(
      mockCancelTransferAction.mock.calls[0][0].idempotencyKey,
    );
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('allows Beneficiamento to confirm receipt and rejects empty or <5 char reasons in reject modal', async () => {
    mockConfirmTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: PENDING_TRANSFER.id,
      message: 'Recebimento confirmado.',
    });
    mockRejectTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: PENDING_TRANSFER.id,
      message: 'Recusa registrada.',
    });

    render(
      <CustodyTransferConsole
        company={BENEFICIAMENTO_COMPANY}
        certificates={[CERT_IN_TRANSIT, CERT_BENEFICIAMENTO_CUSTODY]}
        transfers={[PENDING_TRANSFER]}
        outboundCounterparties={DOWNSTREAM_COUNTERPARTIES}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const inboundCard = screen.getByTestId(`pending-inbound-${PENDING_TRANSFER.id}`);
    expect(within(inboundCard).getByText(/Mineradora Serra Branca/i)).toBeInTheDocument();
    expect(within(inboundCard).getByText('25/11/2026, 12:00')).toBeInTheDocument();

    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Confirmar Recebimento/i }),
    );
    await waitFor(() => expect(mockConfirmTransferAction).toHaveBeenCalledTimes(1));
    expect(mockConfirmTransferAction.mock.calls[0][0].transferId).toBe(PENDING_TRANSFER.id);

    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Recusar com Justificativa/i }),
    );

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(/Justificativa obrigatória da recusa/i);

    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Recusa/i }));
    expect(mockRejectTransferAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/pelo menos 5 caracteres/i);

    fireEvent.change(textarea, { target: { value: 'abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Recusa/i }));
    expect(mockRejectTransferAction).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/pelo menos 5 caracteres/i);

    fireEvent.change(textarea, {
      target: { value: 'Número carimbado no bloco não corresponde ao lote.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Recusa/i }));

    await waitFor(() => expect(mockRejectTransferAction).toHaveBeenCalledTimes(1));
    expect(mockRejectTransferAction.mock.calls[0][0]).toMatchObject({
      transferId: PENDING_TRANSFER.id,
      reason: 'Número carimbado no bloco não corresponde ao lote.',
    });
    expect(mockRejectTransferAction.mock.calls[0][0].idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('blocks unsplit raw block (depth 0) from Beneficiamento outbound select with /painel/desdobrar callout and shows skipped-stage notice when sending child lot directly to Loja', async () => {
    mockInitiateTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: '30000000-0000-4000-8000-000000000020',
      message: 'Transferência direta iniciada.',
    });

    render(
      <CustodyTransferConsole
        company={BENEFICIAMENTO_COMPANY}
        certificates={[CERT_BENEFICIAMENTO_CUSTODY, CERT_PROCESSED_CHILD]}
        transfers={[]}
        outboundCounterparties={DOWNSTREAM_COUNTERPARTIES}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const rawCallout = screen.getByTestId('beneficiamento-raw-block-callout');
    expect(rawCallout).toHaveTextContent(/precisam ser divididos em lotes filhos/i);
    expect(within(rawCallout).getByRole('link', { name: /Ir para Desdobramento/i })).toHaveAttribute(
      'href',
      '/painel/desdobrar',
    );

    const certSelect = screen.getByLabelText(
      /Certificado \/ Lote filho ativo em custódia/i,
    ) as HTMLSelectElement;
    expect(certSelect.options).toHaveLength(1);
    expect(certSelect.options[0].value).toBe(CERT_PROCESSED_CHILD.id);

    const counterpartySelect = screen.getByLabelText(
      /Empresa destinatária aprovada/i,
    ) as HTMLSelectElement;
    fireEvent.change(counterpartySelect, { target: { value: LOJA_COMPANY.id } });

    const skippedNotice = screen.getByTestId('outbound-skipped-stages-notice');
    expect(skippedNotice).toHaveTextContent(
      /Etapas intermediárias opcionais — envio direto autorizado/i,
    );
    expect(skippedNotice).toHaveTextContent(/Importadora e Distribuidora/i);

    fireEvent.click(screen.getByRole('button', { name: /Iniciar Transferência/i }));
    await waitFor(() => expect(mockInitiateTransferAction).toHaveBeenCalledTimes(1));
    expect(mockInitiateTransferAction.mock.calls[0][0]).toMatchObject({
      certificateId: CERT_PROCESSED_CHILD.id,
      toCompanyId: LOJA_COMPANY.id,
    });
  });

  it('supports Importadora inbound confirmation and forward skip-allowed transfer to Loja', async () => {
    const childAtImportadora: TransferCertificateRow = {
      ...CERT_PROCESSED_CHILD,
      id: '20000000-0000-4000-8000-000000000021',
      current_custodian_company_id: IMPORTADORA_COMPANY.id,
      current_stage: 'importadora',
      status: 'active',
    };
    const inboundToImportadora: TransferRow = {
      ...PENDING_TRANSFER,
      id: '30000000-0000-4000-8000-000000000031',
      certificate_id: CERT_PROCESSED_CHILD.id,
      from_company_id: BENEFICIAMENTO_COMPANY.id,
      to_company_id: IMPORTADORA_COMPANY.id,
      from_stage: 'beneficiamento',
      to_stage: 'importadora',
    };

    mockConfirmTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: inboundToImportadora.id,
      message: 'Recebimento confirmado.',
    });
    mockInitiateTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: '30000000-0000-4000-8000-000000000032',
      message: 'Enviado à Loja.',
    });

    render(
      <CustodyTransferConsole
        company={IMPORTADORA_COMPANY}
        certificates={[CERT_PROCESSED_CHILD, childAtImportadora]}
        transfers={[inboundToImportadora]}
        outboundCounterparties={[DOWNSTREAM_COUNTERPARTIES[1], DOWNSTREAM_COUNTERPARTIES[2]]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const inboundCard = screen.getByTestId(`pending-inbound-${inboundToImportadora.id}`);
    expect(within(inboundCard).getByText(/Serraria Quartzito Sul/i)).toBeInTheDocument();
    expect(within(inboundCard).getByText(/10 m²/i)).toBeInTheDocument();
    expect(within(inboundCard).getByText(/20 mm/i)).toBeInTheDocument();

    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Confirmar Recebimento/i }),
    );
    await waitFor(() => expect(mockConfirmTransferAction).toHaveBeenCalledTimes(1));

    const counterpartySelect = screen.getByLabelText(/Empresa destinatária aprovada/i);
    fireEvent.change(counterpartySelect, { target: { value: LOJA_COMPANY.id } });
    expect(screen.getByTestId('outbound-skipped-stages-notice')).toHaveTextContent(
      /Distribuidora/i,
    );

    fireEvent.click(screen.getByRole('button', { name: /Iniciar Transferência/i }));
    await waitFor(() => expect(mockInitiateTransferAction).toHaveBeenCalledTimes(1));
    expect(mockInitiateTransferAction.mock.calls[0][0]).toMatchObject({
      certificateId: childAtImportadora.id,
      toCompanyId: LOJA_COMPANY.id,
    });
  });

  it('supports Distribuidora inbound confirmation and forward transfer to Loja', async () => {
    const childAtDistribuidora: TransferCertificateRow = {
      ...CERT_PROCESSED_CHILD,
      id: '20000000-0000-4000-8000-000000000041',
      current_custodian_company_id: DISTRIBUIDORA_COMPANY.id,
      current_stage: 'distribuidora',
      status: 'active',
    };
    const directInboundToDistribuidora: TransferRow = {
      ...PENDING_TRANSFER,
      id: '30000000-0000-4000-8000-000000000042',
      certificate_id: CERT_PROCESSED_CHILD.id,
      from_company_id: BENEFICIAMENTO_COMPANY.id,
      to_company_id: DISTRIBUIDORA_COMPANY.id,
      from_stage: 'beneficiamento',
      to_stage: 'distribuidora',
    };

    mockConfirmTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: directInboundToDistribuidora.id,
      message: 'Recebimento confirmado.',
    });
    mockInitiateTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: '30000000-0000-4000-8000-000000000043',
      message: 'Enviado à Loja.',
    });

    render(
      <CustodyTransferConsole
        company={DISTRIBUIDORA_COMPANY}
        certificates={[CERT_PROCESSED_CHILD, childAtDistribuidora]}
        transfers={[directInboundToDistribuidora]}
        outboundCounterparties={[DOWNSTREAM_COUNTERPARTIES[2]]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const inboundCard = screen.getByTestId(
      `pending-inbound-${directInboundToDistribuidora.id}`,
    );
    expect(within(inboundCard).getByText('Rota direta')).toBeInTheDocument();
    expect(
      within(inboundCard).getByText(/etapa intermediária não aplicável \(Importadora\)/i),
    ).toBeInTheDocument();

    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Confirmar Recebimento/i }),
    );
    await waitFor(() => expect(mockConfirmTransferAction).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /Iniciar Transferência/i }));
    await waitFor(() => expect(mockInitiateTransferAction).toHaveBeenCalledTimes(1));
    expect(mockInitiateTransferAction.mock.calls[0][0]).toMatchObject({
      certificateId: childAtDistribuidora.id,
      toCompanyId: LOJA_COMPANY.id,
    });
  });

  it('supports Loja inbound confirm/reject with no outbound initiation form and zero Fase 4 labels', async () => {
    const childAtLoja: TransferCertificateRow = {
      ...CERT_PROCESSED_CHILD,
      id: '20000000-0000-4000-8000-000000000051',
      current_custodian_company_id: LOJA_COMPANY.id,
      current_stage: 'loja',
      status: 'active',
    };
    const directInboundToLoja: TransferRow = {
      ...PENDING_TRANSFER,
      id: '30000000-0000-4000-8000-000000000052',
      certificate_id: CERT_PROCESSED_CHILD.id,
      from_company_id: BENEFICIAMENTO_COMPANY.id,
      to_company_id: LOJA_COMPANY.id,
      from_stage: 'beneficiamento',
      to_stage: 'loja',
    };

    mockConfirmTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: directInboundToLoja.id,
      message: 'Recebimento confirmado.',
    });
    mockRejectTransferAction.mockResolvedValueOnce({
      ok: true,
      transferId: directInboundToLoja.id,
      message: 'Recusa registrada.',
    });

    const { container } = render(
      <CustodyTransferConsole
        company={LOJA_COMPANY}
        certificates={[CERT_PROCESSED_CHILD, childAtLoja]}
        transfers={[directInboundToLoja]}
        outboundCounterparties={[]}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    expect(
      screen.queryByRole('button', { name: /Iniciar Transferência/i }),
    ).not.toBeInTheDocument();
    expect(container.textContent).not.toContain('Fase 4');

    const inboundCard = screen.getByTestId(`pending-inbound-${directInboundToLoja.id}`);
    expect(within(inboundCard).getByText(/Importadora e Distribuidora/i)).toBeInTheDocument();
    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Confirmar Recebimento/i }),
    );
    await waitFor(() => expect(mockConfirmTransferAction).toHaveBeenCalledTimes(1));

    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Recusar com Justificativa/i }),
    );
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Justificativa obrigatória da recusa/i), {
      target: { value: 'Lote chegou com avaria na borda carimbada.' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Recusa/i }));
    await waitFor(() => expect(mockRejectTransferAction).toHaveBeenCalledTimes(1));

    const custodyCard = screen.getByTestId(`custody-cert-${childAtLoja.id}`);
    expect(
      within(custodyCard).getByText(/Confirmado no estoque da loja/i),
    ).toBeInTheDocument();
  });

  it('renders clean pt-BR fallbacks when companyNamesById or certificatesById entries are undefined (suspended counterparty or post-rejection history)', () => {
    const postRejectionTransfer: TransferRow = {
      ...PENDING_TRANSFER,
      id: '30000000-0000-4000-8000-000000000077',
      certificate_id: '20000000-0000-4000-8000-999999999999',
      from_company_id: '10000000-0000-4000-8000-999999999998',
      status: 'rejected',
      rejection_reason: 'Divergência de carimbo na conferência física.',
      resolved_at: '2026-11-25T16:00:00Z',
    };

    render(
      <CustodyTransferConsole
        company={BENEFICIAMENTO_COMPANY}
        certificates={[]}
        transfers={[postRejectionTransfer]}
        outboundCounterparties={[]}
        companyNamesById={{}}
      />,
    );

    const historyRow = screen.getByTestId(
      `history-transfer-${postRejectionTransfer.id}`,
    );
    expect(
      within(historyRow).getByText(/Certificado fora da custódia atual/i),
    ).toBeInTheDocument();
    expect(
      within(historyRow).getByText(/Contraparte \(Mineradora\) indisponível ou suspensa/i),
    ).toBeInTheDocument();
    expect(
      within(historyRow).getByText(/Divergência de carimbo na conferência física\./i),
    ).toBeInTheDocument();
    expect(within(historyRow).getByText('25/11/2026, 13:00')).toBeInTheDocument();
  });

  it('keeps CustodyTransferConsole free of Node built-ins, server/admin imports, and Fase 4 placeholders while pinning America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/portal/CustodyTransferConsole.tsx'),
      'utf8',
    );

    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(source).not.toContain('Fase 4');
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });

  it('supports CHAIN-05 receiving-dock 1 cm OCR matching with green match banner, red mismatch 1-tap pre-filled rejection, and manual fallback', async () => {
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:dock-ocr'),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal('fetch', mockFetch);

    const mismatchedValidCode = CODE_ACTIVE;
    const formattedPending = `${CODE_PENDING.slice(0, 3)}-${CODE_PENDING.slice(3, 6)}-${CODE_PENDING.slice(6)}`;
    const formattedMismatch = `${mismatchedValidCode.slice(0, 3)}-${mismatchedValidCode.slice(3, 6)}-${mismatchedValidCode.slice(6)}`;

    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          payloadBytes: 2048,
          certCodeLength: 10,
          providerUsed: 'google-vision',
          attemptedProviders: ['google-vision'],
          requiresUserConfirmation: true,
          result: {
            providerId: 'google-vision',
            label: 'Google Cloud Vision',
            enabled: true,
            rawText: CODE_PENDING,
            normalizedDigits: CODE_PENDING,
            formattedCode: formattedPending,
            validDamm: true,
            candidates: [],
            latencyMs: 85,
            estimatedCostBrlPer1k: 8.7,
            editDistance: 0,
            exactMatch: true,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          payloadBytes: 2048,
          certCodeLength: 10,
          providerUsed: 'google-vision',
          attemptedProviders: ['google-vision'],
          requiresUserConfirmation: true,
          result: {
            providerId: 'google-vision',
            label: 'Google Cloud Vision',
            enabled: true,
            rawText: mismatchedValidCode,
            normalizedDigits: mismatchedValidCode,
            formattedCode: formattedMismatch,
            validDamm: true,
            candidates: [],
            latencyMs: 92,
            estimatedCostBrlPer1k: 8.7,
            editDistance: 7,
            exactMatch: false,
          },
        }),
      });

    mockConfirmTransferAction.mockResolvedValue({
      ok: true,
      transferId: PENDING_TRANSFER.id,
      message: 'Recebimento confirmado.',
    });
    mockRejectTransferAction.mockResolvedValue({
      ok: true,
      transferId: PENDING_TRANSFER.id,
      message: 'Recusa registrada.',
    });

    render(
      <CustodyTransferConsole
        company={BENEFICIAMENTO_COMPANY}
        certificates={[CERT_IN_TRANSIT, CERT_BENEFICIAMENTO_CUSTODY]}
        transfers={[PENDING_TRANSFER]}
        outboundCounterparties={DOWNSTREAM_COUNTERPARTIES}
        companyNamesById={COMPANY_NAMES_BY_ID}
      />,
    );

    const inboundCard = screen.getByTestId(`pending-inbound-${PENDING_TRANSFER.id}`);
    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Conferir carimbo 1 cm por foto \(OCR\)/i }),
    );

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'pedra-doca.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(within(inboundCard).getByTestId('ocr-stone-photo-input'), {
      target: { files: [file] },
    });
    fireEvent.click(within(inboundCard).getByRole('button', { name: /Recortar e Ler Carimbo/i }));

    await waitFor(() => {
      expect(within(inboundCard).getByTestId('ocr-cropped-strip-preview')).toBeInTheDocument();
    });
    fireEvent.click(within(inboundCard).getByRole('button', { name: /Confirmar código lido/i }));

    const matchBanner = within(inboundCard).getByTestId(
      `inbound-ocr-match-${PENDING_TRANSFER.id}`,
    );
    expect(matchBanner).toHaveTextContent(/Código confere com a transferência recebida/i);
    expect(
      within(inboundCard).getByRole('button', { name: /Confirmar Recebimento/i }),
    ).toBeEnabled();

    // Re-open OCR and simulate physical stamp mismatch
    fireEvent.click(
      within(inboundCard).getByRole('button', { name: /Conferir carimbo 1 cm por foto \(OCR\)/i }),
    );
    fireEvent.change(within(inboundCard).getByTestId('ocr-stone-photo-input'), {
      target: { files: [file] },
    });
    fireEvent.click(within(inboundCard).getByRole('button', { name: /Recortar e Ler Carimbo/i }));

    await waitFor(() => {
      expect(
        (within(inboundCard).getByTestId('ocr-confirm-digits-input') as HTMLInputElement).value,
      ).toBe(formattedMismatch);
    });
    fireEvent.click(within(inboundCard).getByRole('button', { name: /Confirmar código lido/i }));

    const mismatchBanner = within(inboundCard).getByTestId(
      `inbound-ocr-mismatch-${PENDING_TRANSFER.id}`,
    );
    expect(mismatchBanner).toHaveTextContent(
      /Divergência detectada entre o carimbo lido e o certificado/i,
    );

    // 1-tap pre-filled rejection opens modal with divergence detail and submits cleanly
    fireEvent.click(within(mismatchBanner).getByRole('button', { name: /Recusar com este motivo/i }));

    const dialog = screen.getByRole('dialog');
    const textarea = within(dialog).getByLabelText(
      /Justificativa obrigatória da recusa/i,
    ) as HTMLTextAreaElement;
    expect(textarea.value).toContain(formattedMismatch);
    expect(textarea.value).toContain(formattedPending);

    fireEvent.click(within(dialog).getByRole('button', { name: /Confirmar Recusa/i }));
    await waitFor(() => expect(mockRejectTransferAction).toHaveBeenCalledTimes(1));
    expect(mockRejectTransferAction.mock.calls[0][0].reason).toContain(formattedMismatch);

    const ocrCaptureSource = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ocr/StoneEdgeOcrCapture.tsx'),
      'utf8',
    );
    expect(ocrCaptureSource).not.toMatch(/from\s+['"]node:/);
    expect(ocrCaptureSource).not.toMatch(/['"]server-only['"]/);
    expect(ocrCaptureSource).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(ocrCaptureSource).not.toMatch(/@\/lib\/ocr\/registry/);
  });
});
