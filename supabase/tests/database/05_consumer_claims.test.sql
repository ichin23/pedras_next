-- pgTAP Consumer Delivery PIN, Single-Use Claim Lock & Anti-Cloning Warnings Suite
-- Execute locally via: npx supabase start && npx supabase test db

BEGIN;

SELECT plan(30);

-- ============================================================================
-- 1. anon role isolation
-- ============================================================================

SET LOCAL ROLE anon;

SELECT throws_ok(
  $$SELECT * FROM public.consumer_claims$$,
  '42501',
  NULL,
  '1. anon cannot SELECT from consumer_claims'
);

SELECT throws_ok(
  $$SELECT public.mark_ready_for_claim(gen_random_uuid(), gen_random_uuid())$$,
  '42501',
  NULL,
  '2. anon cannot execute mark_ready_for_claim'
);

SELECT throws_ok(
  $$SELECT public.cancel_ready_for_claim(gen_random_uuid(), gen_random_uuid())$$,
  '42501',
  NULL,
  '3. anon cannot execute cancel_ready_for_claim'
);

SELECT throws_ok(
  $$SELECT public.claim_certificate_public('1234567894', '123456')$$,
  '42501',
  NULL,
  '4. anon cannot execute service_role-only claim_certificate_public'
);

RESET ROLE;

-- ============================================================================
-- Seed isolated pgTAP actors inside rolled-back transaction
-- ============================================================================

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
VALUES
  ('00000000-0000-0000-0000-000000000000', 'c1111111-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap6-admin@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1111111-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap6-min@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1111111-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap6-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1111111-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pgtap6-imp@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1111111-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pgtap6-loja@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.platform_admins (user_id, is_active, granted_note)
VALUES ('c1111111-0000-4000-8000-000000000001', true, 'pgTAP Phase 6 admin');

INSERT INTO public.companies (
  id, cnpj, legal_name, trade_name, desired_role, role, status,
  state_uf, municipality, quarry_registry, reviewed_at, reviewed_by, approved_at, approved_by
)
VALUES
  ('c2222222-0000-4000-8000-000000000002', '90000001000109', 'Mineradora P6 pgTAP Ltda', 'Mineradora P6', 'mineradora', 'mineradora', 'approved', 'MG', 'São Thomé das Letras', 'ANM-P6-01', now(), 'c1111111-0000-4000-8000-000000000001', now(), 'c1111111-0000-4000-8000-000000000001'),
  ('c2222222-0000-4000-8000-000000000003', '90000002000107', 'Beneficiamento P6 pgTAP Ltda', 'Beneficiamento P6', 'beneficiamento', 'beneficiamento', 'approved', 'MG', 'São Thomé das Letras', NULL, now(), 'c1111111-0000-4000-8000-000000000001', now(), 'c1111111-0000-4000-8000-000000000001'),
  ('c2222222-0000-4000-8000-000000000004', '90000003000105', 'Importadora P6 pgTAP Ltda', 'Importadora P6', 'importadora', 'importadora', 'approved', 'SP', 'Santos', NULL, now(), 'c1111111-0000-4000-8000-000000000001', now(), 'c1111111-0000-4000-8000-000000000001'),
  ('c2222222-0000-4000-8000-000000000005', '90000004000103', 'Loja P6 pgTAP Ltda', 'Loja P6', 'loja', 'loja', 'approved', 'SP', 'São Paulo', NULL, now(), 'c1111111-0000-4000-8000-000000000001', now(), 'c1111111-0000-4000-8000-000000000001');

INSERT INTO public.company_members (company_id, user_id, member_role, is_active)
VALUES
  ('c2222222-0000-4000-8000-000000000002', 'c1111111-0000-4000-8000-000000000002', 'owner', true),
  ('c2222222-0000-4000-8000-000000000003', 'c1111111-0000-4000-8000-000000000003', 'owner', true),
  ('c2222222-0000-4000-8000-000000000004', 'c1111111-0000-4000-8000-000000000004', 'owner', true),
  ('c2222222-0000-4000-8000-000000000005', 'c1111111-0000-4000-8000-000000000005', 'owner', true);

-- ============================================================================
-- 2. authenticated role isolation & chain setup
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'c1111111-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"c1111111-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.claim_certificate_public('1234567894', '123456')$$,
  '42501',
  NULL,
  '5. authenticated user cannot execute service_role-only claim_certificate_public'
);

