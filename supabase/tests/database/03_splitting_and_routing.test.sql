-- pgTAP Splitting, Mass Balance, Quartzite Yield Bounds, Scrap Closeout, Downstream Routing & Lineage Suite
-- Execute locally via: npx supabase start && npx supabase test db

BEGIN;

SELECT plan(64);

-- ============================================================================
-- 1. anon role isolation (zero table or Phase 4 RPC access)
-- ============================================================================

SET LOCAL ROLE anon;

SELECT throws_ok(
  'SELECT count(*) FROM public.stone_yield_params',
  '42501',
  NULL,
  '1. anon cannot SELECT from public.stone_yield_params'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.certificate_splits',
  '42501',
  NULL,
  '2. anon cannot SELECT from public.certificate_splits'
);

SELECT throws_ok(
  $$SELECT public.split_certificate(gen_random_uuid(), '[{"stone_variety":"Quartzito","weight_kg":100}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '3. anon cannot execute split_certificate'
);

SELECT throws_ok(
  $$SELECT public.close_certificate_remainder(gen_random_uuid(), 'Sobra de corte', gen_random_uuid())$$,
  '42501',
  NULL,
  '4. anon cannot execute close_certificate_remainder'
);

SELECT throws_ok(
  $$SELECT public.get_certificate_lineage(gen_random_uuid())$$,
  '42501',
  NULL,
  '5. anon cannot execute get_certificate_lineage'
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
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap4-admin@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap4-min@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap4-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pgtap4-imp@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pgtap4-dist@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'pgtap4-loja@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'pgtap4-susp-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'pgtap4-other-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.platform_admins (user_id, is_active, granted_note)
VALUES ('dddddddd-0000-4000-8000-000000000001', true, 'pgTAP Phase 4 admin');

INSERT INTO public.companies (
  id, cnpj, legal_name, trade_name, desired_role, role, status,
  state_uf, municipality, quarry_registry, reviewed_at, reviewed_by, approved_at, approved_by,
  suspended_at, suspended_by, suspension_reason
)
VALUES
  ('eeeeeeee-0000-4000-8000-000000000002', '70000001000190', 'Mineradora Phase4 pgTAP Ltda', 'Mineradora P4', 'mineradora', 'mineradora', 'approved', 'MG', 'São Thomé das Letras', 'ANM-P4-01', now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('eeeeeeee-0000-4000-8000-000000000003', '70000002000198', 'Beneficiamento Phase4 pgTAP Ltda', 'Beneficiamento P4', 'beneficiamento', 'beneficiamento', 'approved', 'MG', 'São Thomé das Letras', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('eeeeeeee-0000-4000-8000-000000000004', '70000003000196', 'Importadora Phase4 pgTAP Ltda', 'Importadora P4', 'importadora', 'importadora', 'approved', 'ES', 'Vitória', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('eeeeeeee-0000-4000-8000-000000000005', '70000004000194', 'Distribuidora Phase4 pgTAP Ltda', 'Distribuidora P4', 'distribuidora', 'distribuidora', 'approved', 'MG', 'Belo Horizonte', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('eeeeeeee-0000-4000-8000-000000000006', '70000005000192', 'Loja Phase4 pgTAP Ltda', 'Loja P4', 'loja', 'loja', 'approved', 'SP', 'São Paulo', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL),
  ('eeeeeeee-0000-4000-8000-000000000007', '70000006000190', 'Beneficiamento Suspenso P4 Ltda', 'Beneficiamento Suspenso P4', 'beneficiamento', 'beneficiamento', 'suspended', 'MG', 'Luminárias', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', 'Suspensa por irregularidade fiscal'),
  ('eeeeeeee-0000-4000-8000-000000000008', '70000007000199', 'Beneficiamento Terceiro P4 Ltda', 'Beneficiamento Terceiro P4', 'beneficiamento', 'beneficiamento', 'approved', 'MG', 'Três Corações', NULL, now(), 'dddddddd-0000-4000-8000-000000000001', now(), 'dddddddd-0000-4000-8000-000000000001', NULL, NULL, NULL);

INSERT INTO public.company_members (company_id, user_id, member_role, is_active)
VALUES
  ('eeeeeeee-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000002', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000003', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000004', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000005', 'dddddddd-0000-4000-8000-000000000005', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000006', 'dddddddd-0000-4000-8000-000000000006', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000007', 'dddddddd-0000-4000-8000-000000000007', 'owner', true),
  ('eeeeeeee-0000-4000-8000-000000000008', 'dddddddd-0000-4000-8000-000000000008', 'owner', true);

-- ============================================================================
-- 2. Authenticated SELECT-only RLS & direct write denials on 0007 tables
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (
    SELECT min_density_kg_m3::text || ':' || nominal_density_kg_m3::text || ':' || max_density_kg_m3::text
    FROM public.stone_yield_params
    WHERE code = 'default_quartzite' AND is_active = true
  ),
  '2200.00:2650.00:3100.00',
  '6. authenticated can SELECT default_quartzite bounds from stone_yield_params'
);

SELECT throws_ok(
  $$INSERT INTO public.stone_yield_params (code, description, min_density_kg_m3, nominal_density_kg_m3, max_density_kg_m3) VALUES ('fake', 'Fake', 100, 200, 300)$$,
  '42501',
  NULL,
  '7. authenticated cannot INSERT into stone_yield_params'
);

SELECT throws_ok(
  $$UPDATE public.stone_yield_params SET max_density_kg_m3 = 9999 WHERE code = 'default_quartzite'$$,
  '42501',
  NULL,
  '8. authenticated cannot UPDATE stone_yield_params'
);

SELECT throws_ok(
  $$DELETE FROM public.stone_yield_params$$,
  '42501',
  NULL,
  '9. authenticated cannot DELETE from stone_yield_params'
);

SELECT throws_ok(
  $$INSERT INTO public.certificate_splits (split_batch_id, parent_certificate_id, child_certificate_id, root_id, actor_company_id, actor_user_id, allocated_weight_kg) VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'eeeeeeee-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000003', 10)$$,
  '42501',
  NULL,
  '10. authenticated cannot directly INSERT into certificate_splits'
);

-- ============================================================================
-- 3. Setup: Mineradora mints 1000 kg raw block -> first hop to Beneficiamento
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap4.root_mint', public.mint_origin_certificate('Quartzito São Thomé Bruto', 'Frente Sul P4', 1000, NULL, '180x110x90', NULL, 'dddddddd-1111-4000-8000-000000000001'::uuid, 10)::text, true)$$,
  '11. Mineradora mints 1000 kg raw block for Phase 4 splitting flow'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap4.first_tx', public.initiate_transfer((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000003'::uuid, 'dddddddd-1111-4000-8000-000000000002'::uuid, 'Transporte pedreira -> serraria')::text, true)$$,
  '12. Mineradora initiates first-hop transfer to approved Beneficiamento'
);

-- Cannot split while in_transit before confirmation
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada","weight_kg":200}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '13. Beneficiamento cannot split raw block while still in_transit before receipt confirmation'
);

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap4.first_tx')::jsonb->>'transfer_id')::uuid, 'dddddddd-1111-4000-8000-000000000003'::uuid)$$,
  '14. Beneficiamento confirms receipt of 1000 kg raw block'
);

-- ============================================================================
-- 4. CHAIN-04 raw-block downstream guard & role/status gates on split/closeout
-- ============================================================================

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000005'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  'beneficiamento must split raw parent block into child certificates before downstream transfer',
  '15. Beneficiamento cannot transfer unsplit depth=0 raw block directly downstream'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000006'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  'beneficiamento must split raw parent block into child certificates before downstream transfer',
  '16. Beneficiamento cannot transfer unsplit depth=0 raw block directly to Loja'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada","weight_kg":100}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '17. Mineradora cannot invoke split_certificate'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.close_certificate_remainder((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, 'Motivo qualquer', gen_random_uuid())$$,
  '42501',
  NULL,
  '18. Importadora cannot invoke close_certificate_remainder'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000007', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000007","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada","weight_kg":100}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '19. suspended Beneficiamento cannot invoke split_certificate'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000008', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000008","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada","weight_kg":100}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '42501',
  NULL,
  '20. non-custodian Beneficiamento cannot split another company block'
);

