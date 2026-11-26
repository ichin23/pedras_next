'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type SyntheticEvent,
} from 'react';
import ReactCrop, {
  centerCrop,
  makeAspectCrop,
  type Crop,
  type PercentCrop,
} from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatCertificateCode,
  getCertCodeLength,
  isValidDamm,
  normalizeCertificateDigits,
} from '@/lib/damm/damm';
import {
  cropStoneEdgeStrip,
  MAX_OCR_PAYLOAD_BYTES,
  ROI_ASPECT_RATIO,
  type CropRect,
  type CroppedStripResult,
} from '@/lib/ocr/crop';
import type { OcrProviderId, OcrProviderResult } from '@/lib/ocr/types';

export interface StoneEdgeOcrConfirmMeta {
  providerUsed: OcrProviderId | null;
  attemptedProviders: OcrProviderId[];
  payloadBytes: number | null;
  validDamm: boolean;
  rawText: string;
}

export interface StoneEdgeOcrCaptureProps {
  mode: 'lookup' | 'receive_match';
  expectedCode?: string;
  certCodeLength?: number;
  ocrEndpoint?: string;
  confirmLabel?: string;
  onConfirmCode: (digits: string, meta: StoneEdgeOcrConfirmMeta) => void | Promise<void>;
  onCancel?: () => void;
}

interface ImageDimensions {
  naturalWidth: number;
  naturalHeight: number;
}

interface OcrApiSuccessPayload {
  ok: true;
  payloadBytes: number;
  certCodeLength: number;
  providerUsed: OcrProviderId | null;
  attemptedProviders: OcrProviderId[];
  requiresUserConfirmation: true;
  result: OcrProviderResult;
}

interface OcrApiErrorPayload {
  ok?: false;
  error?: string;
}

const PROVIDER_DISPLAY_NAMES: Record<OcrProviderId, string> = {
  'google-vision': 'Google Cloud Vision',
  gemini: 'Gemini Flash-Lite',
  tesseract: 'Tesseract OCR',
};

function safeCreateObjectUrl(blob: Blob): string | null {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }
  return URL.createObjectURL(blob);
}

function safeRevokeObjectUrl(url: string | null): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

