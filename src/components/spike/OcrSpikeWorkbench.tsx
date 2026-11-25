'use client';

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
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
  Clock,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  formatCertificateCode,
  getCertCodeLength,
  isValidDamm,
  levenshteinDistance,
  normalizeCertificateDigits,
} from '@/lib/damm/damm';
import {
  cropStoneEdgeStrip,
  MAX_OCR_PAYLOAD_BYTES,
  ROI_ASPECT_RATIO,
  type CropRect,
  type CroppedStripResult,
} from '@/lib/ocr/crop';
import { preprocessBlobForTesseract } from '@/lib/ocr/preprocess';
import { recognizeWithTesseractBrowser } from '@/lib/ocr/providers/tesseract-browser';
import type { OcrProviderId, OcrProviderResult } from '@/lib/ocr/types';

type StoneSurface = 'rough' | 'sawn';
type StoneCondition = 'dry' | 'wet' | 'dusty';
type LightingMode = 'shade' | 'glare';
type DeviceClass = 'ios' | 'android' | 'whatsapp';

interface ImageDimensions {
  naturalWidth: number;
  naturalHeight: number;
}

interface ConfirmedReadEntry {
  id: string;
  confirmedCode: string;
  formattedCode: string;
  sourceProvider: string;
  surface: StoneSurface;
  condition: StoneCondition;
  lighting: LightingMode;
  device: DeviceClass;
  expectedCode: string;
  exactMatch: boolean | null;
  payloadBytes: number | null;
  confirmedAt: string;
}

interface SpikeApiResponse {
  payloadBytes: number;
  certCodeLength: number;
  providers: OcrProviderResult[];
  error?: string;
}

export interface OcrSpikeWorkbenchProps {
  certCodeLength?: number;
}

const PROVIDER_ORDER: OcrProviderId[] = ['google-vision', 'gemini', 'tesseract'];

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

function formatBrlPer1k(value: number): string {
  return `R$ ${value.toFixed(2).replace('.', ',')}/1k`;
}

function getProviderStatus(result: OcrProviderResult): {
  label: string;
  badgeClass: string;
} {
  if (!result.enabled) {
    return {
      label: 'Chave ausente',
      badgeClass: 'border-slate-300 bg-slate-100 text-slate-800',
    };
  }
  if (result.error) {
    return {
      label: 'Erro',
      badgeClass: 'border-rose-300 bg-rose-100 text-rose-900',
    };
  }
  return {
    label: 'Ativo',
    badgeClass: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  };
}

function sortProviders(results: OcrProviderResult[]): OcrProviderResult[] {
  const rank = new Map<OcrProviderId, number>(
    PROVIDER_ORDER.map((id, index) => [id, index]),
  );
  return [...results].sort(
    (a, b) => (rank.get(a.providerId) ?? 99) - (rank.get(b.providerId) ?? 99),
  );
}

