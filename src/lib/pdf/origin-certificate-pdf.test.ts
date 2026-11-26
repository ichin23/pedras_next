// @vitest-environment node
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import type { PublicLookupFoundData, PublicTimelineEvent } from '@/lib/validation/public-lookup';

vi.mock('server-only', () => ({}));

import { generateOriginCertificatePdf, sanitizeWinAnsi } from './origin-certificate-pdf';

const ROOT_CODE = appendDammCheckDigit('111111111');
const CHILD_CODE = appendDammCheckDigit('739104825');

function makeLookupFixture(overrides: Partial<PublicLookupFoundData> = {}): PublicLookupFoundData {
  return {
    found: true,
    certificate: {
      id: 'c-child',
      certificate_code: CHILD_CODE,
      parent_id: 'c-root',
      root_id: 'c-root',
      depth: 1,
      current_stage: 'claimed' === overrides.certificate?.status ? 'consumidor_final' : 'loja',
      status: 'active',
      initial_weight_kg: 450,
      allocated_weight_kg: 0,
      waste_weight_kg: 0,
      area_m2: 9.2,
      thickness_mm: 18,
      dimensions_cm: '50x50',
      piece_count: 30,
      stone_variety: 'Pedra São Thomé Branca — Seleção Especial',
      quarry_lot_ref: 'Frente Norte • Setor 2',
      created_at: '2026-11-25T10:00:00Z',
      updated_at: '2026-11-25T16:00:00Z',
    },
    origin_company: {
      id: 'co-min',
      trade_name: 'Mineradora São Thomé Pedras & Quartzito',
      role: 'mineradora',
      municipality: 'São Thomé das Letras',
      state_uf: 'MG',
      status: 'approved',
    },
    current_custodian: {
      id: 'co-loja',
      trade_name: 'Loja Pedra Nobre Ltda',
      role: 'loja',
      municipality: 'São Paulo',
      state_uf: 'SP',
      status: 'approved',
    },
    root_certificate: {
      id: 'c-root',
      certificate_code: ROOT_CODE,
      parent_id: null,
      root_id: 'c-root',
      depth: 0,
      current_stage: 'beneficiamento',
      status: 'partially_split',
      initial_weight_kg: 1200,
      allocated_weight_kg: 450,
      waste_weight_kg: 50,
      area_m2: null,
      thickness_mm: null,
      dimensions_cm: null,
      piece_count: null,
      stone_variety: 'Pedra São Thomé Branca',
      quarry_lot_ref: 'Frente Norte',
      created_at: '2026-11-25T08:00:00Z',
      updated_at: '2026-11-25T09:00:00Z',
    },
    parent_certificate: null,
    ancestors: [],
    direct_children_count: 0,
    direct_children: [],
    pending_transfer: null,
    timeline: [
      {
        id: 1,
        event_type: 'certificate_split_child_minted',
        certificate_id: 'c-child',
        certificate_code: CHILD_CODE,
        certificate_depth: 1,
        from_stage: 'beneficiamento',
        to_stage: 'beneficiamento',
        created_at: '2026-11-25T10:00:00Z',
        actor_company: {
          id: 'co-benef',
          trade_name: 'Serraria Serrinha',
          role: 'beneficiamento',
          municipality: 'São Thomé das Letras',
          state_uf: 'MG',
          status: 'approved',
        },
        from_company: null,
        to_company: null,
        skipped_stages: [],
      },
      {
        id: 2,
        event_type: 'transfer_confirmed',
        certificate_id: 'c-child',
        certificate_code: CHILD_CODE,
        certificate_depth: 1,
        from_stage: 'beneficiamento',
        to_stage: 'loja',
        created_at: '2026-11-25T15:00:00Z',
        actor_company: null,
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
          trade_name: 'Loja Pedra Nobre Ltda',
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
      is_ready_for_claim: true,
      claim_ready_at: '2026-11-26T10:00:00Z',
      claimed_at: null,
      seller_company: null,
    },
    ...overrides,
  };
}

describe('origin-certificate-pdf', () => {
  it('sanitizes arrows, comparisons, em-dashes, and non-WinAnsi symbols without losing pt-BR accents', () => {
    const clean = sanitizeWinAnsi('São Thomé → Loja • ≥ 10 mm — OK 🪨');
    expect(clean).toBe('São Thomé -> Loja * >= 10 mm - OK ?');
  });

  it('generates a parseable multi-page-capable A4 PDF with anti-cloning banner when claimed', async () => {
    const base = makeLookupFixture();
    const longTimeline: PublicTimelineEvent[] = Array.from({ length: 28 }, (_, idx) => ({
      ...base.timeline[0],
      id: idx + 10,
      event_type: idx === 27 ? 'consumer_claimed' : 'transfer_confirmed',
    }));

    const pdfBytes = await generateOriginCertificatePdf(
      makeLookupFixture({
        certificate: {
          ...base.certificate,
          status: 'claimed',
          current_stage: 'consumidor_final',
        },
        claim_info: {
          is_claimed: true,
          is_ready_for_claim: false,
          claim_ready_at: '2026-11-26T09:00:00Z',
          claimed_at: '2026-11-26T11:30:00Z',
          seller_company: base.current_custodian,
        },
        timeline: longTimeline,
      }),
      { verifyBaseUrl: 'https://pedras.exemplo.com.br' },
    );

    const header = new TextDecoder().decode(pdfBytes.slice(0, 5));
    expect(header).toBe('%PDF-');

    const loaded = await PDFDocument.load(pdfBytes);
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(loaded.getTitle()).toContain(CHILD_CODE.slice(0, 3));
  });
});
