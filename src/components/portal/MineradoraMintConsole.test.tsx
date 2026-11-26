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
  mockMintOriginBlockAction,
  mockClipboardWriteText,
  mockWindowPrint,
} = vi.hoisted(() => ({
  mockRefresh: vi.fn(),
  mockToastSuccess: vi.fn(),
  mockToastError: vi.fn(),
  mockMintOriginBlockAction: vi.fn(),
  mockClipboardWriteText: vi.fn(),
  mockWindowPrint: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
  usePathname: () => '/painel/emitir',
}));

vi.mock('sonner', () => ({
  toast: {
    success: mockToastSuccess,
    error: mockToastError,
  },
}));

vi.mock('@/app/painel/emitir/actions', () => ({
  mintOriginBlockAction: mockMintOriginBlockAction,
}));

import {
  MineradoraMintConsole,
  type MintedCertificateRow,
  type MineradoraCompanySummary,
} from './MineradoraMintConsole';

const SAMPLE_CODE_1 = appendDammCheckDigit('482910384');
const SAMPLE_CODE_2 = appendDammCheckDigit('739104825');
const MINTED_CODE_NEW = appendDammCheckDigit('918273645');

const SAMPLE_COMPANY: MineradoraCompanySummary = {
  id: '10000000-0000-4000-8000-000000000001',
  tradeName: 'Mineradora Serra Branca',
  municipality: 'São Thomé das Letras',
  stateUf: 'MG',
};

const SAMPLE_CERTIFICATES: MintedCertificateRow[] = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    certificate_code: SAMPLE_CODE_1,
    parent_id: null,
    root_id: '20000000-0000-4000-8000-000000000001',
    depth: 0,
    origin_company_id: SAMPLE_COMPANY.id,
    issuer_company_id: SAMPLE_COMPANY.id,
    current_custodian_company_id: SAMPLE_COMPANY.id,
    current_stage: 'mineradora',
    status: 'active',
    initial_weight_kg: 2450.5,
    allocated_weight_kg: 0,
    waste_weight_kg: 0,
    area_m2: 44.5,
    thickness_mm: null,
    dimensions_cm: '220 x 110 x 45',
    piece_count: null,
    stone_variety: 'Pedra São Thomé Branca',
    quarry_lot_ref: 'Frente Sul — Bancada 03',
    notes: 'Bloco limpo de primeira camada.',
    evidence_photo_path: null,
    claim_token_hash: null,
    claim_ready_at: null,
    claim_ready_by: null,
    claim_ready_company_id: null,
    created_at: '2026-11-25T15:00:00Z',
    updated_at: '2026-11-25T15:00:00Z',
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    certificate_code: SAMPLE_CODE_2,
    parent_id: null,
    root_id: '20000000-0000-4000-8000-000000000002',
    depth: 0,
    origin_company_id: SAMPLE_COMPANY.id,
    issuer_company_id: SAMPLE_COMPANY.id,
    current_custodian_company_id: SAMPLE_COMPANY.id,
    current_stage: 'mineradora',
    status: 'in_transit',
    initial_weight_kg: 1800,
    allocated_weight_kg: 0,
    waste_weight_kg: 0,
    area_m2: null,
    thickness_mm: null,
    dimensions_cm: null,
    piece_count: null,
    stone_variety: 'Pedra São Thomé Amarela',
    quarry_lot_ref: 'Setor Norte — Lote 08',
    notes: null,
    evidence_photo_path: null,
    claim_token_hash: null,
    claim_ready_at: null,
    claim_ready_by: null,
    claim_ready_company_id: null,
    created_at: '2026-11-25T16:30:00Z',
    updated_at: '2026-11-25T16:30:00Z',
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

