import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';

const { mockCropStoneEdgeStrip, mockFetch, mockCreateObjectUrl, mockRevokeObjectUrl } =
  vi.hoisted(() => ({
    mockCropStoneEdgeStrip: vi.fn(),
    mockFetch: vi.fn(),
    mockCreateObjectUrl: vi.fn(),
    mockRevokeObjectUrl: vi.fn(),
  }));

vi.mock('@/lib/ocr/crop', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ocr/crop')>('@/lib/ocr/crop');
  return {
    ...actual,
    cropStoneEdgeStrip: mockCropStoneEdgeStrip,
  };
});

import { StoneEdgeOcrCapture } from './StoneEdgeOcrCapture';

const VALID_CODE = appendDammCheckDigit('739104825');
const VALID_FORMATTED = `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`;
const ALT_VALID_CODE = appendDammCheckDigit('812345678');
const ALT_VALID_FORMATTED = `${ALT_VALID_CODE.slice(0, 3)}-${ALT_VALID_CODE.slice(3, 6)}-${ALT_VALID_CODE.slice(6)}`;
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

beforeEach(() => {
  vi.clearAllMocks();
  let counter = 0;
  mockCreateObjectUrl.mockImplementation(() => `blob:stone-preview-${++counter}`);
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: mockCreateObjectUrl,
    revokeObjectURL: mockRevokeObjectUrl,
  });
  vi.stubGlobal('fetch', mockFetch);

  mockCropStoneEdgeStrip.mockResolvedValue({
    blob: new Blob([new Uint8Array(4096)], { type: 'image/jpeg' }),
    mimeType: 'image/jpeg',
    bytes: 4096,
    width: 720,
    height: 120,
    quality: 0.85,
    scaleFactor: 1,
    cropRect: { x: 0, y: 0, width: 720, height: 120 },
    sourceWidth: 1600,
    sourceHeight: 900,
  });

  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      ok: true,
      payloadBytes: 4096,
      certCodeLength: 10,
      providerUsed: 'google-vision',
      attemptedProviders: ['google-vision'],
      requiresUserConfirmation: true,
      result: {
        providerId: 'google-vision',
        label: 'Google Cloud Vision (TEXT_DETECTION)',
        enabled: true,
        rawText: VALID_FORMATTED,
        normalizedDigits: VALID_CODE,
        formattedCode: VALID_FORMATTED,
        validDamm: true,
        candidates: [
          {
            digits: VALID_CODE,
            formatted: VALID_FORMATTED,
            validDamm: true,
            source: 'exact-token',
            editDistance: 0,
          },
          {
            digits: ALT_VALID_CODE,
            formatted: ALT_VALID_FORMATTED,
            validDamm: true,
            source: 'sliding-window',
            editDistance: 4,
          },
        ],
        latencyMs: 110,
        estimatedCostBrlPer1k: 8.7,
        editDistance: 0,
        exactMatch: true,
      },
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('StoneEdgeOcrCapture', () => {
  it('renders mobile camera file input with accept="image/*" and capture="environment" plus 15-20 cm framing guidance', () => {
    render(<StoneEdgeOcrCapture mode="lookup" onConfirmCode={vi.fn()} />);

    const input = screen.getByTestId('ocr-stone-photo-input') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).toHaveAttribute('capture', 'environment');
    expect(screen.getByText(/15–20 cm/)).toBeInTheDocument();
  });

  it('crops 1:6 strip (<300 KB), posts to /api/ocr, pre-fills editable input WITHOUT auto-submitting, and requires explicit 1-tap confirmation', async () => {
    const onConfirmCode = vi.fn();
    render(
      <StoneEdgeOcrCapture
        mode="lookup"
        expectedCode={VALID_CODE}
        onConfirmCode={onConfirmCode}
      />,
    );

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'borda.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('ocr-stone-photo-input'), {
      target: { files: [file] },
    });

    fireEvent.click(screen.getByRole('button', { name: /Recortar e Ler Carimbo/i }));

    await waitFor(() => {
      expect(screen.getByTestId('ocr-cropped-strip-preview')).toBeInTheDocument();
    });

    expect(mockCropStoneEdgeStrip).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/ocr',
      expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
    );
    const postedForm = mockFetch.mock.calls[0]?.[1]?.body as FormData;
    expect(postedForm.get('expectedCode')).toBe(VALID_CODE);

    // Pre-filled best candidate MUST NOT trigger onConfirmCode automatically
    const input = screen.getByTestId('ocr-confirm-digits-input') as HTMLInputElement;
    expect(input.value).toBe(VALID_FORMATTED);
    expect(onConfirmCode).not.toHaveBeenCalled();
    expect(screen.getByTestId('ocr-manual-damm-status')).toHaveTextContent('Damm Válido');

    // Selecting candidate chip updates editable input without calling onConfirmCode
    const useButtons = screen.getAllByRole('button', { name: /Usar leitura/i });
    fireEvent.click(useButtons[1]);
    expect(input.value).toBe(ALT_VALID_FORMATTED);
    expect(onConfirmCode).not.toHaveBeenCalled();

    // Editing to invalid Damm disables confirm button in lookup mode
    fireEvent.change(input, { target: { value: INVALID_CODE } });
    expect(screen.getByTestId('ocr-manual-damm-status')).toHaveTextContent('Damm Inválido');
    const confirmBtn = screen.getByRole('button', { name: /Confirmar código lido/i });
    expect(confirmBtn).toBeDisabled();

    // Restoring valid digits enables confirmation; explicit click invokes onConfirmCode once
    fireEvent.change(input, { target: { value: VALID_CODE } });
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    expect(onConfirmCode).toHaveBeenCalledTimes(1);
    expect(onConfirmCode).toHaveBeenCalledWith(
      VALID_CODE,
      expect.objectContaining({
        providerUsed: 'google-vision',
        attemptedProviders: ['google-vision'],
        payloadBytes: 4096,
        validDamm: true,
      }),
    );
  });

  it('allows confirming exact-length invalid Damm digits in receive_match mode so forged physical stamps can be flagged', async () => {
    const onConfirmCode = vi.fn();
    render(
      <StoneEdgeOcrCapture
        mode="receive_match"
        expectedCode={VALID_CODE}
        onConfirmCode={onConfirmCode}
      />,
    );

    const input = screen.getByTestId('ocr-confirm-digits-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: INVALID_CODE } });

    expect(screen.getByTestId('ocr-manual-damm-status')).toHaveTextContent('Damm Inválido');
    const confirmBtn = screen.getByRole('button', { name: /Confirmar código lido/i });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    expect(onConfirmCode).toHaveBeenCalledWith(
      INVALID_CODE,
      expect.objectContaining({ validDamm: false }),
    );
  });

  it('displays accessible role=alert fallback on 429/503 OCR errors while preserving manual input against cropped strip', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({
        ok: false,
        error: 'Motores OCR indisponíveis no momento.',
      }),
    });

    const onConfirmCode = vi.fn();
    render(<StoneEdgeOcrCapture mode="lookup" onConfirmCode={onConfirmCode} />);

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'borda.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByTestId('ocr-stone-photo-input'), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole('button', { name: /Recortar e Ler Carimbo/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Motores OCR indisponíveis/i);
    });
    expect(screen.getByTestId('ocr-cropped-strip-preview')).toBeInTheDocument();

    const input = screen.getByTestId('ocr-confirm-digits-input');
    fireEvent.change(input, { target: { value: VALID_CODE } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar código lido/i }));
    expect(onConfirmCode).toHaveBeenCalledWith(VALID_CODE, expect.objectContaining({ validDamm: true }));
  });

  it('keeps StoneEdgeOcrCapture strictly browser-safe with zero server/Node/registry imports', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ocr/StoneEdgeOcrCapture.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/['"]server-only['"]/);
    expect(source).not.toMatch(/@\/lib\/supabase\/(?:server|admin)/);
    expect(source).not.toMatch(/@\/lib\/ocr\/registry/);
    expect(source).not.toMatch(/providers\//);
  });
});
