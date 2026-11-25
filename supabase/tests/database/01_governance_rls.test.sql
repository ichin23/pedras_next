-- pgTAP RLS, Governance RPC, Immutability, and Damm Parity Security Suite
-- Execute locally via: npx supabase start && npx supabase test db

BEGIN;

SELECT plan(54);

-- ============================================================================
-- 1. is_valid_damm(text) parity against cdigit (10-digit, 12-digit, mutations)
-- ============================================================================

SELECT ok(
  public.is_valid_damm('1234567894'),
  '1. is_valid_damm accepts valid 10-digit code 1234567894'
);

SELECT ok(
  public.is_valid_damm('4829103751'),
  '2. is_valid_damm accepts valid 10-digit code 4829103751'
);

SELECT ok(
  public.is_valid_damm('123456789018'),
  '3. is_valid_damm accepts valid 12-digit code 123456789018'
);

SELECT ok(
  public.is_valid_damm('908172635400'),
  '4. is_valid_damm accepts valid 12-digit code 908172635400'
);

SELECT ok(
  NOT public.is_valid_damm(''),
  '5. is_valid_damm rejects empty string'
);

SELECT ok(
  NOT public.is_valid_damm('123456789A'),
  '6. is_valid_damm rejects non-numeric characters'
);

SELECT ok(
  NOT public.is_valid_damm('123-456-7894'),
  '7. is_valid_damm rejects formatted hyphens (digits-only contract)'
);

SELECT ok(
  public.is_valid_damm(NULL) IS NULL,
  '8. is_valid_damm is STRICT on NULL input'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM generate_series(1, 10) AS pos,
         generate_series(0, 9) AS dig
    WHERE dig::text <> substr('1234567894', pos, 1)
      AND public.is_valid_damm(overlay('1234567894' PLACING dig::text FROM pos FOR 1))
  ),
  '9. is_valid_damm rejects all 90 single-digit mutations of 10-digit code'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM generate_series(1, 9) AS pos
    WHERE substr('1234567894', pos, 1) <> substr('1234567894', pos + 1, 1)
      AND public.is_valid_damm(
        substr('1234567894', 1, pos - 1)
        || substr('1234567894', pos + 1, 1)
        || substr('1234567894', pos, 1)
        || substr('1234567894', pos + 2)
      )
  ),
  '10. is_valid_damm rejects all adjacent transpositions of 10-digit code'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM generate_series(1, 12) AS pos,
         generate_series(0, 9) AS dig
    WHERE dig::text <> substr('123456789018', pos, 1)
      AND public.is_valid_damm(overlay('123456789018' PLACING dig::text FROM pos FOR 1))
  ),
  '11. is_valid_damm rejects all 108 single-digit mutations of 12-digit code'
);

SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM generate_series(1, 11) AS pos
    WHERE substr('123456789018', pos, 1) <> substr('123456789018', pos + 1, 1)
      AND public.is_valid_damm(
        substr('123456789018', 1, pos - 1)
        || substr('123456789018', pos + 1, 1)
        || substr('123456789018', pos, 1)
        || substr('123456789018', pos + 2)
      )
  ),
  '12. is_valid_damm rejects all adjacent transpositions of 12-digit code'
);

-- ============================================================================
-- 2. anon role isolation (zero table access and zero RPC execution)
-- ============================================================================

SET LOCAL ROLE anon;

SELECT throws_ok(
  'SELECT count(*) FROM public.companies',
  '42501',
  NULL,
  '13. anon cannot SELECT from public.companies'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.company_members',
  '42501',
  NULL,
  '14. anon cannot SELECT from public.company_members'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.platform_admins',
  '42501',
  NULL,
  '15. anon cannot SELECT from public.platform_admins'
);

SELECT throws_ok(
  'SELECT count(*) FROM public.chain_events',
  '42501',
  NULL,
  '16. anon cannot SELECT from public.chain_events'
);

SELECT throws_ok(
  $$INSERT INTO public.companies (cnpj, legal_name, trade_name, desired_role, role, state_uf, municipality) VALUES ('33000167000101', 'Anon Co', 'Anon', 'mineradora', 'mineradora', 'MG', 'São Thomé')$$,
  '42501',
  NULL,
  '17. anon cannot INSERT into public.companies'
);

SELECT throws_ok(
  $$SELECT public.submit_company_onboarding('Anon Co', 'Anon', '33000167000101', 'MG', 'São Thomé', 'mineradora')$$,
  '42501',
  NULL,
  '18. anon cannot execute submit_company_onboarding'
);

SELECT throws_ok(
  $$SELECT public.admin_review_company('00000000-0000-4000-8000-000000000099'::uuid, 'approve', 'mineradora')$$,
  '42501',
  NULL,
  '19. anon cannot execute admin_review_company'
);

SELECT throws_ok(
  $$SELECT public.admin_set_company_suspension('00000000-0000-4000-8000-000000000099'::uuid, 'suspend', 'Motivo')$$,
  '42501',
  NULL,
  '20. anon cannot execute admin_set_company_suspension'
);

