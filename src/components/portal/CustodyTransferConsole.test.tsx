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
} = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
  mockInitiateTransferAction: vi.fn(),
  mockCancelTransferAction: vi.fn(),
  mockConfirmTransferAction: vi.fn(),
  mockRejectTransferAction: vi.fn(),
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
});

afterEach(() => {
  cleanup();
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
        beneficiamentoCounterparties={BENEFICIAMENTO_COUNTERPARTIES}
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
        beneficiamentoCounterparties={BENEFICIAMENTO_COUNTERPARTIES}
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
        beneficiamentoCounterparties={BENEFICIAMENTO_COUNTERPARTIES}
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
        beneficiamentoCounterparties={[]}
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

  it('keeps CustodyTransferConsole free of Node built-ins and server/admin imports while pinning America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/portal/CustodyTransferConsole.tsx'),
      'utf8',
    );

    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });
});
