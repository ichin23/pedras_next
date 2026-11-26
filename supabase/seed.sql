-- Idempotent development seed for local Supabase CLI (`supabase db reset`).
-- Bootstraps Central Admin via platform_admins (zero self-signup admin RPC) and sample companies.
-- Default dev password for all seeded local users: PedraDev!2026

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
    '00000000-0000-4000-8000-000000000001',
    'authenticated',
    'authenticated',
    'admin@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Autoridade Certificadora Central"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-000000000002',
    'authenticated',
    'authenticated',
    'mineradora@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Mineradora Serra Branca"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-000000000003',
    'authenticated',
    'authenticated',
    'beneficiamento@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Serraria Quartzito Sul"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-000000000004',
    'authenticated',
    'authenticated',
    'loja.pendente@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Pedras Mineiras Comércio"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-000000000005',
    'authenticated',
    'authenticated',
    'distribuidora@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Distribuidora Pedra Real"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-4000-8000-000000000006',
    'authenticated',
    'authenticated',
    'loja@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Loja São Thomé Revestimentos"}'::jsonb,
    now(),
    now()
  ),
  (
    '00000000-0000-4000-8000-000000000000',
    '00000000-0000-4000-8000-000000000007',
    'authenticated',
    'authenticated',
    'importadora@pedrasaothome.local',
    extensions.crypt('PedraDev!2026', extensions.gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Importadora Atlântico Pedras"}'::jsonb,
    now(),
    now()
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  last_sign_in_at,
  created_at,
  updated_at
)
VALUES
  (
    '20000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000001',
    '{"sub":"00000000-0000-4000-8000-000000000001","email":"admin@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    '{"sub":"00000000-0000-4000-8000-000000000002","email":"mineradora@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000003',
    '{"sub":"00000000-0000-4000-8000-000000000003","email":"beneficiamento@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-000000000004',
    '{"sub":"00000000-0000-4000-8000-000000000004","email":"loja.pendente@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-000000000005',
    '{"sub":"00000000-0000-4000-8000-000000000005","email":"distribuidora@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-000000000006',
    '{"sub":"00000000-0000-4000-8000-000000000006","email":"loja@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000007',
    '00000000-0000-4000-8000-000000000007',
    '00000000-0000-4000-8000-000000000007',
    '{"sub":"00000000-0000-4000-8000-000000000007","email":"importadora@pedrasaothome.local","email_verified":true}'::jsonb,
    'email',
    now(),
    now(),
    now()
  )
ON CONFLICT DO NOTHING;

INSERT INTO public.platform_admins (
  user_id,
  is_active,
  granted_note
)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  true,
  'Dev Central Admin bootstrap'
)
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.companies (
  id,
  cnpj,
  legal_name,
  trade_name,
  desired_role,
  role,
  status,
  state_uf,
  municipality,
  quarry_registry,
  reviewed_at,
  reviewed_by,
  approved_at,
  approved_by
)
VALUES
  (
    '10000000-0000-4000-8000-000000000002',
    '11222333000181',
    'Mineradora Serra Branca de São Thomé Ltda',
    'Mineradora Serra Branca',
    'mineradora',
    'mineradora',
    'approved',
    'MG',
    'São Thomé das Letras',
    'ANM-MG-830.114/2021',
    now(),
    '00000000-0000-4000-8000-000000000001',
    now(),
    '00000000-0000-4000-8000-000000000001'
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '12345678000195',
    'Serraria e Beneficiamento Quartzito Sul Ltda',
    'Quartzito Sul Beneficiamento',
    'beneficiamento',
    'beneficiamento',
    'approved',
    'MG',
    'São Thomé das Letras',
    NULL,
    now(),
    '00000000-0000-4000-8000-000000000001',
    now(),
    '00000000-0000-4000-8000-000000000001'
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    '45997418000153',
    'Pedras Mineiras Comércio de Revestimentos Ltda',
    'Pedras Mineiras Loja',
    'loja',
    'loja',
    'pending',
    'SP',
    'Campinas',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    '33000167000101',
    'Distribuidora Pedra Real de Revestimentos Ltda',
    'Distribuidora Pedra Real',
    'distribuidora',
    'distribuidora',
    'approved',
    'MG',
    'Belo Horizonte',
    NULL,
    now(),
    '00000000-0000-4000-8000-000000000001',
    now(),
    '00000000-0000-4000-8000-000000000001'
  ),
  (
    '10000000-0000-4000-8000-000000000006',
    '19131243000197',
    'Loja São Thomé Revestimentos Naturais Ltda',
    'Loja São Thomé Revestimentos',
    'loja',
    'loja',
    'approved',
    'SP',
    'São Paulo',
    NULL,
    now(),
    '00000000-0000-4000-8000-000000000001',
    now(),
    '00000000-0000-4000-8000-000000000001'
  ),
  (
    '10000000-0000-4000-8000-000000000007',
    '27865757000102',
    'Importadora Atlântico Pedras Naturais Ltda',
    'Importadora Atlântico Pedras',
    'importadora',
    'importadora',
    'approved',
    'ES',
    'Vitória',
    NULL,
    now(),
    '00000000-0000-4000-8000-000000000001',
    now(),
    '00000000-0000-4000-8000-000000000001'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.company_members (
  company_id,
  user_id,
  member_role,
  is_active
)
VALUES
  (
    '10000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    'owner',
    true
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '00000000-0000-4000-8000-000000000003',
    'owner',
    true
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    '00000000-0000-4000-8000-000000000004',
    'owner',
    true
  ),
  (
    '10000000-0000-4000-8000-000000000005',
    '00000000-0000-4000-8000-000000000005',
    'owner',
    true
  ),
  (
    '10000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-000000000006',
    'owner',
    true
  ),
  (
    '10000000-0000-4000-8000-000000000007',
    '00000000-0000-4000-8000-000000000007',
    'owner',
    true
  )
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000002',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000002',
  '{"cnpj":"11222333000181","desired_role":"mineradora","state_uf":"MG","municipality":"São Thomé das Letras"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000002'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000002',
  'company_approved',
  '00000000-0000-4000-8000-000000000001',
  '{"desired_role":"mineradora","assigned_role":"mineradora"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000002'
    AND ce.event_type = 'company_approved'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000003',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000003',
  '{"cnpj":"12345678000195","desired_role":"beneficiamento","state_uf":"MG","municipality":"São Thomé das Letras"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000003'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000003',
  'company_approved',
  '00000000-0000-4000-8000-000000000001',
  '{"desired_role":"beneficiamento","assigned_role":"beneficiamento"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000003'
    AND ce.event_type = 'company_approved'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000004',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000004',
  '10000000-0000-4000-8000-000000000004',
  '{"cnpj":"45997418000153","desired_role":"loja","state_uf":"SP","municipality":"Campinas"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000004'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000005',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000005',
  '{"cnpj":"33000167000101","desired_role":"distribuidora","state_uf":"MG","municipality":"Belo Horizonte"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000005'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000005',
  'company_approved',
  '00000000-0000-4000-8000-000000000001',
  '{"desired_role":"distribuidora","assigned_role":"distribuidora"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000005'
    AND ce.event_type = 'company_approved'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000006',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000006',
  '10000000-0000-4000-8000-000000000006',
  '{"cnpj":"19131243000197","desired_role":"loja","state_uf":"SP","municipality":"São Paulo"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000006'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000006',
  'company_approved',
  '00000000-0000-4000-8000-000000000001',
  '{"desired_role":"loja","assigned_role":"loja"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000006'
    AND ce.event_type = 'company_approved'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  actor_company_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000007',
  'company_onboarding_submitted',
  '00000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000007',
  '{"cnpj":"27865757000102","desired_role":"importadora","state_uf":"ES","municipality":"Vitória"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000007'
    AND ce.event_type = 'company_onboarding_submitted'
);

INSERT INTO public.chain_events (
  event_scope,
  target_company_id,
  event_type,
  actor_user_id,
  metadata
)
SELECT
  'company',
  '10000000-0000-4000-8000-000000000007',
  'company_approved',
  '00000000-0000-4000-8000-000000000001',
  '{"desired_role":"importadora","assigned_role":"importadora"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1
  FROM public.chain_events ce
  WHERE ce.event_scope = 'company'
    AND ce.target_company_id = '10000000-0000-4000-8000-000000000007'
    AND ce.event_type = 'company_approved'
);