SELECT set_config(
  'pgtap6.mint',
  public.mint_origin_certificate(
    'Pedra São Thomé Branca',
    'Frente P6',
    1200,
    NULL,
    NULL,
    'Bloco P6',
    'd6000000-0000-4000-8000-000000000001'::uuid,
    10
  )::text,
  true
);

SELECT throws_ok(
  format(
    $$SELECT public.mark_ready_for_claim(%L::uuid, gen_random_uuid())$$,
    current_setting('pgtap6.mint')::jsonb->>'certificate_id'
  ),
  '42501',
  NULL,
  '6. Mineradora role cannot call mark_ready_for_claim'
);

SELECT set_config(
  'pgtap6.tx1',
  public.initiate_transfer(
    (current_setting('pgtap6.mint')::jsonb->>'certificate_id')::uuid,
    'c2222222-0000-4000-8000-000000000003'::uuid,
    'd6000000-0000-4000-8000-000000000002'::uuid,
    'Envio P6'
  )::text,
  true
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'c1111111-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"c1111111-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT public.confirm_transfer(
  (current_setting('pgtap6.tx1')::jsonb->>'transfer_id')::uuid,
  'd6000000-0000-4000-8000-000000000003'::uuid
);

SELECT throws_ok(
  format(
    $$SELECT public.mark_ready_for_claim(%L::uuid, gen_random_uuid())$$,
    current_setting('pgtap6.mint')::jsonb->>'certificate_id'
  ),
  'P0001',
  NULL,
  '7. Beneficiamento cannot mark raw parent block (depth 0) ready for consumer claim'
);

SELECT set_config(
  'pgtap6.split',
  public.split_certificate(
    (current_setting('pgtap6.mint')::jsonb->>'certificate_id')::uuid,
    '[{"stone_variety":"Pedra São Thomé Branca","weight_kg":500,"area_m2":10,"thickness_mm":18,"piece_count":20},{"stone_variety":"Pedra São Thomé Branca","weight_kg":650,"area_m2":12,"thickness_mm":20,"piece_count":22}]'::jsonb,
    50,
    'Serragem P6',
    'd6000000-0000-4000-8000-000000000004'::uuid,
    10
  )::text,
  true
);

-- Send child 1 to Importadora (ineligible role for consumer PIN) and child 2 to Loja
SELECT set_config(
  'pgtap6.tx2',
  public.initiate_transfer(
    (current_setting('pgtap6.split')::jsonb->'children'->0->>'certificate_id')::uuid,
    'c2222222-0000-4000-8000-000000000004'::uuid,
    'd6000000-0000-4000-8000-000000000005'::uuid,
    'Para Importadora'
  )::text,
  true
);