-- ============================================================================
-- 5. SPLIT-01 & SPLIT-02: Mass-conserving batch split, density bounds & caco
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

-- Density violation (< 2200 kg/m3): 100 / (50 * 0.01) = 200 kg/m3
SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada Falsa","weight_kg":100,"area_m2":50,"thickness_mm":10}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  'P0001',
  NULL,
  '21. split_certificate rejects implied quartzite density below 2200 kg/m3'
);

-- Density violation (> 3100 kg/m3): 500 / (0.5 * 0.05) = 20000 kg/m3
SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada Superdensa","weight_kg":500,"area_m2":0.5,"thickness_mm":50}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  'P0001',
  NULL,
  '22. split_certificate rejects implied quartzite density above 3100 kg/m3'
);

-- Empty children array rejected
SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '22023',
  NULL,
  '23. split_certificate rejects empty children array'
);

-- Fractional piece_count rejected
SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada","weight_kg":100,"piece_count":4.5}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  '22023',
  NULL,
  '24. split_certificate rejects fractional piece_count'
);

-- Valid batch split: child 1 (400 kg, 7.5 m2, 20 mm => 2666.67 kg/m3) + child 2 (300 kg Caco without thickness/area) + 50 kg waste
SELECT lives_ok(
  $$SELECT set_config('pgtap4.split1', public.split_certificate(
    (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid,
    '[
      {"stone_variety":"Quartzito Serrado Branco","weight_kg":400,"area_m2":7.5,"thickness_mm":20,"piece_count":15,"dimensions_cm":"100x50x2","notes":"Lote serrada calibrada"},
      {"stone_variety":"Caco Quartzito Amarelo","weight_kg":300,"notes":"Caco irregular"}
    ]'::jsonb,
    50,
    '  Corte primário serra fita  ',
    'dddddddd-2222-4000-8000-000000000001'::uuid,
    10
  )::text, true)$$,
  '25. Beneficiamento splits 1000 kg block into calibrated Serrada + irregular Caco + 50 kg waste'
);