SELECT throws_ok(
  $$SELECT public.is_valid_damm('1234567894')$$,
  '42501',
  NULL,
  '21. anon cannot execute is_valid_damm directly'
);

RESET ROLE;

-- ============================================================================
-- Seed isolated pgTAP test users inside rolled-back transaction
-- ============================================================================

INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
VALUES
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaaaaaa-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'pgtap-admin@pedrasaothome.test',
    extensions.crypt('TestPass!2026', extensions.gen_salt('bf')),
    now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaaaaaa-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'pgtap-applicant@pedrasaothome.test',
    extensions.crypt('TestPass!2026', extensions.gen_salt('bf')),
    now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaaaaaa-0000-4000-8000-000000000003',
    'authenticated',
    'authenticated',
    'pgtap-other@pedrasaothome.test',
    extensions.crypt('TestPass!2026', extensions.gen_salt('bf')),
    now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'aaaaaaaa-0000-4000-8000-000000000004',
    'authenticated',
    'authenticated',
    'pgtap-reject@pedrasaothome.test',
    extensions.crypt('TestPass!2026', extensions.gen_salt('bf')),
    now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(), now()
  );

INSERT INTO public.platform_admins (user_id, is_active, granted_note)
VALUES ('aaaaaaaa-0000-4000-8000-000000000001', true, 'pgTAP test admin');

-- ============================================================================
-- 3. Onboarding & pending lock (GOV-01) + SELECT-only RLS enforcement
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.submit_company_onboarding('Pedra Teste Mineração Ltda', 'Pedra Teste', '33.000.167/0001-01', 'mg', 'São Thomé das Letras', 'mineradora', 'ANM-001')$$,
  '22. authenticated user can submit company onboarding via RPC'
);

SELECT is(
  public.current_approved_company_id(),
  NULL::uuid,
  '23. pending company user has NULL current_approved_company_id()'
);

SELECT is(
  (SELECT status::text FROM public.companies WHERE cnpj = '33000167000101'),
  'pending',
  '24. onboarded company is stored with normalized CNPJ and pending status'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events
    WHERE target_company_id = public.current_user_company_id()
      AND event_type = 'company_onboarding_submitted'
  ),
  1,
  '25. onboarding RPC writes company_onboarding_submitted event to chain_events'
);

SELECT throws_ok(
  $$INSERT INTO public.companies (cnpj, legal_name, trade_name, desired_role, role, state_uf, municipality) VALUES ('19131243000197', 'Direct Insert Co', 'Direct', 'mineradora', 'mineradora', 'MG', 'São Thomé')$$,
  '42501',
  NULL,
  '26. authenticated user cannot directly INSERT into public.companies'
);

SELECT throws_ok(
  $$UPDATE public.companies SET status = 'approved' WHERE cnpj = '33000167000101'$$,
  '42501',
  NULL,
  '27. authenticated user cannot directly UPDATE public.companies'
);

SELECT throws_ok(
  $$INSERT INTO public.platform_admins (user_id) VALUES ('aaaaaaaa-0000-4000-8000-000000000002')$$,
  '42501',
  NULL,
  '28. authenticated user cannot self-promote into public.platform_admins'
);

SELECT throws_ok(
  $$DELETE FROM public.chain_events WHERE event_scope = 'company'$$,
  '42501',
  NULL,
  '29. authenticated user cannot DELETE from public.chain_events'
);

-- ============================================================================
-- 4. Non-admin denial & cross-tenant isolation (GOV-03)
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000003', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT count(*)::int FROM public.companies WHERE cnpj = '33000167000101'),
  0,
  '30. unrelated authenticated user cannot read another company via RLS'
);

SELECT throws_ok(
  $$SELECT public.admin_review_company('00000000-0000-4000-8000-000000000099'::uuid, 'approve', 'mineradora')$$,
  '42501',
  'platform admin privileges required',
  '31. non-admin authenticated user cannot invoke admin_review_company'
);

SELECT throws_ok(
  $$SELECT public.admin_set_company_suspension('00000000-0000-4000-8000-000000000099'::uuid, 'suspend', 'Sem permissão')$$,
  '42501',
  'platform admin privileges required',
  '32. non-admin authenticated user cannot invoke admin_set_company_suspension'
);

-- ============================================================================
-- 5. Admin review, mandatory reject reason & immutable approved role (GOV-03)
-- ============================================================================

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000004', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.submit_company_onboarding('Rejeitada Teste Ltda', 'Rejeitada Teste', '90400888000142', 'SP', 'Campinas', 'loja')$$,
  '33. second company applicant can submit pending request for rejection test'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.admin_review_company((SELECT id FROM public.companies WHERE cnpj = '90400888000142'), 'reject', NULL, '   ')$$,
  '22023',
  'rejection reason is required',
  '34. Central Admin cannot reject a company with blank justification reason'
);

SELECT lives_ok(
  $$SELECT public.admin_review_company((SELECT id FROM public.companies WHERE cnpj = '90400888000142'), 'reject', NULL, 'Documentação ANM ausente')$$,
  '35. Central Admin can reject pending company with non-empty reason'
);