export function OcrSpikeWorkbench({ certCodeLength }: OcrSpikeWorkbenchProps) {
  const activeCodeLength = certCodeLength ?? getCertCodeLength();
  const maxKbLabel = Math.round(MAX_OCR_PAYLOAD_BYTES / 1024);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState<ImageDimensions | null>(null);
  const [crop, setCrop] = useState<Crop | undefined>(undefined);
  const [percentCrop, setPercentCrop] = useState<PercentCrop | undefined>(undefined);

  const [expectedCode, setExpectedCode] = useState('');
  const [surface, setSurface] = useState<StoneSurface>('rough');
  const [condition, setCondition] = useState<StoneCondition>('dry');
  const [lighting, setLighting] = useState<LightingMode>('shade');
  const [device, setDevice] = useState<DeviceClass>('android');

  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [croppedResult, setCroppedResult] = useState<CroppedStripResult | null>(null);
  const [cropPreviewUrl, setCropPreviewUrl] = useState<string | null>(null);
  const [preprocessedPreviewUrl, setPreprocessedPreviewUrl] = useState<string | null>(null);
  const [providerResults, setProviderResults] = useState<OcrProviderResult[]>([]);

  const [manualCodeInput, setManualCodeInput] = useState('');
  const [selectedSourceProvider, setSelectedSourceProvider] = useState<string>('Entrada manual');
  const [confirmedLog, setConfirmedLog] = useState<ConfirmedReadEntry[]>([]);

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

  useEffect(() => {
    return () => {
      safeRevokeObjectUrl(preprocessedPreviewUrl);
    };
  }, [preprocessedPreviewUrl]);

  const normalizedExpected = normalizeCertificateDigits(expectedCode);
  const manualDigits = normalizeCertificateDigits(manualCodeInput);
  const manualFormatted = formatCertificateCode(manualDigits);
  const isManualValidDamm = isValidDamm(manualDigits, activeCodeLength);
  const manualEditDistance =
    normalizedExpected.length > 0 && manualDigits.length > 0
      ? levenshteinDistance(manualDigits, normalizedExpected)
      : null;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0] ?? null;
    setErrorMessage(null);
    setProviderResults([]);
    setCroppedResult(null);
    setCropPreviewUrl(null);
    setPreprocessedPreviewUrl(null);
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

  async function runServerOcr(
    croppedBlob: Blob,
    expectedDigits: string,
  ): Promise<OcrProviderResult[]> {
    const formData = new FormData();
    formData.append('image', croppedBlob, 'stone-edge-strip.jpg');
    if (expectedDigits) {
      formData.append('expectedCode', expectedDigits);
    }

    const response = await fetch('/api/spike/ocr', {
      method: 'POST',
      body: formData,
    });

    const payload = (await response.json().catch(() => null)) as SpikeApiResponse | null;
    if (!response.ok || !payload || !Array.isArray(payload.providers)) {
      const errMsg = payload?.error ?? `Falha HTTP ${response.status} ao consultar /api/spike/ocr.`;
      throw new Error(errMsg);
    }

    return payload.providers;
  }

  async function handleCropAndCompare(): Promise<void> {
    if (!sourceFile || isRunning) {
      return;
    }

    setIsRunning(true);
    setErrorMessage(null);

    try {
      const roi = buildNaturalCropRect();
      const cropped = await cropStoneEdgeStrip(sourceFile, roi ? { roi } : undefined);
      setCroppedResult(cropped);
      setCropPreviewUrl(safeCreateObjectUrl(cropped.blob));

      const [preprocessSettled, serverSettled, browserSettled] = await Promise.allSettled([
        preprocessBlobForTesseract(cropped.blob),
        runServerOcr(cropped.blob, normalizedExpected),
        recognizeWithTesseractBrowser(cropped.blob, {
          codeLength: activeCodeLength,
          ...(normalizedExpected ? { expectedCode: normalizedExpected } : {}),
        }),
      ]);

      if (preprocessSettled.status === 'fulfilled') {
        setPreprocessedPreviewUrl(safeCreateObjectUrl(preprocessSettled.value.blob));
      } else {
        setPreprocessedPreviewUrl(null);
      }

      const nextResults: OcrProviderResult[] = [];

      if (serverSettled.status === 'fulfilled') {
        nextResults.push(...serverSettled.value);
      } else {
        const message =
          serverSettled.reason instanceof Error
            ? serverSettled.reason.message
            : 'Erro ao consultar provedores OCR do servidor.';
        nextResults.push(
          {
            providerId: 'google-vision',
            label: 'Google Cloud Vision (TEXT_DETECTION)',
            enabled: true,
            error: message,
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
            label: 'Gemini Flash-Lite',
            enabled: true,
            error: message,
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
        );
      }

      if (browserSettled.status === 'fulfilled') {
        nextResults.push(browserSettled.value);
      } else {
        nextResults.push({
          providerId: 'tesseract',
          label: 'Tesseract.js (Navegador)',
          enabled: true,
          error:
            browserSettled.reason instanceof Error
              ? browserSettled.reason.message
              : 'Falha ao executar Tesseract.js no navegador.',
          rawText: '',
          normalizedDigits: '',
          formattedCode: '',
          validDamm: false,
          candidates: [],
          latencyMs: 0,
          estimatedCostBrlPer1k: 0,
          editDistance: null,
          exactMatch: false,
          preprocessed: true,
        });
      }

      setProviderResults(sortProviders(nextResults));
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Erro ao recortar a faixa da pedra para OCR.',
      );
    } finally {
      setIsRunning(false);
    }
  }

  /**
   * Populates the editable numeric confirmation box ONLY — never auto-submits or locks.
   */
  function handleUseReading(digits: string, sourceLabel: string): void {
    const clean = normalizeCertificateDigits(digits);
    setManualCodeInput(clean ? formatCertificateCode(clean) : '');
    setSelectedSourceProvider(sourceLabel);
  }

  function handleConfirmManualSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!isManualValidDamm) {
      return;
    }

    const entry: ConfirmedReadEntry = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      confirmedCode: manualDigits,
      formattedCode: manualFormatted,
      sourceProvider: selectedSourceProvider,
      surface,
      condition,
      lighting,
      device,
      expectedCode: normalizedExpected,
      exactMatch: normalizedExpected ? manualDigits === normalizedExpected : null,
      payloadBytes: croppedResult?.bytes ?? null,
      confirmedAt: new Date().toLocaleTimeString('pt-BR'),
    };

    setConfirmedLog((prev) => [entry, ...prev]);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Captura e enquadramento 1:6 */}
      <section
        aria-label="Captura de foto da borda da pedra"
        className="rounded-2xl border-2 border-slate-300 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              1. Foto da Borda de 1 cm e Recorte 1:6
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-700">
              Afaste o celular ~15–20 cm da borda de 1 cm e alinhe o carimbo na faixa horizontal
              1:6 para evitar desfoque macro.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="stone-photo-input"
              className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-base font-bold text-white shadow-xs transition hover:bg-slate-800 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-amber-500"
            >
              <Camera className="h-5 w-5 text-amber-400" aria-hidden="true" />
              Fotografar ou escolher imagem
            </label>
            <input
              ref={fileInputRef}
              id="stone-photo-input"
              data-testid="stone-photo-input"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="sr-only"
            />
            {sourceFile ? (
              <span className="text-sm font-medium text-slate-700">
                Arquivo: <strong>{sourceFile.name}</strong> (
                {(sourceFile.size / 1024).toFixed(1)} KB original)
              </span>
            ) : (
              <span className="text-sm text-slate-600">
                Compatível com iOS Safari, Android Chrome e WhatsApp WebView.
              </span>
            )}
          </div>

          {/* Metadados opcionais do teste de campo */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-800 lg:col-span-1">
              Gabarito esperado (opcional)
              <input
                type="text"
                inputMode="numeric"
                value={expectedCode}
                onChange={(e) => setExpectedCode(e.target.value)}
                placeholder="Ex: 123-456-7894"
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-mono text-slate-950"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-800">
              Superfície
              <select
                value={surface}
                onChange={(e) => setSurface(e.target.value as StoneSurface)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-950"
              >
                <option value="rough">Bruta (rough)</option>
                <option value="sawn">Serrada (sawn)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-800">
              Condição
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as StoneCondition)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-950"
              >
                <option value="dry">Seca (dry)</option>
                <option value="wet">Molhada (wet)</option>
                <option value="dusty">Empoeirada (dusty)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-800">
              Iluminação
              <select
                value={lighting}
                onChange={(e) => setLighting(e.target.value as LightingMode)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-950"
              >
                <option value="shade">Sombra (shade)</option>
                <option value="glare">Sol forte / reflexo (glare)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-800">
              Dispositivo / Navegador
              <select
                value={device}
                onChange={(e) => setDevice(e.target.value as DeviceClass)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-950"
              >
                <option value="android">Android Chrome</option>
                <option value="ios">iOS Safari</option>
                <option value="whatsapp">WhatsApp WebView</option>
              </select>
            </label>
          </div>

          {sourceUrl ? (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-300 bg-slate-950 p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  Guia de enquadramento 1:6 — arraste apenas sobre o carimbo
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
                  {/* eslint-disable-next-line @next/next/no-img-element -- Blob URL preview requires raw <img> for ReactCrop natural dimensions */}
                  <img
                    src={sourceUrl}
                    alt="Prévia da foto da borda de pedra para recorte 1:6"
                    onLoad={handleImageLoad}
                    className="max-h-96 w-auto object-contain"
                  />
                </ReactCrop>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleCropAndCompare()}
              disabled={!sourceFile || isRunning}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-base font-bold text-slate-950 shadow-xs transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              <Sparkles className="h-5 w-5" aria-hidden="true" />
              {isRunning ? 'Processando recorte e OCR...' : 'Recortar e Comparar OCR'}
            </button>

            {croppedResult ? (
              <span
                data-testid="payload-budget"
                className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-950"
              >
                {(croppedResult.bytes / 1024).toFixed(1)} KB / {maxKbLabel} KB •{' '}
                {croppedResult.width}×{croppedResult.height} px (JPEG q=
                {croppedResult.quality})
              </span>
            ) : null}
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm font-medium text-rose-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}
        </div>
      </section>

      {/* 2. Prévia dos recortes RGB vs Pré-processado */}
      {croppedResult ? (
        <section
          aria-label="Prévia do recorte enviado aos provedores"
          className="grid gap-4 rounded-2xl border-2 border-slate-300 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6"
        >
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Recorte RGB (Vision &amp; Gemini)
            </h3>
            {cropPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- Object URL strip preview
              <img
                src={cropPreviewUrl}
                alt="Faixa RGB recortada da borda da pedra"
                className="w-full rounded-lg border border-slate-300 bg-slate-100 object-contain"
              />
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Recorte RGB pronto ({croppedResult.bytes} bytes).
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              Limiarização Adaptativa (Somente Tesseract)
            </h3>
            {preprocessedPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- Object URL thresholded strip preview
              <img
                src={preprocessedPreviewUrl}
                alt="Faixa binarizada com limiarização adaptativa para Tesseract"
                className="w-full rounded-lg border border-slate-300 bg-slate-100 object-contain"
              />
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Pré-processamento adaptativo executado dentro do Worker Tesseract.
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* 3. Comparação lado a lado dos 3 motores */}
      {providerResults.length > 0 ? (
        <section
          aria-label="Comparação lado a lado dos motores OCR"
          className="flex flex-col gap-3"
        >
          <h2 className="text-lg font-bold text-slate-950">
            2. Comparação Lado a Lado ({providerResults.length} motores)
          </h2>

          <div className="grid gap-4 md:grid-cols-3">
            {providerResults.map((result) => {
              const status = getProviderStatus(result);
              const primaryDigits = result.normalizedDigits;
              const primaryLabel = result.formattedCode || primaryDigits;

              return (
                <article
                  key={result.providerId}
                  data-testid={`provider-card-${result.providerId}`}
                  className="flex flex-col justify-between gap-4 rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-950">{result.label}</h3>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${status.badgeClass}`}
                      >
                        {status.label}
                      </span>
                    </div>

                    {!result.enabled && result.skippedReason ? (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
                        {result.skippedReason}
                      </p>
                    ) : null}

                    {result.error ? (
                      <p className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
                        {result.error}
                      </p>
                    ) : null}

                    <dl className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                      <div>
                        <dt className="text-slate-500">Latência</dt>
                        <dd className="font-bold text-slate-900">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            {result.latencyMs} ms
                          </span>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Custo est.</dt>
                        <dd className="font-bold text-slate-900">
                          {formatBrlPer1k(result.estimatedCostBrlPer1k)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Dist. edição</dt>
                        <dd className="font-bold text-slate-900">
                          {result.editDistance !== null ? result.editDistance : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Damm</dt>
                        <dd className="font-bold text-slate-900">
                          {result.validDamm ? 'Damm Válido' : 'Damm Inválido'}
                        </dd>
                      </div>
                    </dl>

                    <div className="text-xs">
                      <p className="font-semibold text-slate-700">Texto bruto:</p>
                      <p className="mt-1 break-all rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-slate-900">
                        {result.rawText || '—'}
                      </p>
                    </div>

                    {result.candidates.length > 0 ? (
                      <div className="flex flex-col gap-2">
                        <p className="text-xs font-semibold text-slate-700">Candidatos:</p>
                        <ul className="flex flex-col gap-2">
                          {result.candidates.map((candidate) => (
                            <li
                              key={`${result.providerId}-${candidate.digits}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2"
                            >
                              <div className="flex flex-col">
                                <span className="font-mono text-sm font-bold text-slate-950">
                                  {candidate.formatted}
                                </span>
                                <span
                                  className={`text-[11px] font-bold ${
                                    candidate.validDamm ? 'text-emerald-800' : 'text-amber-800'
                                  }`}
                                >
                                  {candidate.validDamm ? 'Damm Válido' : 'Damm Inválido'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUseReading(candidate.digits, result.label)
                                }
                                className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-700"
                              >
                                Usar leitura
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : primaryDigits ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {primaryLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleUseReading(primaryDigits, result.label)}
                          className="inline-flex min-h-10 items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-700"
                        >
                          Usar leitura
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 4. Confirmação humana explícita (NUNCA auto-envia) */}
      <section
        aria-label="Confirmação manual obrigatória"
        className="rounded-2xl border-2 border-slate-900 bg-white p-5 shadow-sm sm:p-6"
      >
        <form onSubmit={handleConfirmManualSubmit} className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              3. Conferência Visual e Confirmação em 1 Toque
            </h2>
            <p className="mt-1 text-sm text-slate-700">
              Compare os dígitos com o recorte da pedra acima, corrija se necessário e toque no
              botão abaixo. O aplicativo nunca envia ou valida o código automaticamente.
            </p>
          </div>

          {cropPreviewUrl ? (
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
              <p className="mb-1.5 text-xs font-semibold text-slate-700">
                Recorte de referência na pedra:
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element -- Object URL visual reference alongside confirmation input */}
              <img
                src={cropPreviewUrl}
                alt="Referência do recorte carimbado ao lado do campo de confirmação"
                className="max-h-24 w-auto rounded border border-slate-300 object-contain"
              />
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <label
              htmlFor="manual-certificate-code"
              className="text-sm font-bold text-slate-900"
            >
              Código do certificado ({activeCodeLength} dígitos) • Origem: {selectedSourceProvider}
            </label>
            <input
              id="manual-certificate-code"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={manualCodeInput}
              onChange={(e) => setManualCodeInput(e.target.value)}
              placeholder="Digite ou selecione uma leitura (ex: 123-456-7894)"
              className="min-h-14 rounded-xl border-2 border-slate-400 bg-white px-4 font-mono text-xl font-bold tracking-wider text-slate-950 focus:border-amber-600 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium text-slate-700">
                {manualDigits.length}/{activeCodeLength} dígitos
                {manualFormatted ? ` (${manualFormatted})` : ''}
              </span>

              {manualDigits.length > 0 ? (
                <span
                  data-testid="manual-damm-status"
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-0.5 text-xs font-bold ${
                    isManualValidDamm
                      ? 'border-emerald-400 bg-emerald-100 text-emerald-950'
                      : 'border-rose-400 bg-rose-100 text-rose-950'
                  }`}
                >
                  {isManualValidDamm ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Damm Válido
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Damm Inválido
                    </>
                  )}
                </span>
              ) : null}

              {manualEditDistance !== null ? (
                <span className="text-xs font-semibold text-slate-700">
                  Distância ao gabarito: {manualEditDistance}
                </span>
              ) : null}
            </div>
          </div>

          <button
            type="submit"
            disabled={!isManualValidDamm}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-base font-bold text-white shadow-xs transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
          >
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            Confirmar código manualmente
          </button>
        </form>

        {confirmedLog.length > 0 ? (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <h3 className="text-sm font-bold text-slate-900">
              Leituras confirmadas manualmente nesta sessão ({confirmedLog.length})
            </h3>
            <ul data-testid="confirmed-log" className="mt-2 flex flex-col gap-2">
              {confirmedLog.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-950"
                >
                  <span className="font-mono font-bold">{entry.formattedCode}</span>
                  <span className="text-xs text-emerald-900">
                    {entry.sourceProvider} • {entry.surface}/{entry.condition}/{entry.lighting}/
                    {entry.device} • {entry.confirmedAt}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