SELECT is(
  (
    SELECT status::text || ':' || allocated_weight_kg::text || ':' || waste_weight_kg::text
    FROM public.certificates
    WHERE id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
  ),
  'partially_split:700.000:50.000',
  '26. parent transitions to partially_split with 700.000 kg allocated and 50.000 kg waste (250 kg remaining)'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.certificates c
    WHERE c.parent_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND c.root_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND c.depth = 1
      AND c.origin_company_id = 'eeeeeeee-0000-4000-8000-000000000002'
      AND c.issuer_company_id = 'eeeeeeee-0000-4000-8000-000000000003'
      AND c.current_custodian_company_id = 'eeeeeeee-0000-4000-8000-000000000003'
      AND c.current_stage = 'beneficiamento'
      AND c.status = 'active'
      AND char_length(c.certificate_code) = 10
      AND public.is_valid_damm(c.certificate_code)
  ),
  2,
  '27. split_certificate mints 2 depth=1 Damm-valid child certificates inheriting root_id and origin_company_id'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.certificate_splits cs
    WHERE cs.parent_certificate_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND cs.root_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND cs.batch_waste_weight_kg = 50.000
  ),
  2,
  '28. certificate_splits records 2 immutable split ledger rows with batch_waste_weight_kg = 50.000'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.root_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND ce.event_type IN ('certificate_split', 'certificate_split_child_minted')
  ),
  3,
  '29. split_certificate logs 1 certificate_split parent event and 2 certificate_split_child_minted events'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.split_certificate(
        (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid,
        '[{"stone_variety":"Quartzito Serrado Branco","weight_kg":400,"area_m2":7.5,"thickness_mm":20}]'::jsonb,
        50,
        'Replay',
        'dddddddd-2222-4000-8000-000000000001'::uuid,
        10
      ) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'split_batch_id' = current_setting('pgtap4.split1')::jsonb->>'split_batch_id'
    FROM replay
  ),
  '30. replaying split_certificate with same idempotency_key returns idempotent_replay = true without duplicating children'
);

SELECT is(
  (SELECT count(*)::int FROM public.certificate_splits WHERE parent_certificate_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid),
  2,
  '31. idempotent split_certificate replay creates zero duplicate split rows'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000005'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '32. tightened initiate_transfer rejects partially_split parent certificate'
);

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid, '[{"stone_variety":"Serrada Excedente","weight_kg":220}]'::jsonb, 40, NULL, gen_random_uuid(), 10)$$,
  'P0001',
  NULL,
  '33. split_certificate rejects mass over-allocation exceeding remaining 250 kg capacity'
);