SELECT set_config(
  'pgtap6.tx3',
  public.initiate_transfer(
    (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'c2222222-0000-4000-8000-000000000005'::uuid,
    'd6000000-0000-4000-8000-000000000006'::uuid,
    'Venda direta Loja'
  )::text,
  true
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'c1111111-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"c1111111-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT public.confirm_transfer(
  (current_setting('pgtap6.tx2')::jsonb->>'transfer_id')::uuid,
  'd6000000-0000-4000-8000-000000000007'::uuid
);

SELECT throws_ok(
  format(
    $$SELECT public.mark_ready_for_claim(%L::uuid, gen_random_uuid())$$,
    current_setting('pgtap6.split')::jsonb->'children'->0->>'certificate_id'
  ),
  '42501',
  NULL,
  '8. Importadora role cannot call mark_ready_for_claim'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'c1111111-0000-4000-8000-000000000005', true);
SELECT set_config('request.jwt.claims', '{"sub":"c1111111-0000-4000-8000-000000000005","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT public.confirm_transfer(
  (current_setting('pgtap6.tx3')::jsonb->>'transfer_id')::uuid,
  'd6000000-0000-4000-8000-000000000008'::uuid
);

-- ============================================================================
-- 3. Seller PIN generation, idempotent replay, cancel & reissue
-- ============================================================================

SELECT set_config(
  'pgtap6.pin1',
  public.mark_ready_for_claim(
    (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'd6000000-0000-4000-8000-000000000009'::uuid
  )::text,
  true
);

SELECT ok(
  (current_setting('pgtap6.pin1')::jsonb->>'status') = 'ready_for_claim'
  AND (current_setting('pgtap6.pin1')::jsonb->>'delivery_pin') ~ '^[0-9]{6}$'
  AND (current_setting('pgtap6.pin1')::jsonb->>'reissued')::boolean = false
  AND (current_setting('pgtap6.pin1')::jsonb->>'idempotent_replay')::boolean = false,
  '9. Loja mark_ready_for_claim issues 6-digit PIN and sets ready_for_claim'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.mark_ready_for_claim(
        (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
        'd6000000-0000-4000-8000-000000000009'::uuid
      ) AS r
    )
    SELECT (r->>'idempotent_replay')::boolean = true
       AND (r->'delivery_pin') = 'null'::jsonb
    FROM replay
  ),
  '10. idempotent replay of mark_ready_for_claim never leaks or replays plaintext PIN from DB'
);

-- Cancel readiness reverts to active and clears claim_token_hash
SELECT set_config(
  'pgtap6.cancel1',
  public.cancel_ready_for_claim(
    (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'd6000000-0000-4000-8000-000000000010'::uuid
  )::text,
  true
);

SELECT is(
  current_setting('pgtap6.cancel1')::jsonb->>'status',
  'active',
  '11. cancel_ready_for_claim reverts status back to active'
);

-- Re-issue twice so first PIN is invalidated by second PIN
SELECT set_config(
  'pgtap6.pin2',
  public.mark_ready_for_claim(
    (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'd6000000-0000-4000-8000-000000000011'::uuid
  )::text,
  true
);

SELECT set_config(
  'pgtap6.pin3',
  public.mark_ready_for_claim(
    (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'd6000000-0000-4000-8000-000000000012'::uuid
  )::text,
  true
);

SELECT is(
  (current_setting('pgtap6.pin3')::jsonb->>'reissued')::boolean,
  true,
  '12. calling mark_ready_for_claim on ready_for_claim marks reissued = true'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.certificate_id = (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid
      AND ce.event_type IN ('certificate_ready_for_claim', 'certificate_claim_cancelled', 'certificate_claim_pin_reissued')
  ),
  4,
  '13. mark/cancel/mark/reissue appends 4 auditable chain_events entries'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM public.chain_events ce
    WHERE ce.certificate_id = (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid
      AND (ce.metadata::text LIKE '%' || (current_setting('pgtap6.pin3')::jsonb->>'delivery_pin') || '%')
  ),
  '14. chain_events metadata never stores plaintext PIN'
);

-- ============================================================================
-- 4. service_role public claim, wrong PIN rejection, atomic lock & lookup
-- ============================================================================

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT is(
  public.claim_certificate_public(
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code',
    'abc'
  )->>'reason',
  'invalid_pin_format',
  '15. claim_certificate_public rejects non-6-digit PIN format'
);

SELECT is(
  public.claim_certificate_public('0000000001', '123456')->>'reason',
  'invalid_code',
  '16. claim_certificate_public rejects invalid Damm certificate code'
);

SELECT is(
  public.claim_certificate_public(
    current_setting('pgtap6.split')::jsonb->'children'->0->>'certificate_code',
    '123456'
  )->>'reason',
  'not_ready_for_claim',
  '17. claim_certificate_public rejects active lot not marked ready_for_claim'
);

-- Wrong PIN test using arithmetic offset guaranteed not to equal active PIN
SELECT is(
  public.claim_certificate_public(
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code',
    lpad((((current_setting('pgtap6.pin3')::jsonb->>'delivery_pin')::int + 1) % 1000000)::text, 6, '0')
  )->>'reason',
  'invalid_pin',
  '18. claim_certificate_public rejects incorrect 6-digit PIN'
);

SELECT set_config(
  'pgtap6.lookup_ready',
  public.lookup_certificate_public(
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code'
  )::text,
  true
);

SELECT ok(
  (current_setting('pgtap6.lookup_ready')::jsonb->'claim_info'->>'is_ready_for_claim')::boolean = true
  AND (current_setting('pgtap6.lookup_ready')::jsonb->'claim_info'->>'is_claimed')::boolean = false
  AND NOT (current_setting('pgtap6.lookup_ready')::jsonb->'certificate' ? 'claim_token_hash'),
  '19. lookup_certificate_public surfaces sanitized claim_info while ready_for_claim without hash leakage'
);

-- Valid claim executes atomically
SELECT set_config(
  'pgtap6.claim_ok',
  public.claim_certificate_public(
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code',
    current_setting('pgtap6.pin3')::jsonb->>'delivery_pin'
  )::text,
  true
);

SELECT ok(
  (current_setting('pgtap6.claim_ok')::jsonb->>'ok')::boolean = true
  AND (current_setting('pgtap6.claim_ok')::jsonb->>'reason') = 'claimed',
  '20. claim_certificate_public succeeds once with active 6-digit PIN'
);

-- Verify certificates updated to claimed + consumidor_final + cleared claim_token_hash
SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.certificates c
    WHERE c.id = (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid
      AND c.status = 'claimed'
      AND c.current_stage = 'consumidor_final'
      AND c.claim_token_hash IS NULL
  ),
  '21. successful claim locks status=claimed, current_stage=consumidor_final, and clears claim_token_hash'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.certificate_id = (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid
      AND ce.event_type = 'consumer_claimed'
      AND ce.to_stage = 'consumidor_final'
  ),
  1,
  '22. successful claim appends consumer_claimed event to append-only chain_events'
);

-- Second attempt fails with already_claimed
SELECT ok(
  (
    WITH second_try AS (
      SELECT public.claim_certificate_public(
        current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code',
        current_setting('pgtap6.pin3')::jsonb->>'delivery_pin'
      ) AS res
    )
    SELECT (res->>'ok')::boolean = false
       AND (res->>'reason') = 'already_claimed'
       AND (res->>'claimed_at') IS NOT NULL
    FROM second_try
  ),
  '23. duplicate claim attempt returns already_claimed with claimed_at timestamp'
);

-- Post-claim lookup returns claimed_at & seller_company cleanly
SELECT ok(
  (
    WITH p AS (
      SELECT public.lookup_certificate_public(
        current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_code'
      ) AS res
    )
    SELECT (res->'claim_info'->>'is_claimed')::boolean = true
       AND (res->'claim_info'->>'is_ready_for_claim')::boolean = false
       AND (res->'claim_info'->>'claimed_at') IS NOT NULL
       AND (res->'claim_info'->'seller_company'->>'trade_name') = 'Loja P6'
    FROM p
  ),
  '24. lookup_certificate_public exposes claimed_at and seller_company after consumer claim'
);

-- Test consumer_claims immutability triggers
SELECT throws_ok(
  format(
    $$UPDATE public.consumer_claims SET claim_source = 'public_web' WHERE certificate_id = %L::uuid$$,
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id'
  ),
  '42501',
  NULL,
  '25. consumer_claims UPDATE blocked by append-only immutability trigger'
);

SELECT throws_ok(
  format(
    $$DELETE FROM public.consumer_claims WHERE certificate_id = %L::uuid$$,
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id'
  ),
  '42501',
  NULL,
  '26. consumer_claims DELETE blocked by append-only immutability trigger'
);

-- Seller cannot mark_ready or cancel after claim
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'c1111111-0000-4000-8000-000000000005', true);
SELECT set_config('request.jwt.claims', '{"sub":"c1111111-0000-4000-8000-000000000005","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  format(
    $$SELECT public.cancel_ready_for_claim(%L::uuid, gen_random_uuid())$$,
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id'
  ),
  'P0001',
  NULL,
  '27. seller cannot cancel readiness after consumer has claimed certificate'
);

SELECT throws_ok(
  format(
    $$SELECT public.mark_ready_for_claim(%L::uuid, gen_random_uuid())$$,
    current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id'
  ),
  'P0001',
  NULL,
  '28. seller cannot re-issue PIN after consumer has claimed certificate'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.consumer_claims cc
    WHERE cc.certificate_id = (current_setting('pgtap6.split')::jsonb->'children'->1->>'certificate_id')::uuid
  ),
  1,
  '29. authenticated seller can read their consumer_claims row via SELECT-only RLS'
);

SELECT throws_ok(
  $$DELETE FROM public.consumer_claims$$,
  '42501',
  NULL,
  '30. authenticated seller cannot DELETE from consumer_claims'
);

SELECT * FROM finish();

ROLLBACK;
