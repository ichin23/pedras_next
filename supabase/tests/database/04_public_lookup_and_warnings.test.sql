-- pgTAP Public Provenance Lookup, Skipped Domestic Stages & Retroactive Warnings Suite
-- Execute locally via: npx supabase start && npx supabase test db

BEGIN;

SELECT plan(32);

-- ============================================================================
-- 1. anon role isolation (zero access to lookup_certificate_public & warning RPC)
-- ============================================================================

SET LOCAL ROLE anon;

SELECT throws_ok(
  $$SELECT public.admin_set_suspension_warning(gen_random_uuid(), true, 'Alerta público de teste')$$,
  '42501',
  NULL,
  '1. anon cannot execute admin_set_suspension_warning'
);

SELECT throws_ok(
  $$SELECT public.lookup_certificate_public('1234567894')$$,
  '42501',
  NULL,
  '2. anon cannot execute lookup_certificate_public directly'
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
  ('00000000-0000-0000-0000-000000000000', 'f1111111-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap5-admin@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap5-min@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap5-benef@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pgtap5-dist@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pgtap5-loja@pedrasaothome.test', extensions.crypt('TestPass!2026', extensions.gen_salt('bf')), now(), '', '', '', '', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.platform_admins (user_id, is_active, granted_note)
VALUES ('f1111111-0000-4000-8000-000000000001', true, 'pgTAP Phase 5 admin');

INSERT INTO public.companies (
  id, cnpj, legal_name, trade_name, desired_role, role, status,
  state_uf, municipality, quarry_registry, reviewed_at, reviewed_by, approved_at, approved_by
)
VALUES
  ('f2222222-0000-4000-8000-000000000002', '80000001000109', 'Mineradora Phase5 pgTAP Ltda', 'Mineradora P5', 'mineradora', 'mineradora', 'approved', 'MG', 'São Thomé das Letras', 'ANM-P5-01', now(), 'f1111111-0000-4000-8000-000000000001', now(), 'f1111111-0000-4000-8000-000000000001'),
  ('f2222222-0000-4000-8000-000000000003', '80000002000107', 'Beneficiamento Phase5 pgTAP Ltda', 'Beneficiamento P5', 'beneficiamento', 'beneficiamento', 'approved', 'MG', 'São Thomé das Letras', NULL, now(), 'f1111111-0000-4000-8000-000000000001', now(), 'f1111111-0000-4000-8000-000000000001'),
  ('f2222222-0000-4000-8000-000000000004', '80000003000105', 'Distribuidora Phase5 pgTAP Ltda', 'Distribuidora P5', 'distribuidora', 'distribuidora', 'approved', 'MG', 'Belo Horizonte', NULL, now(), 'f1111111-0000-4000-8000-000000000001', now(), 'f1111111-0000-4000-8000-000000000001'),
  ('f2222222-0000-4000-8000-000000000005', '80000004000103', 'Loja Phase5 pgTAP Ltda', 'Loja P5', 'loja', 'loja', 'approved', 'SP', 'São Paulo', NULL, now(), 'f1111111-0000-4000-8000-000000000001', now(), 'f1111111-0000-4000-8000-000000000001');

INSERT INTO public.company_members (company_id, user_id, member_role, is_active)
VALUES
  ('f2222222-0000-4000-8000-000000000002', 'f1111111-0000-4000-8000-000000000002', 'owner', true),
  ('f2222222-0000-4000-8000-000000000003', 'f1111111-0000-4000-8000-000000000003', 'owner', true),
  ('f2222222-0000-4000-8000-000000000004', 'f1111111-0000-4000-8000-000000000004', 'owner', true),
  ('f2222222-0000-4000-8000-000000000005', 'f1111111-0000-4000-8000-000000000005', 'owner', true);

-- ============================================================================
-- 2. authenticated isolation on lookup_certificate_public & GOV-05 guards
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.lookup_certificate_public('1234567894')$$,
  '42501',
  NULL,
  '3. authenticated company user cannot execute lookup_certificate_public directly'
);

SELECT throws_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, true, 'Nota inválida por não admin')$$,
  '42501',
  NULL,
  '4. non-admin authenticated user cannot execute admin_set_suspension_warning'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.lookup_certificate_public('1234567894')$$,
  '42501',
  NULL,
  '5. even platform_admin authenticated role cannot execute service_role-only lookup_certificate_public directly'
);

SELECT throws_ok(
  $$SELECT public.admin_set_suspension_warning(gen_random_uuid(), true, 'Empresa inexistente no cadastro')$$,
  'P0002',
  NULL,
  '6. admin_set_suspension_warning raises P0002 for missing company'
);

SELECT throws_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, true, 'Tentativa em empresa ativa')$$,
  'P0001',
  NULL,
  '7. admin_set_suspension_warning rejects enabling warning on approved company'
);

