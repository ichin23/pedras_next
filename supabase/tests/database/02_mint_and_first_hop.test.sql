-- pgTAP Security, Feistel/Damm, Idempotency, Mandatory First-Hop & Two-Party Transfer Suite
-- Execute locally via: npx supabase start && npx supabase test db

BEGIN;

SELECT plan(77);

-- ============================================================================
-- 1. Feistel + Damm generator & compute_damm_check_digit parity
-- ============================================================================

SELECT ok(
  (
    SELECT count(*) = 10 AND count(DISTINCT code) = 10
    FROM (
      SELECT public.generate_certificate_code(10) AS code
      FROM generate_series(1, 10)
    ) s
    WHERE code ~ '^[0-9]{10}$'
      AND public.is_valid_damm(code)
  ),
  '1. generate_certificate_code(10) generates 10 distinct Damm-valid 10-digit numeric codes'
);

SELECT ok(
  (
    SELECT count(*) = 10 AND count(DISTINCT code) = 10
    FROM (
      SELECT public.generate_certificate_code(12) AS code
      FROM generate_series(1, 10)
    ) s
    WHERE code ~ '^[0-9]{12}$'
      AND public.is_valid_damm(code)
  ),
  '2. generate_certificate_code(12) generates 10 distinct Damm-valid 12-digit numeric codes'
);

SELECT ok(
  (
    WITH draws AS (
      SELECT
        gs AS idx,
        substr(public.generate_certificate_code(10), 1, 9)::bigint AS payload_num
      FROM generate_series(1, 5) AS gs
    ),
    deltas AS (
      SELECT payload_num - lag(payload_num) OVER (ORDER BY idx) AS delta
      FROM draws
    )
    SELECT count(DISTINCT delta) > 1 AND bool_and(delta <> 1)
    FROM deltas
    WHERE delta IS NOT NULL
  ),
  '3. generate_certificate_code(10) emits non-sequential Feistel-permuted payloads'
);

SELECT is(
  public.compute_damm_check_digit('123456789'),
  '4',
  '4. compute_damm_check_digit matches cdigit check digit for 123456789'
);

SELECT ok(
  public.is_valid_damm('000482917' || public.compute_damm_check_digit('000482917')),
  '5. compute_damm_check_digit output always satisfies public.is_valid_damm'
);

SELECT throws_ok(
  $$SELECT public.generate_certificate_code(8)$$,
  '22023',
  NULL,
  '6. generate_certificate_code rejects unsupported lengths outside (10, 12)'
);

SELECT throws_ok(
  $$SELECT public.compute_damm_check_digit('123A')$$,
  '22023',
  NULL,
  '7. compute_damm_check_digit rejects non-numeric payloads'
);

SELECT ok(
  public.is_valid_b2b_transition('mineradora', 'beneficiamento')
  AND NOT public.is_valid_b2b_transition('mineradora', 'distribuidora')
  AND NOT public.is_valid_b2b_transition('mineradora', 'loja')
  AND public.is_valid_b2b_transition('beneficiamento', 'loja')
  AND NOT public.is_valid_b2b_transition('loja', 'mineradora'),
  '8. is_valid_b2b_transition enforces mandatory Mineradora -> Beneficiamento first hop and forward-only downstream rules'
);

-- ============================================================================
-- 2. anon role isolation (zero table, sequence, or RPC access)
-- ============================================================================

SET LOCAL ROLE anon;

SELECT throws_ok(
  'SELECT count(*) FROM public.certificates',
  '42501',
  NULL,
  '9. anon cannot SELECT from public.certificates'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.transfers',
  '42501',
  NULL,
  '10. anon cannot SELECT from public.transfers'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.idempotency_keys',
  '42501',
  NULL,
  '11. anon cannot SELECT from public.idempotency_keys'
);

SELECT throws_ok(
  $$SELECT nextval('public.certificate_code_seq')$$,
  '42501',
  NULL,
  '12. anon cannot draw from certificate_code_seq'
);

SELECT throws_ok(
  $$SELECT public.generate_certificate_code(10)$$,
  '42501',
  NULL,
  '13. anon cannot execute generate_certificate_code'
);

SELECT throws_ok(
  $$SELECT public.compute_damm_check_digit('123456789')$$,
  '42501',
  NULL,
  '14. anon cannot execute compute_damm_check_digit'
);