-- Unrelated Beneficiamento cannot see certificate_splits via RLS
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000008', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000008","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.certificate_splits WHERE root_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid),
  0,
  '34. unrelated Beneficiamento cannot view certificate_splits via RLS'
);

-- Trigger immutability on certificate_splits
RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.certificate_splits SET allocated_weight_kg = 1$$,
  '42501',
  'certificate_splits is strictly append-only',
  '35. trg_certificate_splits_immutable blocks UPDATE on certificate_splits'
);

SELECT throws_ok(
  $$DELETE FROM public.certificate_splits$$,
  '42501',
  'certificate_splits is strictly append-only',
  '36. trg_certificate_splits_immutable blocks DELETE on certificate_splits'
);

-- ============================================================================
-- 6. Sub-splitting (depth 2) & SPLIT-03 Manual Scrap Remainder Closeout
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap4.split_sub', public.split_certificate(
    (current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid,
    '[
      {"stone_variety":"Filete Serrado","weight_kg":150,"area_m2":2.8,"thickness_mm":20,"piece_count":28},
      {"stone_variety":"Caco Selecionado","weight_kg":120}
    ]'::jsonb,
    10,
    'Sub-desdobramento do caco',
    'dddddddd-3333-4000-8000-000000000001'::uuid,
    10
  )::text, true)$$,
  '37. Beneficiamento sub-splits 300 kg child 2 into 2 depth=2 grandchildren + 10 kg waste (20 kg remaining)'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.certificates c
    WHERE c.parent_id = (current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid
      AND c.root_id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid
      AND c.depth = 2
      AND c.origin_company_id = 'eeeeeeee-0000-4000-8000-000000000002'
  ),
  2,
  '38. grandchildren persist depth = 2 and materialized root_id pointing to origin Mineradora block'
);

SELECT throws_ok(
  $$SELECT public.close_certificate_remainder((current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid, 'abc ', gen_random_uuid())$$,
  '22023',
  NULL,
  '39. close_certificate_remainder rejects reason shorter than 5 trimmed characters'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap4.close_sub', public.close_certificate_remainder(
    (current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid,
    'Sobras de corte não comercializáveis',
    'dddddddd-3333-4000-8000-000000000002'::uuid
  )::text, true)$$,
  '40. Beneficiamento closes 20 kg scrap remainder on child 2 via close_certificate_remainder'
);

SELECT is(
  (
    SELECT c.status::text || ':' || c.waste_weight_kg::text || ':' || ((ce.metadata->>'closed_weight_kg')::numeric(12,3))::text
    FROM public.certificates c
    JOIN public.chain_events ce ON ce.certificate_id = c.id
    WHERE c.id = (current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid
      AND ce.event_type = 'certificate_remainder_closed'
  ),
  'split_exhausted:30.000:20.000',
  '41. close_certificate_remainder transitions child 2 to split_exhausted with 30.000 kg waste and logs event'
);

SELECT ok(
  (
    WITH replay AS (
      SELECT public.close_certificate_remainder(
        (current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid,
        'Sobras de corte não comercializáveis',
        'dddddddd-3333-4000-8000-000000000002'::uuid
      ) AS res
    )
    SELECT (res->>'idempotent_replay')::boolean = true
       AND res->>'status' = 'split_exhausted'
    FROM replay
  ),
  '42. replaying close_certificate_remainder returns idempotent_replay = true'
);

SELECT throws_ok(
  $$SELECT public.split_certificate((current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid, '[{"stone_variety":"Extra","weight_kg":5}]'::jsonb, 0, NULL, gen_random_uuid(), 10)$$,
  'P0001',
  NULL,
  '43. split_certificate rejects split_exhausted certificate'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000005'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '44. initiate_transfer rejects split_exhausted certificate'
);

-- ============================================================================
-- 7. CHAIN-04 Skip-Allowed Forward Routing & Backward Stage Blocking
-- ============================================================================

-- Path A: Child 1 Beneficiamento -> Distribuidora (skip Importadora) -> Loja
SELECT lives_ok(
  $$SELECT set_config('pgtap4.tx_c1_dist', public.initiate_transfer(
    (current_setting('pgtap4.split1')::jsonb->'children'->0->>'certificate_id')::uuid,
    'eeeeeeee-0000-4000-8000-000000000005'::uuid,
    'dddddddd-4444-4000-8000-000000000001'::uuid,
    'Venda direta nacional sem importadora'
  )::text, true)$$,
  '45. Beneficiamento skips Importadora and initiates transfer of active child 1 to Distribuidora'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000005', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000005","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap4.tx_c1_dist')::jsonb->>'transfer_id')::uuid, 'dddddddd-4444-4000-8000-000000000002'::uuid)$$,
  '46. Distribuidora confirms receipt of child 1'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap4.tx_c1_loja', public.initiate_transfer(
    (current_setting('pgtap4.split1')::jsonb->'children'->0->>'certificate_id')::uuid,
    'eeeeeeee-0000-4000-8000-000000000006'::uuid,
    'dddddddd-4444-4000-8000-000000000003'::uuid,
    NULL
  )::text, true)$$,
  '47. Distribuidora initiates transfer of child 1 to Loja'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000006', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000006","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap4.tx_c1_loja')::jsonb->>'transfer_id')::uuid, 'dddddddd-4444-4000-8000-000000000004'::uuid)$$,
  '48. Loja confirms receipt of child 1'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.split1')::jsonb->'children'->0->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000005'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '49. Loja cannot transfer certificate backward to Distribuidora'
);

