import fs from 'node:fs';
import path from 'node:path';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import type { OcrProviderResult } from '@/lib/ocr/types';

const {
  mockCropStoneEdgeStrip,
  mockPreprocessBlobForTesseract,
  mockRecognizeWithTesseractBrowser,
  mockFetch,
} = vi.hoisted(() => ({
  mockCropStoneEdgeStrip: vi.fn(),
  mockPreprocessBlobForTesseract: vi.fn(),
  mockRecognizeWithTesseractBrowser: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock('@/lib/ocr/crop', async () => {
  const actual = await vi.importActual<typeof import('@/lib/ocr/crop')>('@/lib/ocr/crop');
  return {
    ...actual,
    cropStoneEdgeStrip: mockCropStoneEdgeStrip,
  };
});

vi.mock('@/lib/ocr/preprocess', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/ocr/preprocess')>('@/lib/ocr/preprocess');
  return {
    ...actual,
    preprocessBlobForTesseract: mockPreprocessBlobForTesseract,
  };
});

vi.mock('@/lib/ocr/providers/tesseract-browser', () => ({
  recognizeWithTesseractBrowser: mockRecognizeWithTesseractBrowser,
}));

import { OcrSpikeWorkbench } from './OcrSpikeWorkbench';

const VALID_CODE = appendDammCheckDigit('739104825');
const VALID_FORMATTED = `${VALID_CODE.slice(0, 3)}-${VALID_CODE.slice(3, 6)}-${VALID_CODE.slice(6)}`;
const INVALID_CODE = `${VALID_CODE.slice(0, -1)}${VALID_CODE.endsWith('0') ? '1' : '0'}`;

beforeEach(() => {
  vi.clearAllMocks();
  let urlCounter = 0;
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => `blob:mock-${++urlCounter}`),
    revokeObjectURL: vi.fn(),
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

  mockPreprocessBlobForTesseract.mockResolvedValue({
    blob: new Blob([new Uint8Array(1024)], { type: 'image/png' }),
    mimeType: 'image/png',
    bytes: 1024,
    width: 720,
    height: 120,
  });

  const serverProviders: OcrProviderResult[] = [
    {
      providerId: 'google-vision',
      label: 'Google Cloud Vision (TEXT_DETECTION)',
      enabled: false,
      skippedReason: 'GOOGLE_CLOUD_VISION_API_KEY não configurada.',
      rawText: '',
      normalizedDigits: '',
      formattedCode: '',
      validDamm: false,
      candidates: [],
      latencyMs: 0,
      estimatedCostBrlPer1k: 8.7,
      editDistance: null,
      exactMatch: false,
    },
    {
      providerId: 'gemini',
      label: 'Gemini (gemini-3.5-flash-lite)',
      enabled: false,
      skippedReason: 'GEMINI_API_KEY não configurada.',
      rawText: '',
      normalizedDigits: '',
      formattedCode: '',
      validDamm: false,
      candidates: [],
      latencyMs: 0,
      estimatedCostBrlPer1k: 1.16,
      editDistance: null,
      exactMatch: false,
    },
  ];

  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      payloadBytes: 4096,
      certCodeLength: 10,
      providers: serverProviders,
    }),
  });

  mockRecognizeWithTesseractBrowser.mockResolvedValue({
    providerId: 'tesseract',
    label: 'Tesseract.js (Navegador)',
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
        editDistance: null,
      },
    ],
    latencyMs: 215,
    estimatedCostBrlPer1k: 0,
    editDistance: null,
    exactMatch: false,
    preprocessed: true,
  } satisfies OcrProviderResult);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('OcrSpikeWorkbench', () => {
  it('renders mobile camera capture input with accept="image/*" and capture="environment"', () => {
    render(<OcrSpikeWorkbench certCodeLength={10} />);

    const input = screen.getByTestId('stone-photo-input') as HTMLInputElement;
    expect(input).toHaveAttribute('type', 'file');
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).toHaveAttribute('capture', 'environment');
    expect(screen.getByText(/15–20 cm/)).toBeInTheDocument();
  });

  it('crops 1:6 strip, displays side-by-side cards, populates editable input on 1-tap without auto-submitting, and validates Damm live', async () => {
    render(<OcrSpikeWorkbench certCodeLength={10} />);

    const input = screen.getByTestId('stone-photo-input');
    const photoFile = new File([new Uint8Array([1, 2, 3, 4])], 'pedra.jpg', {
      type: 'image/jpeg',
    });
    fireEvent.change(input, { target: { files: [photoFile] } });

    const compareButton = screen.getByRole('button', { name: /Recortar e Comparar OCR/i });
    fireEvent.click(compareButton);

    await waitFor(() => {
      expect(screen.getByTestId('provider-card-google-vision')).toBeInTheDocument();
      expect(screen.getByTestId('provider-card-gemini')).toBeInTheDocument();
      expect(screen.getByTestId('provider-card-tesseract')).toBeInTheDocument();
    });

    expect(mockCropStoneEdgeStrip).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/api/spike/ocr', expect.objectContaining({ method: 'POST' }));
    expect(mockRecognizeWithTesseractBrowser).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('payload-budget')).toHaveTextContent('4.0 KB / 300 KB');

    // Clicking "Usar leitura" MUST ONLY populate the editable input, NEVER auto-submit
    const manualInput = screen.getByLabelText(/Código do certificado/i) as HTMLInputElement;
    expect(manualInput.value).toBe('');
    expect(screen.queryByTestId('confirmed-log')).not.toBeInTheDocument();

    const useButtons = screen.getAllByRole('button', { name: /Usar leitura/i });
    fireEvent.click(useButtons[0]);

    expect(manualInput.value).toBe(VALID_FORMATTED);
    expect(screen.getByTestId('manual-damm-status')).toHaveTextContent('Damm Válido');
    expect(screen.queryByTestId('confirmed-log')).not.toBeInTheDocument();

    // Editing to an invalid Damm digit immediately disables explicit confirmation
    fireEvent.change(manualInput, { target: { value: INVALID_CODE } });
    expect(screen.getByTestId('manual-damm-status')).toHaveTextContent('Damm Inválido');
    const confirmButton = screen.getByRole('button', { name: /Confirmar código manualmente/i });
    expect(confirmButton).toBeDisabled();

    // Restoring valid digits enables confirmation; explicit click logs confirmation
    fireEvent.change(manualInput, { target: { value: VALID_CODE } });
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    const log = screen.getByTestId('confirmed-log');
    expect(log).toHaveTextContent(VALID_FORMATTED);
  });

  it('imports strictly browser-safe OCR modules with zero Node built-ins or server adapters', () => {
    const source = fs.readFileSync(
      path.join(process.cwd(), 'src/components/spike/OcrSpikeWorkbench.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/from\s+['"]node:/);
    expect(source).not.toMatch(/providers\/(?:google-vision|gemini|tesseract-node)/);
    expect(source).not.toMatch(/@\/lib\/ocr\/registry/);
    expect(source).toContain('@/lib/ocr/providers/tesseract-browser');
  });
});