SELECT throws_ok(
  $$SELECT public.is_valid_b2b_transition('mineradora', 'beneficiamento')$$,
  '42501',
  NULL,
  '15. anon cannot execute is_valid_b2b_transition'
);

SELECT throws_ok(
  $$SELECT * FROM public.list_approved_counterparties(NULL)$$,
  '42501',
  NULL,
  '16. anon cannot execute list_approved_counterparties'
);

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Anon', 1000, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '17. anon cannot execute mint_origin_certificate'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer(gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), NULL)$$,
  '42501',
  NULL,
  '18. anon cannot execute initiate_transfer'
);

SELECT throws_ok(
  $$SELECT public.cancel_transfer(gen_random_uuid(), gen_random_uuid())$$,
  '42501',
  NULL,
  '19. anon cannot execute cancel_transfer'
);

SELECT throws_ok(
  $$SELECT public.confirm_transfer(gen_random_uuid(), gen_random_uuid())$$,
  '42501',
  NULL,
  '20. anon cannot execute confirm_transfer'
);

SELECT throws_ok(
  $$SELECT public.reject_transfer(gen_random_uuid(), 'Motivo qualquer', gen_random_uuid())$$,
  '42501',
  NULL,
  '21. anon cannot execute reject_transfer'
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
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap3-admin@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap3-min@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap3-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pgtap3-dist@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pgtap3-loja@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'pgtap3-susp@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'pgtap3-pend@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.platform_admins (user_id, is_active, granted_note)
VALUES ('bbbbbbbb-0000-4000-8000-000000000001', true, 'pgTAP Phase 3 admin');

INSERT INTO public.companies (
  id, cnpj, legal_name, trade_name, desired_role, role, status,
  state_uf, municipality, quarry_registry, reviewed_at, reviewed_by, approved_at, approved_by,
  suspended_at, suspended_by, suspension_reason
)
VALUES
  ('cccccccc-0000-4000-8000-000000000002', '10000001000190', 'Mineradora pgTAP Ltda', 'Mineradora pgTAP', 'mineradora', 'mineradora', 'approved', 'MG', 'São Thomé das Letras', 'ANM-PGTAP-01', now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('cccccccc-0000-4000-8000-000000000003', '20000002000198', 'Beneficiamento pgTAP Ltda', 'Beneficiamento pgTAP', 'beneficiamento', 'beneficiamento', 'approved', 'MG', 'São Thomé das Letras', NULL, now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('cccccccc-0000-4000-8000-000000000004', '30000003000196', 'Distribuidora pgTAP Ltda', 'Distribuidora pgTAP', 'distribuidora', 'distribuidora', 'approved', 'MG', 'Belo Horizonte', NULL, now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('cccccccc-0000-4000-8000-000000000005', '40000004000194', 'Loja pgTAP Ltda', 'Loja pgTAP', 'loja', 'loja', 'approved', 'SP', 'São Paulo', NULL, now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('cccccccc-0000-4000-8000-000000000006', '50000005000192', 'Mineradora Suspensa pgTAP Ltda', 'Mineradora Suspensa', 'mineradora', 'mineradora', 'suspended', 'MG', 'Luminárias', 'ANM-PGTAP-02', now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', now(), 'bbbbbbbb-0000-4000-8000-000000000001', 'Suspensa em auditoria'),
  ('cccccccc-0000-4000-8000-000000000007', '60000006000190', 'Beneficiamento Pendente pgTAP Ltda', 'Beneficiamento Pendente', 'beneficiamento', 'beneficiamento', 'pending', 'MG', 'Três Corações', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);

INSERT INTO public.company_members (company_id, user_id, member_role, is_active)
VALUES
  ('cccccccc-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'owner', true),
  ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000003', 'owner', true),
  ('cccccccc-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000004', 'owner', true),
  ('cccccccc-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000005', 'owner', true),
  ('cccccccc-0000-4000-8000-000000000006', 'bbbbbbbb-0000-4000-8000-000000000006', 'owner', true),
  ('cccccccc-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000007', 'owner', true);

-- ============================================================================
-- 3. Authenticated SELECT-only RLS & direct write denials
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$INSERT INTO public.certificates (id, certificate_code, root_id, depth, origin_company_id, issuer_company_id, current_custodian_company_id, current_stage, initial_weight_kg, stone_variety) VALUES ('dddddddd-0000-4000-8000-000000000099', '1234567894', 'dddddddd-0000-4000-8000-000000000099', 0, 'cccccccc-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002', 'mineradora', 100, 'Quartzito')$$,
  '42501',
  NULL,
  '22. authenticated cannot directly INSERT into public.certificates'
);

SELECT throws_ok(
  $$UPDATE public.certificates SET status = 'revoked'$$,
  '42501',
  NULL,
  '23. authenticated cannot directly UPDATE public.certificates'
);

SELECT throws_ok(
  $$DELETE FROM public.certificates$$,
  '42501',
  NULL,
  '24. authenticated cannot directly DELETE from public.certificates'
);

SELECT throws_ok(
  $$INSERT INTO public.transfers (certificate_id, from_company_id, to_company_id, from_stage, to_stage, initiated_by) VALUES (gen_random_uuid(), 'cccccccc-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', 'mineradora', 'beneficiamento', 'bbbbbbbb-0000-4000-8000-000000000002')$$,
  '42501',
  NULL,
  '25. authenticated cannot directly INSERT into public.transfers'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.idempotency_keys',
  '42501',
  NULL,
  '26. authenticated cannot SELECT from public.idempotency_keys'
);

SELECT throws_ok(
  $$INSERT INTO public.idempotency_keys (idempotency_key, company_id, operation, response_payload) VALUES (gen_random_uuid(), 'cccccccc-0000-4000-8000-000000000002', 'fake', '{}'::jsonb)$$,
  '42501',
  NULL,
  '27. authenticated cannot directly INSERT into public.idempotency_keys'
);

SELECT throws_ok(
  $$SELECT public.generate_certificate_code(10)$$,
  '42501',
  NULL,
  '28. authenticated cannot invoke generate_certificate_code directly'
);

-- ============================================================================
-- 4. MINT-01 & MINT-03: Origin Minting, Idempotency & Role/Status Gates
-- ============================================================================

SELECT lives_ok(
  $$SELECT set_config('pgtap.mint_res', public.mint_origin_certificate('Quartzito Branco', 'Frente Norte - Lote 01', 2450.5, 42.3, '120x80x20', '  Bloco teste  ', 'bbbbbbbb-1111-4000-8000-000000000001'::uuid, 10)::text, true)$$,
  '29. approved Mineradora mints root origin certificate via mint_origin_certificate RPC'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.certificates c
    WHERE c.id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid
      AND c.depth = 0
      AND c.parent_id IS NULL
      AND c.root_id = c.id
      AND c.origin_company_id = 'cccccccc-0000-4000-8000-000000000002'
      AND c.issuer_company_id = 'cccccccc-0000-4000-8000-000000000002'
      AND c.current_custodian_company_id = 'cccccccc-0000-4000-8000-000000000002'
      AND c.current_stage = 'mineradora'
      AND c.status = 'active'
      AND char_length(c.certificate_code) = 10
      AND public.is_valid_damm(c.certificate_code)
      AND c.initial_weight_kg = 2450.500
      AND c.notes = 'Bloco teste'
  ),
  1,
  '30. minted root certificate persists valid Damm code, root_id = id, depth = 0, and trimmed notes'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.event_scope = 'certificate'
      AND ce.certificate_id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid
      AND ce.root_id = ce.certificate_id
      AND ce.event_type = 'certificate_minted'
      AND ce.to_stage = 'mineradora'
      AND ce.metadata->>'certificate_code' = current_setting('pgtap.mint_res')::jsonb->>'certificate_code'
  ),
  1,
  '31. mint_origin_certificate logs certificate_minted event with certificate_code metadata'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.mint_origin_certificate('Quartzito Branco', 'Frente Norte - Lote 01', 2450.5, 42.3, '120x80x20', 'Bloco teste', 'bbbbbbbb-1111-4000-8000-000000000001'::uuid, 10) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'certificate_id' = current_setting('pgtap.mint_res')::jsonb->>'certificate_id'
       AND res->>'certificate_code' = current_setting('pgtap.mint_res')::jsonb->>'certificate_code'
    FROM replay
  ),
  '32. replaying mint_origin_certificate with same idempotency_key returns idempotent_replay = true with identical ID/code'
);

SELECT is(
  (SELECT count(*)::int FROM public.certificates WHERE issuer_company_id = 'cccccccc-0000-4000-8000-000000000002'),
  1,
  '33. idempotent mint retry creates zero duplicate certificate rows'
);

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Zero', 0, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '22023',
  NULL,
  '34. mint_origin_certificate rejects zero initial_weight_kg'
);

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Nulo', NULL, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '22023',
  NULL,
  '35. mint_origin_certificate rejects NULL initial_weight_kg'
);

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Len', 500, NULL, NULL, NULL, gen_random_uuid(), 8)$$,
  '22023',
  NULL,
  '36. mint_origin_certificate rejects unsupported code length'
);

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote SemChave', 500, NULL, NULL, NULL, NULL, 10)$$,
  '22023',
  NULL,
  '37. mint_origin_certificate requires non-null idempotency_key'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Benef', 1000, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '38. approved Beneficiamento cannot invoke mint_origin_certificate'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000005', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000005","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Loja', 1000, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '39. approved Loja cannot invoke mint_origin_certificate'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000006', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000006","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.mint_origin_certificate('Quartzito Branco', 'Lote Suspensa', 1000, NULL, NULL, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '40. suspended Mineradora cannot invoke mint_origin_certificate'
);