-- ============================================================================
-- 3. Build multi-hop chain: Mineradora -> Beneficiamento -> split -> child1 -> Loja & child2 -> Distribuidora
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT set_config('pgtap5.root', public.mint_origin_certificate('Quartzito São Thomé Bruto', 'Frente Norte P5', 1000, NULL, '180x110x90', NULL, 'f5555555-0000-4000-8000-000000000001'::uuid, 10)::text, true)$$,
  '8. Mineradora mints root block for Phase 5 verification chain'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap5.tx_root', public.initiate_transfer((current_setting('pgtap5.root')::jsonb->>'certificate_id')::uuid, 'f2222222-0000-4000-8000-000000000003'::uuid, 'f5555555-0000-4000-8000-000000000002'::uuid, NULL)::text, true)$$,
  '9. Mineradora initiates first-hop transfer to Beneficiamento'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap5.tx_root')::jsonb->>'transfer_id')::uuid, 'f5555555-0000-4000-8000-000000000003'::uuid)$$,
  '10. Beneficiamento confirms receipt of root block'
);

SELECT lives_ok(
  $$SELECT set_config('pgtap5.split', public.split_certificate(
    (current_setting('pgtap5.root')::jsonb->>'certificate_id')::uuid,
    '[
      {"stone_variety":"Quartzito Serrado Direto","weight_kg":400,"area_m2":7.5,"thickness_mm":20,"piece_count":15},
      {"stone_variety":"Filete São Thomé","weight_kg":350,"area_m2":6.5,"thickness_mm":20,"piece_count":20}
    ]'::jsonb,
    50,
    'Corte para testes Phase 5',
    'f5555555-0000-4000-8000-000000000004'::uuid,
    10
  )::text, true)$$,
  '11. Beneficiamento splits root block into child 1 and child 2'
);

-- Child 1: Beneficiamento -> Loja (skips Importadora & Distribuidora)
SELECT lives_ok(
  $$SELECT set_config('pgtap5.tx_c1', public.initiate_transfer(
    (current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_id')::uuid,
    'f2222222-0000-4000-8000-000000000005'::uuid,
    'f5555555-0000-4000-8000-000000000005'::uuid,
    'Venda direta nacional para loja'
  )::text, true)$$,
  '12. Beneficiamento initiates direct transfer of child 1 to Loja'
);

-- Child 2: Beneficiamento -> Distribuidora (skips Importadora)
SELECT lives_ok(
  $$SELECT set_config('pgtap5.tx_c2', public.initiate_transfer(
    (current_setting('pgtap5.split')::jsonb->'children'->1->>'certificate_id')::uuid,
    'f2222222-0000-4000-8000-000000000004'::uuid,
    'f5555555-0000-4000-8000-000000000006'::uuid,
    'Envio para distribuidora regional'
  )::text, true)$$,
  '13. Beneficiamento initiates transfer of child 2 to Distribuidora'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000005', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000005","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap5.tx_c1')::jsonb->>'transfer_id')::uuid, 'f5555555-0000-4000-8000-000000000007'::uuid)$$,
  '14. Loja confirms receipt of child 1'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.confirm_transfer((current_setting('pgtap5.tx_c2')::jsonb->>'transfer_id')::uuid, 'f5555555-0000-4000-8000-000000000008'::uuid)$$,
  '15. Distribuidora confirms receipt of child 2'
);

-- ============================================================================
-- 4. GOV-05 Suspension & Warning Toggle + Historical Immutability
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.admin_set_company_suspension('f2222222-0000-4000-8000-000000000002'::uuid, 'suspend', 'Auditoria extraordinária na frente norte')$$,
  '16. Central Admin suspends Mineradora P5'
);

SELECT throws_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, true, '  abc ')$$,
  '22023',
  NULL,
  '17. admin_set_suspension_warning rejects note shorter than 5 trimmed chars'
);

SELECT set_config(
  'pgtap5.hist_events_before',
  (SELECT count(*)::text FROM public.chain_events WHERE target_company_id = 'f2222222-0000-4000-8000-000000000002'::uuid OR root_id = (current_setting('pgtap5.root')::jsonb->>'certificate_id')::uuid),
  true
);

SELECT lives_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, true, 'Suspeita de lote irregular na frente norte')$$,
  '18. Central Admin enables retroactive warning on suspended Mineradora P5'
);

SELECT is(
  (
    SELECT c.public_suspension_warning::text || ':' || c.public_suspension_warning_note
    FROM public.companies c
    WHERE c.id = 'f2222222-0000-4000-8000-000000000002'::uuid
  ),
  'true:Suspeita de lote irregular na frente norte',
  '19. companies persists public_suspension_warning = true and trimmed note'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.target_company_id = 'f2222222-0000-4000-8000-000000000002'::uuid
      AND ce.event_type = 'company_suspension_warning_enabled'
      AND ce.metadata->>'note' = 'Suspeita de lote irregular na frente norte'
  ),
  1,
  '20. admin_set_suspension_warning appends immutable company_suspension_warning_enabled event'
);

