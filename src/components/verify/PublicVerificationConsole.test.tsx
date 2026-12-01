import fs from 'node:fs';
import path from 'node:path';
import { forwardRef, useImperativeHandle } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import {
  SKIPPED_DOMESTIC_STAGE_BADGE,
  type PublicLookupFoundData,
} from '@/lib/validation/public-lookup';

const { mockCropStoneEdgeStrip, mockFetch, mockTurnstileReset, mockTurnstileRender } = vi.hoisted(
  () => ({
    mockCropStoneEdgeStrip: vi.fn(),
    mockFetch: vi.fn(),
    mockTurnstileReset: vi.fn(),
    mockTurnstileRender: vi.fn(),
  }),
);

vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: forwardRef(function MockTurnstile(
    props: {
      siteKey: string;
      options?: { action?: string };
      onSuccess?: (token: string) => void;
    },
    ref: React.ForwardedRef<{ reset: () => void } | undefined>,
  ) {
    mockTurnstileRender(props);
    useImperativeHandle(ref, () => ({
      reset: mockTurnstileReset,
    }));
    return (
      <button
        type="button"
        data-testid="mock-turnstile-widget"
        data-sitekey={props.siteKey}
        data-action={props.options?.action ?? ''}
        onClick={() => props.onSuccess?.('mock-cf-token')}
      >
        Resolver Turnstile Mock
      </button>
    );
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/verificar',
}));

vi.mock('@/lib/ocr/crop', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ocr/crop')>('@/lib/ocr/crop');
  return {
    ...actual,
    cropStoneEdgeStrip: mockCropStoneEdgeStrip,
  };
});

import { PublicVerificationConsole } from './PublicVerificationConsole';

const ROOT_CODE = appendDammCheckDigit('111111111');
const CHILD_CODE = appendDammCheckDigit('739104825');
const INVALID_CODE = `${CHILD_CODE.slice(0, -1)}${CHILD_CODE.endsWith('0') ? '1' : '0'}`;

function buildFoundPayload(
  overrides?: Partial<PublicLookupFoundData>,
): PublicLookupFoundData {
  return {
    found: true,
    certificate: {
      id: 'cert-child-1',
      certificate_code: CHILD_CODE,
      parent_id: 'cert-root-1',
      root_id: 'cert-root-1',
      depth: 1,
      current_stage: 'loja',
      status: 'active',
      initial_weight_kg: 400,
      allocated_weight_kg: 0,
      waste_weight_kg: 0,
      area_m2: 7.5,
      thickness_mm: 20,
      dimensions_cm: '100x50x2',
      piece_count: 15,
      stone_variety: 'Pedra São Thomé Branca',
      quarry_lot_ref: 'Frente Norte 01',
      created_at: '2026-11-25T13:00:00Z',
      updated_at: '2026-11-25T16:00:00Z',
    },
    origin_company: {
      id: 'co-min',
      trade_name: 'Mineradora Jazida Real',
      role: 'mineradora',
      municipality: 'São Thomé das Letras',
      state_uf: 'MG',
      status: 'approved',
    },
    current_custodian: {
      id: 'co-loja',
      trade_name: 'Loja Pedra Nobre',
      role: 'loja',
      municipality: 'São Paulo',
      state_uf: 'SP',
      status: 'approved',
    },
    root_certificate: {
      id: 'cert-root-1',
      certificate_code: ROOT_CODE,
      parent_id: null,
      root_id: 'cert-root-1',
      depth: 0,
      current_stage: 'beneficiamento',
      status: 'partially_split',
      initial_weight_kg: 1000,
      allocated_weight_kg: 400,
      waste_weight_kg: 50,
      area_m2: null,
      thickness_mm: null,
      dimensions_cm: '180x110x90',
      piece_count: null,
      stone_variety: 'Pedra São Thomé Branca',
      quarry_lot_ref: 'Frente Norte 01',
      created_at: '2026-11-25T11:00:00Z',
      updated_at: '2026-11-25T13:00:00Z',
    },
    parent_certificate: null,
    ancestors: [
      {
        id: 'cert-root-1',
        certificate_code: ROOT_CODE,
        parent_id: null,
        root_id: 'cert-root-1',
        depth: 0,
        current_stage: 'beneficiamento',
        status: 'partially_split',
        initial_weight_kg: 1000,
        allocated_weight_kg: 400,
        waste_weight_kg: 50,
        area_m2: null,
        thickness_mm: null,
        dimensions_cm: '180x110x90',
        piece_count: null,
        stone_variety: 'Pedra São Thomé Branca',
        quarry_lot_ref: 'Frente Norte 01',
        created_at: '2026-11-25T11:00:00Z',
        updated_at: '2026-11-25T13:00:00Z',
      },
    ],
    direct_children_count: 0,
    direct_children: [],
    pending_transfer: null,
    timeline: [
      {
        id: 10,
        event_type: 'certificate_minted',
        certificate_id: 'cert-root-1',
        certificate_code: ROOT_CODE,
        certificate_depth: 0,
        from_stage: null,
        to_stage: 'mineradora',
        created_at: '2026-11-25T11:00:00Z',
        actor_company: {
          id: 'co-min',
          trade_name: 'Mineradora Jazida Real',
          role: 'mineradora',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          status: 'approved',
        },
        from_company: null,
        to_company: null,
        skipped_stages: [],
      },
      {
        id: 11,
        event_type: 'transfer_confirmed',
        certificate_id: 'cert-child-1',
        certificate_code: CHILD_CODE,
        certificate_depth: 1,
        from_stage: 'beneficiamento',
        to_stage: 'loja',
        created_at: '2026-11-25T16:00:00Z',
        actor_company: {
          id: 'co-loja',
          trade_name: 'Loja Pedra Nobre',
          role: 'loja',
          municipality: 'São Paulo',
          state_uf: 'SP',
          status: 'approved',
        },
        from_company: {
          id: 'co-benef',
          trade_name: 'Serraria Serrinha',
          role: 'beneficiamento',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          status: 'approved',
        },
        to_company: {
          id: 'co-loja',
          trade_name: 'Loja Pedra Nobre',
          role: 'loja',
          municipality: 'São Paulo',
          state_uf: 'SP',
          status: 'approved',
        },
        skipped_stages: ['importadora', 'distribuidora'],
      },
    ],
    skipped_stages: ['importadora', 'distribuidora'],
    is_direct_domestic_sale: true,
    retroactive_warnings: [],
    claim_info: {
      is_claimed: false,
      is_ready_for_claim: false,
      claim_ready_at: null,
      claimed_at: null,
      seller_company: null,
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:verify-preview'),
    revokeObjectURL: vi.fn(),
  });
  vi.stubGlobal('fetch', mockFetch);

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
});