-- Path B: Split remaining 250 kg on root -> automatic split_exhausted -> Beneficiamento -> Importadora -> Loja (skip Distribuidora)
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap4.split2', public.split_certificate(
    (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid,
    '[{"stone_variety":"Quartzito Exportação","weight_kg":200,"area_m2":3.8,"thickness_mm":20}]'::jsonb,
    50,
    'Fechamento integral do bloco',
    'dddddddd-5555-4000-8000-000000000001'::uuid,
    10
  )::text, true)$$,
  '50. full allocation of remaining 250 kg transitions root automatically to split_exhausted'
);

SELECT is(
  (SELECT status::text FROM public.certificates WHERE id = (current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid),
  'split_exhausted',
  '51. root block status is split_exhausted after 100% mass allocation'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap4.tx_c3_imp', public.initiate_transfer(
    (current_setting('pgtap4.split2')::jsonb->'children'->0->>'certificate_id')::uuid,
    'eeeeeeee-0000-4000-8000-000000000004'::uuid,
    'dddddddd-5555-4000-8000-000000000002'::uuid,
    NULL
  )::text, true)$$,
  '52. Beneficiamento initiates transfer of child 3 to Importadora'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap4.tx_c3_imp')::jsonb->>'transfer_id')::uuid, 'dddddddd-5555-4000-8000-000000000003'::uuid)$$,
  '53. Importadora confirms receipt of child 3'
);

SELECT throws_ok(
  $$SELECT public.initiate_transfer((current_setting('pgtap4.split2')::jsonb->'children'->0->>'certificate_id')::uuid, 'eeeeeeee-0000-4000-8000-000000000003'::uuid, gen_random_uuid(), NULL)$$,
  'P0001',
  NULL,
  '54. Importadora cannot transfer child 3 backward to Beneficiamento'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap4.tx_c3_loja', public.initiate_transfer(
    (current_setting('pgtap4.split2')::jsonb->'children'->0->>'certificate_id')::uuid,
    'eeeeeeee-0000-4000-8000-000000000006'::uuid,
    'dddddddd-5555-4000-8000-000000000004'::uuid,
    NULL
  )::text, true)$$,
  '55. Importadora skips Distribuidora and transfers child 3 directly to Loja'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000006', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000006","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap4.tx_c3_loja')::jsonb->>'transfer_id')::uuid, 'dddddddd-5555-4000-8000-000000000005'::uuid)$$,
  '56. Loja confirms receipt of child 3'
);

-- ============================================================================
-- 8. Bounded Recursive Lineage (get_certificate_lineage) & Sanitization
-- ============================================================================

SELECT throws_ok(
  $$SELECT public.get_certificate_lineage(NULL)$$,
  '22023',
  NULL,
  '57. get_certificate_lineage rejects NULL certificate_id'
);