-- ============================================================================
-- 5. service_role lookup_certificate_public behavior, sanitization, skipped stages & GOV-05 warnings
-- ============================================================================

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT ok(
  (
    WITH r AS (SELECT public.lookup_certificate_public('123') AS p)
    SELECT (p->>'found')::boolean = false AND p->>'reason' = 'invalid_code'
    FROM r
  ),
  '21. lookup_certificate_public rejects short code as invalid_code'
);

SELECT ok(
  (
    WITH r AS (SELECT public.lookup_certificate_public('0000000009') AS p)
    SELECT (p->>'found')::boolean = false AND p->>'reason' = 'invalid_code'
    FROM r
  ),
  '22. lookup_certificate_public rejects invalid Damm check digit as invalid_code'
);

SELECT ok(
  (
    WITH r AS (SELECT public.lookup_certificate_public('0000000000') AS p)
    SELECT (p->>'found')::boolean = false AND p->>'reason' = 'not_found'
    FROM r
  ),
  '23. lookup_certificate_public returns not_found for valid Damm code absent from database'
);

SELECT ok(
  (
    WITH r AS (
      SELECT public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_code') AS p
    )
    SELECT (p->>'found')::boolean = true
       AND p->'origin_company'->>'trade_name' = 'Mineradora P5'
       AND p->'current_custodian'->>'trade_name' = 'Loja P5'
       AND jsonb_array_length(p->'ancestors') = 1
       AND p->'skipped_stages' = '["importadora","distribuidora"]'::jsonb
       AND (p->>'is_direct_domestic_sale')::boolean = true
       AND NOT (p->'origin_company' ? 'cnpj')
       AND NOT (p->'origin_company' ? 'legal_name')
       AND NOT (p->'certificate' ? 'claim_token_hash')
       AND NOT (p->'certificate' ? 'evidence_photo_path')
       AND NOT (p::text LIKE '%pgtap5-min@pedrasaothome.test%')
    FROM r
  ),
  '24. child 1 lookup returns sanitized provenance, 1 ancestor, and skipped_stages [importadora, distribuidora]'
);

SELECT ok(
  (
    WITH r AS (
      SELECT public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_code') AS p
    )
    SELECT jsonb_array_length(p->'retroactive_warnings') = 1
       AND p->'retroactive_warnings'->0->>'trade_name' = 'Mineradora P5'
       AND p->'retroactive_warnings'->0->>'warning_note' = 'Suspeita de lote irregular na frente norte'
    FROM r
  ),
  '25. active un-delivered child 1 surfaces retroactive suspension warning from suspended Mineradora P5'
);

SELECT ok(
  (
    WITH r AS (
      SELECT public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->1->>'certificate_code') AS p
    )
    SELECT (p->>'found')::boolean = true
       AND p->'skipped_stages' = '["importadora"]'::jsonb
       AND (p->>'is_direct_domestic_sale')::boolean = true
       AND jsonb_array_length(p->'retroactive_warnings') = 1
    FROM r
  ),
  '26. child 2 lookup returns skipped_stages [importadora] and active warning'
);

-- Disable warning and verify historical audit preserved while retroactive_warnings clears
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, false, 'Auditoria finalizada')$$,
  '27. Central Admin disables retroactive warning with audit note'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events ce
    WHERE ce.target_company_id = 'f2222222-0000-4000-8000-000000000002'::uuid
      AND ce.event_type IN ('company_suspension_warning_enabled', 'company_suspension_warning_disabled')
  ),
  2,
  '28. disabling warning appends company_suspension_warning_disabled while preserving prior enabled history row'
);

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT is(
  jsonb_array_length(public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_code')->'retroactive_warnings'),
  0,
  '29. disabling warning clears retroactive_warnings on child 1'
);

-- Re-enable warning, mark child 1 claimed -> claimed suppresses warning while child 2 retains warning
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.admin_set_suspension_warning('f2222222-0000-4000-8000-000000000002'::uuid, true, 'Alerta reativado durante inspeção')$$,
  '30. Central Admin re-enables retroactive warning'
);

RESET ROLE;
UPDATE public.certificates
SET status = 'claimed'
WHERE id = (current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_id')::uuid;

SET LOCAL ROLE service_role;

SELECT ok(
  jsonb_array_length(public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->0->>'certificate_code')->'retroactive_warnings') = 0
  AND jsonb_array_length(public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->1->>'certificate_code')->'retroactive_warnings') = 1,
  '31. claimed child 1 suppresses retroactive_warnings while un-delivered child 2 still surfaces it'
);

-- Reactivate Mineradora -> immediately removes warnings on un-delivered child 2 via co.status = suspended guard
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'f1111111-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"f1111111-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT public.admin_set_company_suspension('f2222222-0000-4000-8000-000000000002'::uuid, 'reactivate', 'Documentação regularizada');

RESET ROLE;
SET LOCAL ROLE service_role;

SELECT is(
  jsonb_array_length(public.lookup_certificate_public(current_setting('pgtap5.split')::jsonb->'children'->1->>'certificate_code')->'retroactive_warnings'),
  0,
  '32. reactivating suspended company immediately removes retroactive_warnings from un-delivered child 2'
);

SELECT * FROM finish();

ROLLBACK;