describe('PublicVerificationConsole', () => {
  it('validates manual Damm digits locally without hitting /api/public/lookup on invalid input and submits valid codes', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => buildFoundPayload(),
    });

    render(<PublicVerificationConsole certCodeLength={10} />);

    const input = screen.getByLabelText(/Código numérico do certificado/i) as HTMLInputElement;
    expect(input).toHaveAttribute('inputMode', 'numeric');

    fireEvent.change(input, { target: { value: INVALID_CODE } });
    expect(screen.getByTestId('manual-lookup-damm-status')).toHaveTextContent('Damm Inválido');
    fireEvent.submit(input.closest('form')!);
    expect(mockFetch).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: CHILD_CODE } });
    expect(screen.getByTestId('manual-lookup-damm-status')).toHaveTextContent('Damm Válido');
    fireEvent.click(screen.getByRole('button', { name: /Verificar Origem/i }));

    await waitFor(() => {
      expect(screen.getByTestId('authenticity-status-card')).toBeInTheDocument();
    });
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/public/lookup',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ code: CHILD_CODE }),
      }),
    );
    expect(screen.queryByTestId('retroactive-warnings-banner')).not.toBeInTheDocument();
  });

  it('embeds collapsible StoneEdgeOcrCapture and looks up ONLY after explicit 1-tap user confirmation', async () => {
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
            rawText: CHILD_CODE,
            normalizedDigits: CHILD_CODE,
            formattedCode: CHILD_CODE,
            validDamm: true,
            candidates: [],
            latencyMs: 90,
            estimatedCostBrlPer1k: 8.7,
            editDistance: null,
            exactMatch: false,
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => buildFoundPayload(),
      });

    render(<PublicVerificationConsole certCodeLength={10} />);

    fireEvent.click(screen.getByRole('button', { name: /Ler carimbo 1 cm pela câmera/i }));

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'pedra.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('ocr-stone-photo-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Recortar e Ler Carimbo/i }));

    await waitFor(() => {
      expect(screen.getByTestId('ocr-cropped-strip-preview')).toBeInTheDocument();
    });

    // Only /api/ocr should have fired so far; /api/public/lookup MUST wait for 1-tap confirm
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/ocr', expect.anything());

    fireEvent.click(screen.getByRole('button', { name: /Confirmar código lido/i }));

    await waitFor(() => {
      expect(screen.getByTestId('authenticity-status-card')).toBeInTheDocument();
    });
    expect(mockFetch).toHaveBeenCalledWith('/api/public/lookup', expect.anything());
  });

  it('renders high-visibility GOV-05 retroactive suspension warning, skipped domestic stages badge, and America/Sao_Paulo timeline', () => {
    const foundWithWarning = buildFoundPayload({
      retroactive_warnings: [
        {
          company_id: 'co-min',
          trade_name: 'Mineradora Jazida Real',
          role: 'mineradora',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          warning_note: 'Suspeita de lote irregular em inspeção técnica.',
          suspension_reason: 'Bloqueio cautelar',
          updated_at: '2026-11-25T18:00:00Z',
        },
      ],
    });

    render(
      <PublicVerificationConsole
        initialCode={CHILD_CODE}
        initialResult={foundWithWarning}
        certCodeLength={10}
      />,
    );

    const warningBanner = screen.getByTestId('retroactive-warnings-banner');
    expect(warningBanner).toHaveTextContent(/Alerta de Suspensão Retroativa/i);
    expect(warningBanner).toHaveTextContent('Mineradora Jazida Real');
    expect(warningBanner).toHaveTextContent('Suspeita de lote irregular em inspeção técnica.');

    const timeline = screen.getByTestId('custody-timeline');
    expect(timeline).toHaveTextContent(SKIPPED_DOMESTIC_STAGE_BADGE);
    expect(timeline).toHaveTextContent(/Importadora e Distribuidora/);
    expect(timeline).toHaveTextContent('25/11/2026, 13:00');
  });

  it('renders non-misleading stage context warnings when lot is still at Mineradora or in_transit', () => {
    const quarryLot = buildFoundPayload({
      certificate: {
        ...buildFoundPayload().certificate,
        depth: 0,
        parent_id: null,
        current_stage: 'mineradora',
        status: 'active',
      },
      current_custodian: {
        id: 'co-min',
        trade_name: 'Mineradora Jazida Real',
        role: 'mineradora',
        municipality: 'São Thomé das Letras',
        state_uf: 'MG',
        status: 'approved',
      },
      ancestors: [],
      skipped_stages: [],
      is_direct_domestic_sale: false,
    });

    const { rerender } = render(
      <PublicVerificationConsole
        initialCode={CHILD_CODE}
        initialResult={quarryLot}
        certCodeLength={10}
      />,
    );
    expect(screen.getByTestId('authenticity-status-card')).toHaveTextContent(
      /ainda registrado na mineradora/i,
    );

    const inTransitLot = buildFoundPayload({
      certificate: {
        ...buildFoundPayload().certificate,
        current_stage: 'beneficiamento',
        status: 'in_transit',
      },
      pending_transfer: {
        id: 'tx-1',
        status: 'pending',
        from_stage: 'beneficiamento',
        to_stage: 'loja',
        initiated_at: '2026-11-25T17:00:00Z',
        from_company: {
          id: 'co-benef',
          trade_name: 'Serraria Serrinha',
          role: 'beneficiamento',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          status: 'approved',
        },
        to_company: {
          id: 'co-loja',
          trade_name: 'Loja Pedra Nobre',
          role: 'loja',
          municipality: 'São Paulo',
          state_uf: 'SP',
          status: 'approved',
        },
      },
    });

    rerender(
      <PublicVerificationConsole
        initialCode={CHILD_CODE}
        initialResult={inTransitLot}
        certCodeLength={10}
      />,
    );
    expect(screen.getByTestId('authenticity-status-card')).toHaveTextContent(/em trânsito/i);
    expect(screen.getByTestId('authenticity-status-card')).toHaveTextContent('Loja Pedra Nobre');
  });

  it('displays accessible role=alert messages on 404 not_found and 429 rate limiting', async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({
          found: false,
          reason: 'not_found',
          certificate_code: CHILD_CODE,
          error: 'Certificado não encontrado na base oficial de Pedras de São Thomé.',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        json: async () => ({
          found: false,
          reason: 'rate_limited',
          error: 'Muitas consultas em sequência. Aguarde alguns segundos.',
        }),
      });

    render(<PublicVerificationConsole certCodeLength={10} />);

    const input = screen.getByLabelText(/Código numérico do certificado/i);
    fireEvent.change(input, { target: { value: CHILD_CODE } });
    fireEvent.click(screen.getByRole('button', { name: /Verificar Origem/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/não encontrado/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /Verificar Origem/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Muitas consultas/i);
    });
  });

  it('supports CLAIM-02 consumer claim with Turnstile, CLAIM-03 anti-cloning banner, and CLAIM-04 PDF download', async () => {
    const readyLot = buildFoundPayload({
      certificate: {
        ...buildFoundPayload().certificate,
        status: 'ready_for_claim',
      },
      claim_info: {
        is_claimed: false,
        is_ready_for_claim: true,
        claim_ready_at: '2026-11-26T09:00:00Z',
        claimed_at: null,
        seller_company: buildFoundPayload().current_custodian,
      },
    });

    const claimedRefreshed = buildFoundPayload({
      certificate: {
        ...buildFoundPayload().certificate,
        status: 'claimed',
        current_stage: 'consumidor_final',
      },
      claim_info: {
        is_claimed: true,
        is_ready_for_claim: false,
        claim_ready_at: '2026-11-26T09:00:00Z',
        claimed_at: '2026-11-26T13:15:00Z',
        seller_company: buildFoundPayload().current_custodian,
      },
    });

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        reason: 'claimed',
        certificate_code: CHILD_CODE,
        claimed_at: '2026-11-26T13:15:00Z',
        lookup: claimedRefreshed,
      }),
    });

    render(
      <PublicVerificationConsole
        initialCode={CHILD_CODE}
        initialResult={readyLot}
        certCodeLength={10}
        turnstileSiteKey=""
      />,
    );

    expect(screen.getByTestId('download-origin-pdf-link')).toHaveAttribute(
      'href',
      `/api/public/certificate-pdf/${CHILD_CODE}`,
    );

    const claimCard = screen.getByTestId('consumer-claim-card');
    expect(claimCard).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/PIN de Entrega \(6 dígitos\)/i), {
      target: { value: '482910' },
    });
    fireEvent.click(screen.getByLabelText(/Confirmar verificação antibot Turnstile/i));
    fireEvent.click(
      screen.getByRole('button', { name: /Confirmar Entrega e Travar Certificado/i }),
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/public/claim',
        expect.objectContaining({
          method: 'POST',
        }),
      );
      expect(screen.getByTestId('claim-success-banner')).toBeInTheDocument();
      expect(screen.getByTestId('already-claimed-warning-banner')).toHaveTextContent(
        /Certificado já reivindicado em/i,
      );
      expect(screen.getByTestId('already-claimed-warning-banner')).toHaveTextContent(
        /possível clonagem/i,
      );
    });
  });

  it('renders Turnstile widget with action consumer_claim and resets single-use token after failed claim', async () => {
    const readyLot = buildFoundPayload({
      certificate: {
        ...buildFoundPayload().certificate,
        status: 'ready_for_claim',
      },
      claim_info: {
        is_claimed: false,
        is_ready_for_claim: true,
        claim_ready_at: '2026-11-26T09:00:00Z',
        claimed_at: null,
        seller_company: buildFoundPayload().current_custodian,
      },
    });

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        ok: false,
        reason: 'invalid_pin',
        error: 'PIN de entrega incorreto.',
      }),
    });

    render(
      <PublicVerificationConsole
        initialCode={CHILD_CODE}
        initialResult={readyLot}
        certCodeLength={10}
        turnstileSiteKey="0x4AAAAAAGUV_URlaQF5-pyx"
      />,
    );

    const widget = screen.getByTestId('mock-turnstile-widget');
    expect(widget).toHaveAttribute('data-sitekey', '0x4AAAAAAGUV_URlaQF5-pyx');
    expect(widget).toHaveAttribute('data-action', 'consumer_claim');

    fireEvent.change(screen.getByLabelText(/PIN de Entrega \(6 dígitos\)/i), {
      target: { value: '999999' },
    });
    fireEvent.click(widget);
    fireEvent.click(
      screen.getByRole('button', { name: /Confirmar Entrega e Travar Certificado/i }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('claim-error-alert')).toHaveTextContent('PIN de entrega incorreto.');
      expect(mockTurnstileReset).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps PublicVerificationConsole strictly browser-safe and pins America/Sao_Paulo timezone', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/verify/PublicVerificationConsole.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:server|admin)/);
    expect(source).toContain("timeZone: 'America/Sao_Paulo'");
  });
});