SELECT is(
  (SELECT status::text || ':' || rejection_reason FROM public.companies WHERE cnpj = '90400888000142'),
  'rejected:Documentação ANM ausente',
  '36. rejected company persists status and rejection_reason'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events
    WHERE target_company_id = (SELECT id FROM public.companies WHERE cnpj = '90400888000142')
      AND event_type = 'company_rejected'
  ),
  1,
  '37. rejection appends company_rejected record to chain_events'
);

SELECT lives_ok(
  $$SELECT public.admin_review_company((SELECT id FROM public.companies WHERE cnpj = '33000167000101'), 'approve', 'beneficiamento', NULL)$$,
  '38. Central Admin approves pending company assigning authoritative chain role'
);

SELECT is(
  (SELECT status::text || ':' || role::text FROM public.companies WHERE cnpj = '33000167000101'),
  'approved:beneficiamento',
  '39. approved company reflects assigned immutable role'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events
    WHERE target_company_id = (SELECT id FROM public.companies WHERE cnpj = '33000167000101')
      AND event_type = 'company_approved'
  ),
  1,
  '40. approval appends company_approved record to chain_events'
);

RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.companies SET role = 'loja' WHERE cnpj = '33000167000101'$$,
  '42501',
  'company role is immutable after approval',
  '41. approved company role is immutable via trigger even for privileged writes'
);

-- ============================================================================
-- 6. Live suspension & reactivation (GOV-04)
-- ============================================================================

SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  public.current_approved_company_id(),
  public.current_user_company_id(),
  '42. approved company user resolves current_approved_company_id()'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT throws_ok(
  $$SELECT public.admin_set_company_suspension((SELECT id FROM public.companies WHERE cnpj = '33000167000101'), 'suspend', '')$$,
  '22023',
  'suspension reason is required',
  '43. Central Admin cannot suspend an approved company without a reason'
);

SELECT lives_ok(
  $$SELECT public.admin_set_company_suspension((SELECT id FROM public.companies WHERE cnpj = '33000167000101'), 'suspend', 'Irregularidade fiscal detectada')$$,
  '44. Central Admin can suspend an approved company with mandatory reason'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  public.current_approved_company_id(),
  NULL::uuid,
  '45. suspended company user immediately gets NULL current_approved_company_id() without JWT refresh'
);

SELECT is(
  (SELECT status::text || ':' || suspension_reason FROM public.companies WHERE cnpj = '33000167000101'),
  'suspended:Irregularidade fiscal detectada',
  '46. suspended company user still reads own suspension_reason via SELECT RLS'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok(
  $$SELECT public.admin_set_company_suspension((SELECT id FROM public.companies WHERE cnpj = '33000167000101'), 'reactivate', 'Pendência regularizada')$$,
  '47. Central Admin can reactivate suspended company preserving immutable role'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT is(
  public.current_approved_company_id(),
  public.current_user_company_id(),
  '48. reactivated company immediately regains current_approved_company_id()'
);

SELECT is(
  (
    SELECT count(*)::int
    FROM public.chain_events
    WHERE target_company_id = public.current_user_company_id()
      AND event_type IN ('company_suspended', 'company_reactivated')
  ),
  2,
  '49. suspension and reactivation both log immutable events to chain_events'
);

-- ============================================================================
-- 7. Immutable chain_events ledger & target integrity checks (GOV-06)
-- ============================================================================

RESET ROLE;

SELECT throws_ok(
  $$UPDATE public.chain_events SET event_type = 'tampered' WHERE event_scope = 'company'$$,
  '42501',
  'chain_events is strictly append-only',
  '50. chain_events rejects UPDATE via prevent_chain_event_mutation trigger'
);

SELECT throws_ok(
  $$DELETE FROM public.chain_events WHERE event_scope = 'company'$$,
  '42501',
  'chain_events is strictly append-only',
  '51. chain_events rejects DELETE via prevent_chain_event_mutation trigger'
);

SELECT throws_ok(
  $$TRUNCATE public.chain_events$$,
  '42501',
  'chain_events is strictly append-only',
  '52. chain_events rejects TRUNCATE via prevent_chain_event_mutation trigger'
);

SELECT throws_ok(
  $$INSERT INTO public.chain_events (event_scope, target_company_id, certificate_id, root_id, event_type) VALUES ('company', (SELECT id FROM public.companies WHERE cnpj = '33000167000101'), gen_random_uuid(), NULL, 'bad_scope')$$,
  '23514',
  NULL,
  '53. chk_chain_events_target_integrity rejects company event with certificate_id'
);

SELECT throws_ok(
  $$INSERT INTO public.chain_events (event_scope, target_company_id, certificate_id, root_id, event_type) VALUES ('certificate', NULL, gen_random_uuid(), NULL, 'bad_cert')$$,
  '23514',
  NULL,
  '54. chk_chain_events_target_integrity rejects certificate event missing root_id'
);

SELECT * FROM finish();

ROLLBACK;
