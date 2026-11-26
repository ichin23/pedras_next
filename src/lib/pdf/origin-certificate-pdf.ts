import 'server-only';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatCertificateCode } from '@/lib/damm/damm';
import {
  CERTIFICATE_EVENT_LABELS,
  CERTIFICATE_STATUS_LABELS,
  CHAIN_STAGE_LABELS,
} from '@/lib/validation/mint';
import {
  formatSkippedStagesSummary,
  type PublicLookupFoundData,
} from '@/lib/validation/public-lookup';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 44;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;
const BOTTOM_MARGIN = 52;

const COLOR_STONE_DARK = rgb(0.11, 0.1, 0.09);
const COLOR_STONE_MUTED = rgb(0.36, 0.34, 0.32);
const COLOR_EMERALD = rgb(0.02, 0.38, 0.27);
const COLOR_EMERALD_BG = rgb(0.92, 0.98, 0.95);
const COLOR_RED = rgb(0.68, 0.09, 0.09);
const COLOR_RED_BG = rgb(0.99, 0.93, 0.93);
const COLOR_BORDER = rgb(0.84, 0.82, 0.79);
const COLOR_PANEL = rgb(0.97, 0.97, 0.96);

const BRT_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

function formatBrtDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return BRT_FORMATTER.format(date);
}

/**
 * Replaces characters outside StandardFonts WinAnsi encoding (arrows, typographic dashes,
 * comparison operators, emoji) with clean ASCII equivalents so pdf-lib never throws.
 */
export function sanitizeWinAnsi(raw: string): string {
  const replaced = raw
    .replaceAll('→', '->')
    .replaceAll('←', '<-')
    .replaceAll('≥', '>=')
    .replaceAll('≤', '<=')
    .replaceAll('≠', '!=')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('•', '*')
    .replaceAll('“', '"')
    .replaceAll('”', '"')
    .replaceAll('’', "'")
    .replaceAll('‘', "'")
    .replaceAll('\u00a0', ' ');

  let safe = '';
  for (const ch of replaced) {
    const code = ch.codePointAt(0) ?? 32;
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      safe += ch;
    } else if (code === 10 || code === 13 || code === 9) {
      safe += ' ';
    } else {
      safe += '?';
    }
  }
  return safe.trim();
}

function wrapWinAnsiText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const clean = sanitizeWinAnsi(text);
  if (!clean) {
    return ['-'];
  }

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
      }
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        let slice = '';
        for (const ch of word) {
          const next = slice + ch;
          if (font.widthOfTextAtSize(next, fontSize) > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice = next;
          }
        }
        current = slice;
      }
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : ['-'];
}

/**
 * Generates an official printable pt-BR Origin Certificate PDF using pure-JS pdf-lib
 * summarizing certificate ID, quarry origin, parent lineage, claim/warning notices, and
 * full custodial timeline.
 */