SELECT throws_ok(
  $$SELECT public.get_certificate_lineage(gen_random_uuid())$$,
  'P0002',
  NULL,
  '58. get_certificate_lineage raises P0002 for nonexistent certificate'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000008', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000008","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.get_certificate_lineage((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid)$$,
  '42501',
  NULL,
  '59. unrelated company cannot inspect root certificate lineage'
);

SELECT throws_ok(
  $$SELECT public.get_certificate_lineage((current_setting('pgtap4.split_sub')::jsonb->'children'->0->>'certificate_id')::uuid)$$,
  '42501',
  NULL,
  '60. unrelated company cannot inspect grandchild certificate lineage'
);

-- Mineradora (origin) inspects depth=2 grandchild lineage
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  (
    WITH lin AS (
      SELECT public.get_certificate_lineage((current_setting('pgtap4.split_sub')::jsonb->'children'->0->>'certificate_id')::uuid) AS payload
    )
    SELECT payload ?& ARRAY['root', 'ancestors', 'target', 'direct_children', 'descendants', 'companies']
       AND payload->'root'->>'id' = current_setting('pgtap4.root_mint')::jsonb->>'certificate_id'
       AND jsonb_array_length(payload->'ancestors') = 2
       AND (payload->'ancestors'->0->>'depth')::int = 0
       AND (payload->'ancestors'->1->>'depth')::int = 1
       AND (payload->'target'->>'depth')::int = 2
       AND jsonb_array_length(payload->'direct_children') = 0
       AND jsonb_array_length(payload->'descendants') = 0
    FROM lin
  ),
  '61. Mineradora inspects depth=2 grandchild lineage with ordered ancestors [0,1], root, and exact keys'
);

-- Beneficiamento (issuer) inspects root lineage with full descendant tree and sanitized companies
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  (
    WITH lin AS (
      SELECT public.get_certificate_lineage((current_setting('pgtap4.root_mint')::jsonb->>'certificate_id')::uuid) AS payload
    )
    SELECT jsonb_array_length(payload->'ancestors') = 0
       AND jsonb_array_length(payload->'direct_children') = 3
       AND jsonb_array_length(payload->'descendants') = 5
       AND payload->'companies' ? 'eeeeeeee-0000-4000-8000-000000000002'
       AND payload->'companies' ? 'eeeeeeee-0000-4000-8000-000000000003'
       AND payload->'companies' ? 'eeeeeeee-0000-4000-8000-000000000006'
       AND NOT (payload->'companies'->'eeeeeeee-0000-4000-8000-000000000002' ? 'cnpj')
       AND NOT (payload->'target' ? 'claim_token_hash')
    FROM lin
  ),
  '62. Beneficiamento inspects root lineage showing 3 direct_children, 5 descendants, and sanitized companies without CNPJ or claim secrets'
);

-- Loja (current custodian of child 1) inspects child 1 lineage back to Mineradora root
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000006', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000006","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  (
    WITH lin AS (
      SELECT public.get_certificate_lineage((current_setting('pgtap4.split1')::jsonb->'children'->0->>'certificate_id')::uuid) AS payload
    )
    SELECT payload->'root'->>'id' = current_setting('pgtap4.root_mint')::jsonb->>'certificate_id'
       AND jsonb_array_length(payload->'ancestors') = 1
       AND payload->'target'->>'current_stage' = 'loja'
       AND payload->'companies'->'eeeeeeee-0000-4000-8000-000000000002'->>'trade_name' = 'Mineradora P4'
       AND payload->'companies'->'eeeeeeee-0000-4000-8000-000000000006'->>'trade_name' = 'Loja P4'
    FROM lin
  ),
  '63. Loja inspects delivered child 1 lineage back to Mineradora root with sanitized company display metadata'
);

-- Central Admin can inspect any certificate lineage
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT ok(
  (
    WITH lin AS (
      SELECT public.get_certificate_lineage((current_setting('pgtap4.split1')::jsonb->'children'->1->>'certificate_id')::uuid) AS payload
    )
    SELECT payload->'target'->>'status' = 'split_exhausted'
       AND jsonb_array_length(payload->'direct_children') = 2
    FROM lin
  ),
  '64. Central Admin inspects split_exhausted child 2 lineage'
);

SELECT * FROM finish();

ROLLBACK;
