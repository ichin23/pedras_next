import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const { mockMarkReadyForClaimAction, mockCancelReadyForClaimAction, mockRefresh } = vi.hoisted(
  () => ({
    mockMarkReadyForClaimAction: vi.fn(),
    mockCancelReadyForClaimAction: vi.fn(),
    mockRefresh: vi.fn(),
  }),
);

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: mockRefresh }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/app/painel/entregas/actions', () => ({
  markReadyForClaimAction: mockMarkReadyForClaimAction,
  cancelReadyForClaimAction: mockCancelReadyForClaimAction,
}));

import { ConsumerDeliveryConsole } from './ConsumerDeliveryConsole';

const CODE_ACTIVE = appendDammCheckDigit('739104825');
const CODE_CLAIMED = appendDammCheckDigit('222222222');

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('ConsumerDeliveryConsole', () => {
  it('generates a 6-digit PIN, exposes WhatsApp share link, and supports cancellation before claim', async () => {
    mockMarkReadyForClaimAction.mockResolvedValueOnce({
      ok: true,
      certificateId: 'c1',
      certificateCode: CODE_ACTIVE,
      status: 'ready_for_claim',
      deliveryPin: '654321',
      claimReadyAt: '2026-11-26T12:00:00Z',
      reissued: false,
      message: 'Lote liberado com sucesso.',
    });

    mockCancelReadyForClaimAction.mockResolvedValueOnce({
      ok: true,
      certificateId: 'c1',
      certificateCode: CODE_ACTIVE,
      status: 'active',
      deliveryPin: null,
      message: 'Liberação cancelada.',
    });

    render(
      <ConsumerDeliveryConsole
        company={{
          id: 'co-loja',
          tradeName: 'Loja Pedra Nobre',
          role: 'loja',
          municipality: 'São Paulo',
          stateUf: 'SP',
        }}
        certificates={[
          {
            id: 'c1',
            certificate_code: CODE_ACTIVE,
            depth: 1,
            parent_id: 'root-1',
            current_custodian_company_id: 'co-loja',
            status: 'active',
            stone_variety: 'Pedra São Thomé Branca',
            initial_weight_kg: 400,
            area_m2: 8,
            thickness_mm: 18,
            piece_count: 20,
            quarry_lot_ref: 'Frente Norte',
            claim_ready_at: null,
            updated_at: '2026-11-26T10:00:00Z',
          },
          {
            id: 'c2',
            certificate_code: CODE_CLAIMED,
            depth: 1,
            parent_id: 'root-1',
            current_custodian_company_id: 'co-loja',
            status: 'claimed',
            stone_variety: 'Pedra São Thomé Amarela',
            initial_weight_kg: 250,
            area_m2: null,
            thickness_mm: null,
            piece_count: null,
            quarry_lot_ref: null,
            claim_ready_at: '2026-11-25T10:00:00Z',
            updated_at: '2026-11-25T15:00:00Z',
          },
        ]}
        claims={[
          {
            id: 'claim-1',
            certificate_id: 'c2',
            claimed_at: '2026-11-25T15:00:00Z',
            seller_stage: 'loja',
          },
        ]}
      />,
    );

    expect(screen.getByTestId('claimed-delivery-c2')).toHaveTextContent('25/11/2026');

    fireEvent.click(screen.getByRole('button', { name: /Liberar para Entrega \(Gerar PIN\)/i }));

    await waitFor(() => {
      expect(screen.getByTestId('ready-delivery-c1')).toBeInTheDocument();
      expect(screen.getByTestId('issued-pin-c1')).toHaveTextContent('654321');
    });

    const whatsappLink = screen.getByRole('link', { name: /Compartilhar no WhatsApp/i });
    expect(whatsappLink).toHaveAttribute('href', expect.stringContaining('https://wa.me/?text='));
    expect(whatsappLink).toHaveAttribute('href', expect.stringContaining('654321'));

    fireEvent.click(screen.getByRole('button', { name: /Cancelar liberação/i }));

    await waitFor(() => {
      expect(screen.getByTestId('eligible-delivery-c1')).toBeInTheDocument();
    });
  });

  it('keeps ConsumerDeliveryConsole strictly browser-safe and pins America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/portal/ConsumerDeliveryConsole.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:admin|server)/);
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });
});