export async function generateOriginCertificatePdf(
  data: PublicLookupFoundData,
  options?: { verifyBaseUrl?: string },
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizeWinAnsi(
      `Certificado de Origem ${formatCertificateCode(data.certificate.certificate_code)}`,
    ),
  );
  pdfDoc.setSubject(
    sanitizeWinAnsi('Rastreabilidade de Origem - Pedras de São Thomé'),
  );

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

  let page: PDFPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let cursorY = A4_HEIGHT - 44;

  function ensureSpace(requiredHeight: number): void {
    if (cursorY - requiredHeight < BOTTOM_MARGIN) {
      page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      cursorY = A4_HEIGHT - 44;
    }
  }

  function drawWrapped(params: {
    text: string;
    x?: number;
    maxWidth?: number;
    font?: PDFFont;
    size?: number;
    lineHeight?: number;
    color?: ReturnType<typeof rgb>;
  }): void {
    const x = params.x ?? MARGIN_X;
    const maxWidth = params.maxWidth ?? CONTENT_WIDTH;
    const font = params.font ?? fontRegular;
    const size = params.size ?? 10;
    const lineHeight = params.lineHeight ?? size + 4;
    const color = params.color ?? COLOR_STONE_DARK;

    const lines = wrapWinAnsiText(params.text, font, size, maxWidth);
    ensureSpace(lines.length * lineHeight + 2);
    for (const line of lines) {
      page.drawText(line, { x, y: cursorY, size, font, color });
      cursorY -= lineHeight;
    }
  }

  function drawSectionHeading(title: string): void {
    ensureSpace(28);
    cursorY -= 8;
    page.drawText(sanitizeWinAnsi(title), {
      x: MARGIN_X,
      y: cursorY,
      size: 11.5,
      font: fontBold,
      color: COLOR_EMERALD,
    });
    cursorY -= 5;
    page.drawLine({
      start: { x: MARGIN_X, y: cursorY },
      end: { x: MARGIN_X + CONTENT_WIDTH, y: cursorY },
      thickness: 1,
      color: COLOR_BORDER,
    });
    cursorY -= 14;
  }

  // Header Banner
  const headerHeight = 82;
  page.drawRectangle({
    x: MARGIN_X,
    y: cursorY - headerHeight + 12,
    width: CONTENT_WIDTH,
    height: headerHeight,
    color: COLOR_EMERALD_BG,
    borderColor: COLOR_EMERALD,
    borderWidth: 1.5,
  });

  page.drawText(sanitizeWinAnsi('CERTIFICADO DE ORIGEM - PEDRAS DE SÃO THOMÉ'), {
    x: MARGIN_X + 14,
    y: cursorY - 12,
    size: 13.5,
    font: fontBold,
    color: COLOR_EMERALD,
  });

  page.drawText(
    sanitizeWinAnsi(
      `Codigo: ${formatCertificateCode(data.certificate.certificate_code)}`,
    ),
    {
      x: MARGIN_X + 14,
      y: cursorY - 34,
      size: 14,
      font: fontMono,
      color: COLOR_STONE_DARK,
    },
  );

  const statusLabel = CERTIFICATE_STATUS_LABELS[data.certificate.status] ?? data.certificate.status;
  page.drawText(
    sanitizeWinAnsi(
      `Status atual: ${statusLabel}   |   Etapa: ${CHAIN_STAGE_LABELS[data.certificate.current_stage]}`,
    ),
    {
      x: MARGIN_X + 14,
      y: cursorY - 52,
      size: 9.5,
      font: fontBold,
      color: COLOR_STONE_DARK,
    },
  );

  page.drawText(
    sanitizeWinAnsi(
      `Emitido em (America/Sao_Paulo): ${formatBrtDateTime(new Date().toISOString())}`,
    ),
    {
      x: MARGIN_X + 14,
      y: cursorY - 66,
      size: 8.5,
      font: fontRegular,
      color: COLOR_STONE_MUTED,
    },
  );

  cursorY -= headerHeight + 10;

  // Claim / Anti-Cloning Alert (CLAIM-03) or GOV-05 Warning Banner
  if (data.certificate.status === 'claimed' || data.claim_info.is_claimed) {
    const claimedDate = formatBrtDateTime(data.claim_info.claimed_at);
    const alertText = `ALERTA ANTI-CLONAGEM: Certificado ja reivindicado em ${claimedDate} - possivel clonagem em caso de nova oferta comercial com este numero.`;
    const alertLines = wrapWinAnsiText(alertText, fontBold, 9.5, CONTENT_WIDTH - 24);
    const boxHeight = alertLines.length * 13 + 16;
    ensureSpace(boxHeight + 8);
    page.drawRectangle({
      x: MARGIN_X,
      y: cursorY - boxHeight + 10,
      width: CONTENT_WIDTH,
      height: boxHeight,
      color: COLOR_RED_BG,
      borderColor: COLOR_RED,
      borderWidth: 1.5,
    });
    let ay = cursorY - 8;
    for (const line of alertLines) {
      page.drawText(line, { x: MARGIN_X + 12, y: ay, size: 9.5, font: fontBold, color: COLOR_RED });
      ay -= 13;
    }
    cursorY -= boxHeight + 6;
  }

  if (data.retroactive_warnings.length > 0) {
    for (const warning of data.retroactive_warnings) {
      const warnText = `ALERTA DE SUSPENSAO RETROATIVA: ${warning.trade_name} (${COMPANY_WARNING_ROLE(warning.role)}) - ${warning.warning_note ?? warning.suspension_reason ?? 'Empresa suspensa pela autoridade certificadora.'}`;
      const warnLines = wrapWinAnsiText(warnText, fontBold, 9.5, CONTENT_WIDTH - 24);
      const boxHeight = warnLines.length * 13 + 16;
      ensureSpace(boxHeight + 8);
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - boxHeight + 10,
        width: CONTENT_WIDTH,
        height: boxHeight,
        color: COLOR_RED_BG,
        borderColor: COLOR_RED,
        borderWidth: 1.2,
      });
      let wy = cursorY - 8;
      for (const line of warnLines) {
        page.drawText(line, { x: MARGIN_X + 12, y: wy, size: 9.5, font: fontBold, color: COLOR_RED });
        wy -= 13;
      }
      cursorY -= boxHeight + 6;
    }
  }

  // Section 1: Origin Quarry & Lineage Summary
  drawSectionHeading('1. ORIGEM NA JAZIDA E DADOS DO LOTE');

  const specLines = [
    `Mineradora de Origem: ${data.origin_company.trade_name} (${data.origin_company.municipality}/${data.origin_company.state_uf})`,
    `Custodiante Atual: ${data.current_custodian.trade_name} (${CHAIN_STAGE_LABELS[data.certificate.current_stage]} - ${data.current_custodian.municipality}/${data.current_custodian.state_uf})`,
    `Variedade: ${data.certificate.stone_variety}   |   Peso do Lote: ${data.certificate.initial_weight_kg.toLocaleString('pt-BR')} kg`,
    `Area / Espessura: ${
      data.certificate.area_m2 !== null
        ? `${data.certificate.area_m2.toLocaleString('pt-BR')} m2`
        : 'Irregular / Caco'
    }${data.certificate.thickness_mm !== null ? ` | ${data.certificate.thickness_mm} mm` : ''}${
      data.certificate.piece_count !== null ? ` | ${data.certificate.piece_count} pecas` : ''
    }`,
    `Referencia na Jazida: ${data.certificate.quarry_lot_ref ?? '-'}   |   Profundidade: Nivel ${data.certificate.depth}`,
  ];

  if (data.root_certificate.certificate_code !== data.certificate.certificate_code) {
    specLines.push(
      `Bloco Bruto de Origem (Raiz): ${formatCertificateCode(data.root_certificate.certificate_code)}`,
    );
  }
  if (data.parent_certificate) {
    specLines.push(
      `Certificado Pai Direto: ${formatCertificateCode(data.parent_certificate.certificate_code)}`,
    );
  }

  for (const spec of specLines) {
    drawWrapped({ text: spec, size: 9.5, lineHeight: 14 });
  }

  // Direct Domestic Sale Note
  const skippedSummary = formatSkippedStagesSummary(
    data.skipped_stages,
    data.is_direct_domestic_sale,
  );
  if (skippedSummary) {
    cursorY -= 4;
    drawWrapped({
      text: `Rota Comercial: ${skippedSummary.badge} (${skippedSummary.detail})`,
      size: 9.5,
      font: fontBold,
      color: COLOR_EMERALD,
      lineHeight: 14,
    });
  }

  // Section 2: Delivery & Claim Status
  drawSectionHeading('2. SITUACAO DA ENTREGA FINAL AO CONSUMIDOR');
  if (data.claim_info.is_claimed) {
    drawWrapped({
      text: `Status de Entrega: REIVINDICADO / TRAVADO em ${formatBrtDateTime(data.claim_info.claimed_at)}${
        data.claim_info.seller_company
          ? ` (Vendedor final: ${data.claim_info.seller_company.trade_name} - ${data.claim_info.seller_company.municipality}/${data.claim_info.seller_company.state_uf})`
          : ''
      }`,
      size: 9.5,
      font: fontBold,
      lineHeight: 14,
    });
  } else if (data.claim_info.is_ready_for_claim) {
    drawWrapped({
      text: `Status de Entrega: PRONTO PARA REIVINDICACAO (liberado em ${formatBrtDateTime(data.claim_info.claim_ready_at)}). Use o PIN de 6 digitos na consulta publica para travar o certificado.`,
      size: 9.5,
      font: fontBold,
      lineHeight: 14,
    });
  } else {
    drawWrapped({
      text: 'Status de Entrega: Em circulacao na cadeia B2B (ainda nao liberado para entrega ao consumidor final).',
      size: 9.5,
      color: COLOR_STONE_MUTED,
      lineHeight: 14,
    });
  }

  // Section 3: Audited Custodial Timeline
  drawSectionHeading('3. LINHA DO TEMPO CUSTODIAL VERIFICADA (chain_events)');

  if (data.timeline.length === 0) {
    drawWrapped({
      text: 'Nenhum evento custodial adicional registrado para este lote.',
      size: 9.5,
      color: COLOR_STONE_MUTED,
    });
  } else {
    for (const event of data.timeline) {
      const label = CERTIFICATE_EVENT_LABELS[event.event_type] ?? event.event_type;
      const timestamp = formatBrtDateTime(event.created_at);
      const actor = event.actor_company
        ? ` | Empresa: ${event.actor_company.trade_name}`
        : '';
      const transfer =
        event.from_company && event.to_company
          ? ` | ${event.from_company.trade_name} (${CHAIN_STAGE_LABELS[event.from_stage ?? 'beneficiamento']}) -> ${event.to_company.trade_name} (${CHAIN_STAGE_LABELS[event.to_stage ?? 'loja']})`
          : '';

      ensureSpace(32);
      const cardY = cursorY;
      const lineText = `${timestamp} - ${label} [${formatCertificateCode(event.certificate_code)}]${actor}${transfer}`;
      const wrapped = wrapWinAnsiText(lineText, fontRegular, 9, CONTENT_WIDTH - 14);
      const itemHeight = wrapped.length * 12.5 + 8;
      ensureSpace(itemHeight + 4);

      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - itemHeight + 8,
        width: CONTENT_WIDTH,
        height: itemHeight,
        color: COLOR_PANEL,
        borderColor: COLOR_BORDER,
        borderWidth: 0.75,
      });

      let ty = cardY - 4;
      for (const l of wrapped) {
        page.drawText(l, {
          x: MARGIN_X + 7,
          y: ty,
          size: 9,
          font: fontRegular,
          color: COLOR_STONE_DARK,
        });
        ty -= 12.5;
      }
      cursorY -= itemHeight + 5;
    }
  }

  // Footer verification link
  const baseUrl = (options?.verifyBaseUrl ?? '').replace(/\/+$/, '');
  const verifyPath = `/verificar/${data.certificate.certificate_code}`;
  const verifyUrl = baseUrl ? `${baseUrl}${verifyPath}` : verifyPath;
  ensureSpace(26);
  cursorY -= 8;
  drawWrapped({
    text: `Verificacao online oficial e gratuita: ${verifyUrl}`,
    size: 8.5,
    font: fontBold,
    color: COLOR_STONE_MUTED,
  });

  return pdfDoc.save();
}

function COMPANY_WARNING_ROLE(role: string): string {
  switch (role) {
    case 'mineradora':
      return 'Mineradora';
    case 'beneficiamento':
      return 'Beneficiamento';
    case 'importadora':
      return 'Importadora';
    case 'distribuidora':
      return 'Distribuidora';
    case 'loja':
      return 'Loja';
    default:
      return role;
  }
}