export function StoneEdgeOcrCapture({
  mode,
  expectedCode,
  certCodeLength,
  ocrEndpoint = '/api/ocr',
  confirmLabel = 'Confirmar código lido',
  onConfirmCode,
  onCancel,
}: StoneEdgeOcrCaptureProps) {
  const activeCodeLength = certCodeLength ?? getCertCodeLength();
  const maxKbLabel = Math.round(MAX_OCR_PAYLOAD_BYTES / 1024);
  const fileInputId = useId();
  const confirmInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState<ImageDimensions | null>(null);
  const [crop, setCrop] = useState<Crop | undefined>(undefined);
  const [percentCrop, setPercentCrop] = useState<PercentCrop | undefined>(undefined);

  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [croppedResult, setCroppedResult] = useState<CroppedStripResult | null>(null);
  const [cropPreviewUrl, setCropPreviewUrl] = useState<string | null>(null);
  const [ocrResponse, setOcrResponse] = useState<OcrApiSuccessPayload | null>(null);

  const [manualCodeInput, setManualCodeInput] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  useEffect(() => {
    return () => {
      safeRevokeObjectUrl(sourceUrl);
    };
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      safeRevokeObjectUrl(cropPreviewUrl);
    };
  }, [cropPreviewUrl]);

  const manualDigits = normalizeCertificateDigits(manualCodeInput).slice(0, activeCodeLength);
  const isManualValidDamm = isValidDamm(manualDigits, activeCodeLength);
  const hasExactLength = manualDigits.length === activeCodeLength;
  const canConfirm =
    !isConfirming && (mode === 'lookup' ? isManualValidDamm : hasExactLength);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    setErrorMessage(null);
    setOcrResponse(null);
    setCroppedResult(null);
    setCropPreviewUrl(null);
    setImageDimensions(null);
    setCrop(undefined);
    setPercentCrop(undefined);

    if (!file) {
      setSourceFile(null);
      setSourceUrl(null);
      return;
    }

    setSourceFile(file);
    setSourceUrl(safeCreateObjectUrl(file));
  }

  function handleImageLoad(event: SyntheticEvent<HTMLImageElement>): void {
    const img = event.currentTarget;
    const displayWidth = img.width || img.naturalWidth || 720;
    const displayHeight = img.height || img.naturalHeight || 120;

    setImageDimensions({
      naturalWidth: img.naturalWidth || displayWidth,
      naturalHeight: img.naturalHeight || displayHeight,
    });

    const initialCrop = centerCrop(
      makeAspectCrop(
        { unit: '%', width: 80 },
        ROI_ASPECT_RATIO,
        displayWidth,
        displayHeight,
      ),
      displayWidth,
      displayHeight,
    );

    setCrop(initialCrop);
    setPercentCrop(initialCrop);
  }

  function buildNaturalCropRect(): Partial<CropRect> | undefined {
    if (
      !imageDimensions ||
      imageDimensions.naturalWidth <= 0 ||
      imageDimensions.naturalHeight <= 0 ||
      !percentCrop ||
      percentCrop.width <= 0 ||
      percentCrop.height <= 0
    ) {
      return undefined;
    }

    return {
      x: Math.round((percentCrop.x / 100) * imageDimensions.naturalWidth),
      y: Math.round((percentCrop.y / 100) * imageDimensions.naturalHeight),
      width: Math.max(1, Math.round((percentCrop.width / 100) * imageDimensions.naturalWidth)),
      height: Math.max(1, Math.round((percentCrop.height / 100) * imageDimensions.naturalHeight)),
    };
  }

  async function handleCropAndRead(): Promise<void> {
    if (!sourceFile || isProcessing) {
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setOcrResponse(null);

    try {
      const roi = buildNaturalCropRect();
      const cropped = await cropStoneEdgeStrip(sourceFile, roi ? { roi } : undefined);
      setCroppedResult(cropped);
      setCropPreviewUrl(safeCreateObjectUrl(cropped.blob));

      const formData = new FormData();
      formData.append('image', cropped.blob, 'stone-edge-strip.jpg');
      if (expectedCode) {
        formData.append('expectedCode', normalizeCertificateDigits(expectedCode));
      }

      const response = await fetch(ocrEndpoint, {
        method: 'POST',
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as
        | OcrApiSuccessPayload
        | OcrApiErrorPayload
        | null;

      if (!response.ok || !payload || !('ok' in payload) || payload.ok !== true) {
        const message =
          (payload && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : null) ?? `Falha HTTP ${response.status} ao ler o carimbo automaticamente.`;
        setErrorMessage(message);
        return;
      }

      setOcrResponse(payload);
      const bestDigits = normalizeCertificateDigits(payload.result.normalizedDigits).slice(
        0,
        activeCodeLength,
      );
      if (bestDigits.length > 0) {
        setManualCodeInput(formatCertificateCode(bestDigits));
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao recortar ou ler o carimbo da borda da pedra.',
      );
    } finally {
      setIsProcessing(false);
    }
  }

  function handleSelectCandidate(digits: string): void {
    const clean = normalizeCertificateDigits(digits).slice(0, activeCodeLength);
    setManualCodeInput(clean ? formatCertificateCode(clean) : '');
  }

  function handleManualInputChange(event: ChangeEvent<HTMLInputElement>): void {
    const clean = normalizeCertificateDigits(event.target.value).slice(0, activeCodeLength);
    setManualCodeInput(clean ? formatCertificateCode(clean) : '');
  }

  async function handleConfirmClick(): Promise<void> {
    if (!canConfirm) {
      return;
    }

    setIsConfirming(true);
    try {
      await onConfirmCode(manualDigits, {
        providerUsed: ocrResponse?.providerUsed ?? null,
        attemptedProviders: ocrResponse?.attemptedProviders ?? [],
        payloadBytes: croppedResult?.bytes ?? ocrResponse?.payloadBytes ?? null,
        validDamm: isManualValidDamm,
        rawText: ocrResponse?.result.rawText ?? '',
      });
    } finally {
      setIsConfirming(false);
    }
  }

  const candidates = ocrResponse?.result.candidates ?? [];

  return (
    <div className="flex flex-col gap-4 rounded-2xl border-2 border-stone-300 bg-white p-4 text-stone-900 shadow-xs sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-stone-900">
            Leitura por Foto da Borda (1 cm)
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-stone-700">
            Afaste o celular ~15–20 cm para evitar desfoque macro, enquadre o carimbo na faixa 1:6
            e confirme os dígitos em 1 toque.
          </p>
        </div>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar câmera OCR"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={fileInputId}
          className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-stone-800"
        >
          <Camera className="h-4 w-4 text-amber-400" aria-hidden="true" />
          Fotografar borda (1 cm)
        </label>
        <input
          ref={fileInputRef}
          id={fileInputId}
          data-testid="ocr-stone-photo-input"
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="sr-only"
        />
        <span className="text-xs text-stone-600">
          {sourceFile
            ? `${sourceFile.name} (${(sourceFile.size / 1024).toFixed(1)} KB)`
            : 'Compatível com iOS Safari, Android Chrome e WhatsApp.'}
        </span>
      </div>

      {sourceUrl ? (
        <div className="flex flex-col gap-2 rounded-xl border border-stone-300 bg-stone-950 p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Ajuste a faixa 1:6 sobre os números
            </span>
            <span>~15–20 cm</span>
          </div>
          <div className="flex justify-center overflow-hidden rounded-lg bg-black">
            <ReactCrop
              crop={crop}
              aspect={ROI_ASPECT_RATIO}
              keepSelection
              onChange={(_, pct) => {
                setCrop(pct);
                setPercentCrop(pct);
              }}
              onComplete={(_, pct) => {
                setPercentCrop(pct);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Blob URL preview requires raw <img> for natural dimensions */}
              <img
                src={sourceUrl}
                alt="Foto da borda de 1 cm para recorte"
                onLoad={handleImageLoad}
                className="max-h-80 w-auto object-contain"
              />
            </ReactCrop>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleCropAndRead()}
          disabled={!sourceFile || isProcessing}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-stone-950 shadow-xs transition hover:bg-amber-400 cursor-pointer disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {isProcessing ? 'Lendo carimbo...' : 'Recortar e Ler Carimbo'}
        </button>

        {croppedResult ? (
          <span className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-950">
            {(croppedResult.bytes / 1024).toFixed(1)} KB / {maxKbLabel} KB •{' '}
            {croppedResult.width}×{croppedResult.height} px
          </span>
        ) : null}

        {ocrResponse?.providerUsed ? (
          <span className="rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1.5 text-xs font-semibold text-stone-800">
            Motor: {PROVIDER_DISPLAY_NAMES[ocrResponse.providerUsed] ?? ocrResponse.providerUsed}
          </span>
        ) : null}
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs font-semibold text-red-900"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage} Confira o recorte abaixo ou digite os dígitos manualmente.</span>
        </div>
      ) : null}

      {croppedResult ? (
        <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3">
          <p className="text-xs font-semibold text-stone-700">
            Prévia ampliada da faixa 1:6 recortada:
          </p>
          {cropPreviewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Object URL cropped strip preview
            <img
              data-testid="ocr-cropped-strip-preview"
              src={cropPreviewUrl}
              alt="Faixa ampliada do carimbo na borda da pedra"
              className="max-h-28 w-full rounded-lg border border-stone-300 bg-white object-contain"
            />
          ) : (
            <p
              data-testid="ocr-cropped-strip-preview"
              className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-700"
            >
              Recorte pronto ({croppedResult.bytes} bytes).
            </p>
          )}
        </div>
      ) : null}

      {candidates.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold text-stone-700">
            Leituras sugeridas (toque para preencher e conferir):
          </p>
          <div className="flex flex-wrap gap-2">
            {candidates.map((candidate) => (
              <div
                key={candidate.digits}
                className="flex items-center gap-2 rounded-xl border border-stone-300 bg-stone-50 px-3 py-1.5"
              >
                <span className="font-mono text-sm font-bold text-stone-900">
                  {candidate.formatted}
                </span>
                <span
                  className={`text-[11px] font-bold ${
                    candidate.validDamm ? 'text-emerald-800' : 'text-amber-800'
                  }`}
                >
                  {candidate.validDamm ? 'Damm Válido' : 'Damm Inválido'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectCandidate(candidate.digits)}
                  className="rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-bold text-white hover:bg-stone-700 cursor-pointer"
                >
                  Usar leitura
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-xl border-2 border-stone-900 bg-stone-50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={confirmInputId} className="text-xs font-bold text-stone-900">
            Conferência obrigatória dos dígitos ({activeCodeLength} dígitos):
          </label>
          <span
            data-testid="ocr-manual-damm-status"
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
              isManualValidDamm
                ? 'border-emerald-400 bg-emerald-100 text-emerald-950'
                : hasExactLength
                  ? 'border-red-400 bg-red-100 text-red-950'
                  : 'border-stone-300 bg-white text-stone-700'
            }`}
          >
            {isManualValidDamm
              ? 'Damm Válido'
              : hasExactLength
                ? 'Damm Inválido'
                : `${manualDigits.length}/${activeCodeLength} dígitos`}
          </span>
        </div>

        <input
          id={confirmInputId}
          data-testid="ocr-confirm-digits-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="000-000-0000"
          value={manualCodeInput}
          onChange={handleManualInputChange}
          className="min-h-12 w-full rounded-xl border-2 border-stone-300 bg-white px-3.5 font-mono text-lg font-bold tracking-wider text-stone-900 focus:border-emerald-700 focus:outline-hidden"
        />

        <button
          type="button"
          disabled={!canConfirm}
          onClick={() => void handleConfirmClick()}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-900 cursor-pointer disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