-- ============================================================================
-- 5. CHAIN-01: Counterparty Lookup & Mandatory Mineradora -> Beneficiamento
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000007', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000007","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT * FROM public.list_approved_counterparties(NULL)$$,
  '42501',
  NULL,
  '41. pending company cannot execute list_approved_counterparties'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  EXISTS (
    SELECT 1
    FROM public.list_approved_counterparties(ARRAY['beneficiamento']::public.company_role[]) cp
    WHERE cp.id = 'cccccccc-0000-4000-8000-000000000003'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.list_approved_counterparties(ARRAY['beneficiamento']::public.company_role[]) cp
    WHERE cp.id IN (
      'cccccccc-0000-4000-8000-000000000002',
      'cccccccc-0000-4000-8000-000000000004',
      'cccccccc-0000-4000-8000-000000000005',
      'cccccccc-0000-4000-8000-000000000007'
    )
  ),
  '42. list_approved_counterparties returns approved Beneficiamento and excludes pending/other roles/self'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000005'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '43. Mineradora cannot transfer raw block directly to approved Loja'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000004'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '44. Mineradora cannot transfer raw block directly to approved Distribuidora'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000002'::uuid, gen_random_uuid(), NULL)$$,
  '22023',
  NULL,
  '45. Mineradora cannot transfer certificate to itself'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000007'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '46. Mineradora cannot transfer certificate to pending Beneficiamento'
);

