// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { appendDammCheckDigit } from '@/lib/damm/damm';
import {
  buildWhatsappDeliveryMessage,
  buildWhatsappShareUrl,
  canRoleMarkReadyForClaim,
  isCertificateEligibleForConsumerDelivery,
  normalizeDeliveryPin,
  publicClaimRequestSchema,
} from './claim';

const VALID_CODE = appendDammCheckDigit('123456789');

describe('claim validation and seller helpers', () => {
  it('enforces eligible seller roles and processed child lot checks', () => {
    expect(canRoleMarkReadyForClaim('mineradora')).toBe(false);
    expect(canRoleMarkReadyForClaim('importadora')).toBe(false);
    expect(canRoleMarkReadyForClaim('beneficiamento')).toBe(true);
    expect(canRoleMarkReadyForClaim('distribuidora')).toBe(true);
    expect(canRoleMarkReadyForClaim('loja')).toBe(true);

    const childLot = {
      depth: 1,
      parent_id: 'parent-1',
      current_custodian_company_id: 'co-loja',
      status: 'active' as const,
    };
    expect(isCertificateEligibleForConsumerDelivery(childLot, 'co-loja', 'loja')).toBe(true);
    expect(
      isCertificateEligibleForConsumerDelivery(
        { ...childLot, depth: 0, parent_id: null },
        'co-loja',
        'loja',
      ),
    ).toBe(false);
    expect(
      isCertificateEligibleForConsumerDelivery(
        { ...childLot, status: 'claimed' },
        'co-loja',
        'loja',
      ),
    ).toBe(false);
    expect(
      isCertificateEligibleForConsumerDelivery(
        { ...childLot, status: 'ready_for_claim' },
        'co-loja',
        'distribuidora',
      ),
    ).toBe(true);
  });

  it('normalizes 6-digit PINs and validates public claim payloads', () => {
    expect(normalizeDeliveryPin('12a34-5678')).toBe('123456');

    const ok = publicClaimRequestSchema.safeParse({
      code: VALID_CODE,
      pin: '042-819',
      turnstileToken: 'dev-turnstile-ok',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.pin).toBe('042819');
    }

    const shortPin = publicClaimRequestSchema.safeParse({
      code: VALID_CODE,
      pin: '12345',
      turnstileToken: 'dev-turnstile-ok',
    });
    expect(shortPin.success).toBe(false);
  });

  it('builds pt-BR WhatsApp share messages and wa.me URLs cleanly', () => {
    const msg = buildWhatsappDeliveryMessage({
      certificateCode: VALID_CODE,
      stoneVariety: 'Pedra São Thomé Branca',
      sellerTradeName: 'Loja Pedra Nobre',
      deliveryPin: '654321',
      verifyBaseUrl: 'https://pedras.exemplo.com.br/',
    });

    expect(msg).toContain('654321');
    expect(msg).toContain(`https://pedras.exemplo.com.br/verificar/${VALID_CODE}`);
    expect(buildWhatsappShareUrl(msg)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});