describe('MineradoraMintConsole', () => {
  it('renders lean quarry form and minted blocks with formatted XXX-XXX-XXXX and America/Sao_Paulo timestamps', () => {
    render(
      <MineradoraMintConsole
        company={SAMPLE_COMPANY}
        certificates={SAMPLE_CERTIFICATES}
      />,
    );

    const formattedFirst = `${SAMPLE_CODE_1.slice(0, 3)}-${SAMPLE_CODE_1.slice(3, 6)}-${SAMPLE_CODE_1.slice(6, 10)}`;
    const firstCard = screen.getByTestId(
      'minted-cert-20000000-0000-4000-8000-000000000001',
    );
    expect(within(firstCard).getByText(formattedFirst)).toBeInTheDocument();
    expect(within(firstCard).getByText('Ativo em custódia')).toBeInTheDocument();
    expect(within(firstCard).getByText('25/11/2026, 12:00')).toBeInTheDocument();
    expect(
      within(firstCard).getByRole('link', { name: /Enviar ao Beneficiamento/i }),
    ).toHaveAttribute('href', '/painel/transferir');

    const secondCard = screen.getByTestId(
      'minted-cert-20000000-0000-4000-8000-000000000002',
    );
    expect(within(secondCard).getByText('Em trânsito')).toBeInTheDocument();
    expect(within(secondCard).getByText('25/11/2026, 13:30')).toBeInTheDocument();
    expect(
      within(secondCard).queryByRole('link', { name: /Enviar ao Beneficiamento/i }),
    ).not.toBeInTheDocument();
  });

  it('preserves the exact idempotencyKey across failed and rejected 3G retries and rotates only after ok: true', async () => {
    const formattedMinted = `${MINTED_CODE_NEW.slice(0, 3)}-${MINTED_CODE_NEW.slice(3, 6)}-${MINTED_CODE_NEW.slice(6, 10)}`;
    mockMintOriginBlockAction
      .mockResolvedValueOnce({
        ok: false,
        error: 'Tempo limite na rede 3G.',
      })
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce({
        ok: true,
        certificate: {
          certificateId: '30000000-0000-4000-8000-000000000099',
          certificateCode: MINTED_CODE_NEW,
          formattedCode: formattedMinted,
          idempotentReplay: false,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        certificate: {
          certificateId: '30000000-0000-4000-8000-000000000100',
          certificateCode: SAMPLE_CODE_1,
          formattedCode: `${SAMPLE_CODE_1.slice(0, 3)}-${SAMPLE_CODE_1.slice(3, 6)}-${SAMPLE_CODE_1.slice(6, 10)}`,
          idempotentReplay: false,
        },
      });

    render(
      <MineradoraMintConsole
        company={SAMPLE_COMPANY}
        certificates={SAMPLE_CERTIFICATES}
      />,
    );

    const lotInput = screen.getByLabelText(/Setor \/ Referência do Lote na Jazida/i);
    const weightInput = screen.getByLabelText(/Peso inicial do bloco/i);

    fireEvent.change(lotInput, { target: { value: 'Frente Leste — Lote 12' } });
    fireEvent.change(weightInput, { target: { value: '3100' } });

    const submitButton = screen.getByRole('button', {
      name: /Emitir Certificado de Origem/i,
    });

    // Attempt 1: server action returns ok: false
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockMintOriginBlockAction).toHaveBeenCalledTimes(1));
    expect(
      screen.getByText(/Chave de idempotência preservada para reenvio seguro sem duplicação/i),
    ).toBeInTheDocument();

    // Attempt 2: thrown network error
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockMintOriginBlockAction).toHaveBeenCalledTimes(2));

    // Attempt 3: succeeds
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockMintOriginBlockAction).toHaveBeenCalledTimes(3));

    const firstKey = mockMintOriginBlockAction.mock.calls[0][0].idempotencyKey;
    const secondKey = mockMintOriginBlockAction.mock.calls[1][0].idempotencyKey;
    const thirdKey = mockMintOriginBlockAction.mock.calls[2][0].idempotencyKey;

    expect(firstKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(secondKey).toBe(firstKey);
    expect(thirdKey).toBe(firstKey);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText(formattedMinted)).toBeInTheDocument();

    // Attempt 4 (new block): must have rotated to a fresh UUID
    fireEvent.change(screen.getByLabelText(/Setor \/ Referência do Lote na Jazida/i), {
      target: { value: 'Frente Oeste — Lote 14' },
    });
    fireEvent.change(screen.getByLabelText(/Peso inicial do bloco/i), {
      target: { value: '1950' },
    });
    fireEvent.click(submitButton);
    await waitFor(() => expect(mockMintOriginBlockAction).toHaveBeenCalledTimes(4));

    const fourthKey = mockMintOriginBlockAction.mock.calls[3][0].idempotencyKey;
    expect(fourthKey).not.toBe(firstKey);
  });

  it('supports custom stone variety, optional fields, and crypto.getRandomValues fallback', async () => {
    const originalRandomUuid = globalThis.crypto.randomUUID;
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      configurable: true,
      value: undefined,
    });

    try {
      mockMintOriginBlockAction.mockResolvedValueOnce({
        ok: true,
        certificate: {
          certificateId: '30000000-0000-4000-8000-000000000101',
          certificateCode: MINTED_CODE_NEW,
          formattedCode: `${MINTED_CODE_NEW.slice(0, 3)}-${MINTED_CODE_NEW.slice(3, 6)}-${MINTED_CODE_NEW.slice(6, 10)}`,
          idempotentReplay: false,
        },
      });

      render(<MineradoraMintConsole company={SAMPLE_COMPANY} certificates={[]} />);

      fireEvent.change(screen.getByLabelText(/Variedade da pedra/i), {
        target: { value: '__custom__' },
      });

      const customInput = screen.getByLabelText(/Variedade personalizada/i);
      fireEvent.change(customInput, { target: { value: 'Quartzito Azul Especial' } });
      fireEvent.change(screen.getByLabelText(/Setor \/ Referência do Lote na Jazida/i), {
        target: { value: 'Setor C — Lote 02' },
      });
      fireEvent.change(screen.getByLabelText(/Peso inicial do bloco/i), {
        target: { value: '1250' },
      });

      fireEvent.click(
        screen.getByRole('button', { name: /Dados opcionais do bloco/i }),
      );
      fireEvent.change(screen.getByLabelText(/Área estimada/i), {
        target: { value: '24.5' },
      });
      fireEvent.change(screen.getByLabelText(/Dimensões \(cm\)/i), {
        target: { value: '200 x 100 x 40' },
      });

      fireEvent.click(
        screen.getByRole('button', { name: /Emitir Certificado de Origem/i }),
      );

      await waitFor(() => expect(mockMintOriginBlockAction).toHaveBeenCalledTimes(1));
      const sent = mockMintOriginBlockAction.mock.calls[0][0];
      expect(sent.stoneVariety).toBe('Quartzito Azul Especial');
      expect(sent.areaM2).toBe('24.5');
      expect(sent.dimensionsCm).toBe('200 x 100 x 40');
      expect(sent.idempotencyKey).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    } finally {
      Object.defineProperty(globalThis.crypto, 'randomUUID', {
        configurable: true,
        value: originalRandomUuid,
      });
    }
  });

  it('copies formatted XXX-XXX-XXXX in 1 tap and opens Ficha de Carimbo 1 cm calling window.print()', async () => {
    render(
      <MineradoraMintConsole
        company={SAMPLE_COMPANY}
        certificates={SAMPLE_CERTIFICATES}
      />,
    );

    const formattedFirst = `${SAMPLE_CODE_1.slice(0, 3)}-${SAMPLE_CODE_1.slice(3, 6)}-${SAMPLE_CODE_1.slice(6, 10)}`;
    const firstCard = screen.getByTestId(
      'minted-cert-20000000-0000-4000-8000-000000000001',
    );

    fireEvent.click(within(firstCard).getByRole('button', { name: /Copiar código/i }));
    await waitFor(() =>
      expect(mockClipboardWriteText).toHaveBeenCalledWith(formattedFirst),
    );
    expect(mockToastSuccess).toHaveBeenCalled();

    fireEvent.click(
      within(firstCard).getByRole('button', { name: /Imprimir Ficha 1 cm/i }),
    );

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/Ficha de Carimbo 1 cm/i)).toBeInTheDocument();
    expect(within(dialog).getByText(formattedFirst)).toBeInTheDocument();
    expect(within(dialog).getByText(new RegExp(SAMPLE_CODE_1))).toBeInTheDocument();
    expect(within(dialog).getByText(/OCR-B/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/DIN 1451/i)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: /Imprimir Ficha/i }));
    expect(mockWindowPrint).toHaveBeenCalledTimes(1);
  });

  it('keeps MineradoraMintConsole free of Node built-ins and server/admin imports while pinning America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/portal/MineradoraMintConsole.tsx'),
      'utf8',
    );

    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });
});