-- ============================================================================
-- 6. CHAIN-02: Two-Party Initiation, Idempotency, Pending Lock, RLS & Cancel
-- ============================================================================

SELECT lives_ok(
  $$SELECT set_config('pgtap.tx1_res', public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000003'::uuid, 'bbbbbbbb-2222-4000-8000-000000000001'::uuid, '  Caminhão placa ABC-1234  ')::text, true)$$,
  '47. Mineradora initiates first-hop transfer to approved Beneficiamento'
);

SELECT is(
  (
    SELECT t.status::text || ':' || c.status::text || ':' || coalesce(t.dispatch_note, '')
    FROM public.transfers t
    JOIN public.certificates c ON c.id = t.certificate_id
    JOIN public.chain_events ce ON ce.related_transfer_id = t.id
    WHERE t.id = (current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid
      AND ce.event_scope = 'certificate'
      AND ce.event_type = 'transfer_initiated'
      AND ce.metadata->>'certificate_code' = c.certificate_code
  ),
  'pending:in_transit:Caminhão placa ABC-1234',
  '48. initiate_transfer sets transfer pending, cert in_transit, trimmed dispatch_note, and logs transfer_initiated'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000003'::uuid, 'bbbbbbbb-2222-4000-8000-000000000001'::uuid, 'Caminhão placa ABC-1234') AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'transfer_id' = current_setting('pgtap.tx1_res')::jsonb->>'transfer_id'
    FROM replay
  ),
  '49. replaying initiate_transfer with same idempotency_key returns idempotent_replay = true'
);

SELECT is(
  (SELECT count(*)::int FROM public.transfers WHERE certificate_id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid AND status = 'pending'),
  1,
  '50. idempotent initiate_transfer replay creates zero duplicate pending transfers'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000003'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '51. second initiate_transfer with fresh key while in_transit/pending is rejected'
);

RESET ROLE;

SELECT throws_ok(
  $$INSERT INTO public.transfers (certificate_id, from_company_id, to_company_id, from_stage, to_stage, status, initiated_by) VALUES ((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000003', 'mineradora', 'beneficiamento', 'pending', 'bbbbbbbb-0000-4000-8000-000000000002')$$,
  '23505',
  NULL,
  '52. uq_transfers_one_pending_per_cert partial unique index blocks concurrent pending transfer rows'
);

SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.certificates WHERE id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid),
  0,
  '53. unrelated Distribuidora cannot view Mineradora/Beneficiamento certificate via RLS'
);

SELECT is(
  (SELECT count(*)::int FROM public.transfers WHERE id = (current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid),
  0,
  '54. unrelated Distribuidora cannot view pending transfer via RLS'
);

SELECT is(
  (SELECT count(*)::int FROM public.chain_events WHERE event_scope = 'certificate' AND certificate_id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid),
  0,
  '55. unrelated Distribuidora cannot view certificate chain_events via RLS'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.certificates WHERE id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid)
  + (SELECT count(*)::int FROM public.transfers WHERE id = (current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid AND status = 'pending'),
  2,
  '56. pending recipient Beneficiamento sees incoming certificate and pending transfer via RLS'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap.cancel_res', public.cancel_transfer((current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid, 'bbbbbbbb-3333-4000-8000-000000000001'::uuid)::text, true)$$,
  '57. sending Mineradora cancels pending transfer via cancel_transfer RPC'
);

SELECT is(
  (
    SELECT t.status::text || ':' || c.status::text
    FROM public.transfers t
    JOIN public.certificates c ON c.id = t.certificate_id
    JOIN public.chain_events ce ON ce.related_transfer_id = t.id
    WHERE t.id = (current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid
      AND ce.event_scope = 'certificate'
      AND ce.event_type = 'transfer_cancelled'
      AND ce.metadata->>'certificate_code' = c.certificate_code
  ),
  'cancelled:active',
  '58. cancel_transfer restores certificate to active and logs transfer_cancelled event'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.cancel_transfer((current_setting('pgtap.tx1_res')::jsonb->>'transfer_id')::uuid, 'bbbbbbbb-3333-4000-8000-000000000001'::uuid) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'status' = 'cancelled'
    FROM replay
  ),
  '59. replaying cancel_transfer with same idempotency_key returns idempotent_replay = true'
);

-- ============================================================================
-- 7. CHAIN-03: Rejection (Mandatory Reason), Wrong-Receiver Guard & Confirm
-- ============================================================================

SELECT lives_ok(
  $$SELECT set_config('pgtap.tx2_res', public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000003'::uuid, 'bbbbbbbb-4444-4000-8000-000000000001'::uuid, NULL)::text, true)$$,
  '60. Mineradora re-initiates transfer after cancellation'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.reject_transfer((current_setting('pgtap.tx2_res')::jsonb->>'transfer_id')::uuid, '   ', gen_random_uuid())$$,
  '22023',
  NULL,
  '61. reject_transfer rejects blank justification reason'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap.reject_res', public.reject_transfer((current_setting('pgtap.tx2_res')::jsonb->>'transfer_id')::uuid, 'Bloco com trinca na aresta', 'bbbbbbbb-5555-4000-8000-000000000001'::uuid)::text, true)$$,
  '62. designated Beneficiamento rejects transfer with mandatory non-empty reason'
);

SELECT is(
  (
    SELECT status::text || ':' || rejection_reason
    FROM public.transfers
    WHERE id = (current_setting('pgtap.tx2_res')::jsonb->>'transfer_id')::uuid
  ),
  'rejected:Bloco com trinca na aresta',
  '63. rejected transfer persists rejection_reason'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (
    SELECT c.status::text || ':' || c.current_custodian_company_id::text || ':' || (ce.metadata->>'reason')
    FROM public.certificates c
    JOIN public.chain_events ce ON ce.certificate_id = c.id
    WHERE c.id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid
      AND ce.related_transfer_id = (current_setting('pgtap.tx2_res')::jsonb->>'transfer_id')::uuid
      AND ce.event_type = 'transfer_rejected'
      AND ce.metadata->>'certificate_code' = c.certificate_code
  ),
  'active:cccccccc-0000-4000-8000-000000000002:Bloco com trinca na aresta',
  '64. reject_transfer restores active custody to Mineradora and logs transfer_rejected event'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  (
    WITH replay AS (
      SELECT public.reject_transfer((current_setting('pgtap.tx2_res')::jsonb->>'transfer_id')::uuid, 'Bloco com trinca na aresta', 'bbbbbbbb-5555-4000-8000-000000000001'::uuid) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'status' = 'rejected'
    FROM replay
  ),
  '65. replaying reject_transfer with same idempotency_key returns idempotent_replay = true'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap.tx3_res', public.initiate_transfer((current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid, 'cccccccc-0000-4000-8000-000000000003'::uuid, 'bbbbbbbb-6666-4000-8000-000000000001'::uuid, 'Segundo envio')::text, true)$$,
  '66. Mineradora re-initiates transfer after rejection'
);

SELECT throws_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid, gen_random_uuid())$$,
  '42501',
  NULL,
  '67. sending Mineradora cannot self-confirm its own outbound transfer'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid, gen_random_uuid())$$,
  '42501',
  NULL,
  '68. unrelated Distribuidora cannot confirm another company transfer'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap.confirm_res', public.confirm_transfer((current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid, 'bbbbbbbb-7777-4000-8000-000000000001'::uuid)::text, true)$$,
  '69. designated Beneficiamento confirms receipt via confirm_transfer RPC'
);

SELECT is(
  (
    SELECT t.status::text || ':' || c.current_custodian_company_id::text || ':' || c.current_stage::text || ':' || c.status::text
    FROM public.transfers t
    JOIN public.certificates c ON c.id = t.certificate_id
    JOIN public.chain_events ce ON ce.related_transfer_id = t.id
    WHERE t.id = (current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid
      AND ce.event_scope = 'certificate'
      AND ce.event_type = 'transfer_confirmed'
      AND ce.metadata->>'certificate_code' = c.certificate_code
  ),
  'accepted:cccccccc-0000-4000-8000-000000000003:beneficiamento:active',
  '70. confirm_transfer transfers custody and beneficiamento stage and logs transfer_confirmed'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.confirm_transfer((current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid, 'bbbbbbbb-7777-4000-8000-000000000001'::uuid) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'status' = 'accepted'
    FROM replay
  ),
  '71. replaying confirm_transfer with same idempotency_key returns idempotent_replay = true'
);

-- ============================================================================
-- 8. Ledger Immutability, Origin Attribute Lock & CHECK Constraints
-- ============================================================================

RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.chain_events SET event_type = 'tampered' WHERE event_scope = 'certificate'$$,
  '42501',
  'chain_events is strictly append-only',
  '72. chain_events rejects UPDATE on certificate events'
);

SELECT throws_ok(
  $$DELETE FROM public.chain_events WHERE event_scope = 'certificate'$$,
  '42501',
  'chain_events is strictly append-only',
  '73. chain_events rejects DELETE on certificate events'
);

SELECT throws_ok(
  $$UPDATE public.certificates SET initial_weight_kg = 9999 WHERE id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid$$,
  '42501',
  'certificate origin attributes are immutable',
  '74. trg_certificates_immutable_origin blocks initial_weight_kg mutation'
);

SELECT throws_ok(
  $$UPDATE public.certificates SET certificate_code = '1234567894' WHERE id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid$$,
  '42501',
  'certificate origin attributes are immutable',
  '75. trg_certificates_immutable_origin blocks certificate_code mutation'
);

SELECT throws_ok(
  $$UPDATE public.certificates SET allocated_weight_kg = 3000 WHERE id = (current_setting('pgtap.mint_res')::jsonb->>'certificate_id')::uuid$$,
  '23514',
  NULL,
  '76. chk_certificates_mass_balance blocks over-allocation beyond initial_weight_kg'
);

SELECT throws_ok(
  $$UPDATE public.transfers SET status = 'rejected', rejection_reason = '  ' WHERE id = (current_setting('pgtap.tx3_res')::jsonb->>'transfer_id')::uuid$$,
  '23514',
  NULL,
  '77. chk_transfers_rejection_reason_required blocks rejected transfer without reason'
);

SELECT * FROM finish();

ROLLBACK;
