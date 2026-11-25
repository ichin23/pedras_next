-- Phase 2 Migration 0004: SECURITY DEFINER Governance RPCs (Onboarding, Review, Suspension)

CREATE OR REPLACE FUNCTION public.submit_company_onboarding(
  p_legal_name text,
  p_trade_name text,
  p_cnpj text,
  p_state_uf text,
  p_municipality text,
  p_desired_role public.company_role,
  p_quarry_registry text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_cnpj text;
  v_legal_name text;
  v_trade_name text;
  v_state_uf text;
  v_municipality text;
  v_quarry_registry text;
  v_company_id uuid;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'platform administrators cannot onboard a company' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.company_members cm
    WHERE cm.user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'user already belongs to a company' USING ERRCODE = 'P0001';
  END IF;

  v_cnpj := regexp_replace(coalesce(p_cnpj, ''), '[^0-9]', '', 'g');
  IF v_cnpj !~ '^[0-9]{14}$' THEN
    RAISE EXCEPTION 'cnpj must contain exactly 14 digits' USING ERRCODE = '22023';
  END IF;

  v_legal_name := btrim(coalesce(p_legal_name, ''));
  IF char_length(v_legal_name) < 2 THEN
    RAISE EXCEPTION 'legal_name must contain at least 2 characters' USING ERRCODE = '22023';
  END IF;

  v_trade_name := btrim(coalesce(p_trade_name, ''));
  IF char_length(v_trade_name) < 2 THEN
    RAISE EXCEPTION 'trade_name must contain at least 2 characters' USING ERRCODE = '22023';
  END IF;

  v_state_uf := upper(btrim(coalesce(p_state_uf, '')));
  IF v_state_uf !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'state_uf must be a 2-letter uppercase UF code' USING ERRCODE = '22023';
  END IF;

  v_municipality := btrim(coalesce(p_municipality, ''));
  IF char_length(v_municipality) < 2 THEN
    RAISE EXCEPTION 'municipality must contain at least 2 characters' USING ERRCODE = '22023';
  END IF;

  IF p_desired_role IS NULL THEN
    RAISE EXCEPTION 'desired_role is required' USING ERRCODE = '22023';
  END IF;

  v_quarry_registry := NULLIF(btrim(coalesce(p_quarry_registry, '')), '');

  INSERT INTO public.companies (
    cnpj,
    legal_name,
    trade_name,
    desired_role,
    role,
    status,
    state_uf,
    municipality,
    quarry_registry
  )
  VALUES (
    v_cnpj,
    v_legal_name,
    v_trade_name,
    p_desired_role,
    p_desired_role,
    'pending',
    v_state_uf,
    v_municipality,
    v_quarry_registry
  )
  RETURNING id INTO v_company_id;

  INSERT INTO public.company_members (
    company_id,
    user_id,
    member_role
  )
  VALUES (
    v_company_id,
    v_uid,
    'owner'
  );

  INSERT INTO public.chain_events (
    event_scope,
    target_company_id,
    event_type,
    actor_user_id,
    actor_company_id,
    metadata
  )
  VALUES (
    'company',
    v_company_id,
    'company_onboarding_submitted',
    v_uid,
    v_company_id,
    jsonb_build_object(
      'cnpj', v_cnpj,
      'desired_role', p_desired_role::text,
      'state_uf', v_state_uf,
      'municipality', v_municipality
    )
  );

  RETURN jsonb_build_object(
    'company_id', v_company_id,
    'status', 'pending',
    'desired_role', p_desired_role::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_company(
  p_company_id uuid,
  p_decision text,
  p_assigned_role public.company_role DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_reason text;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL OR NOT (SELECT public.is_platform_admin()) THEN
    RAISE EXCEPTION 'platform admin privileges required' USING ERRCODE = '42501';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') OR p_decision IS NULL THEN
    RAISE EXCEPTION 'decision must be approve or reject' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_company
  FROM public.companies c
  WHERE c.id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'company not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_company.status <> 'pending' THEN
    RAISE EXCEPTION 'company is not pending review' USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'approve' THEN
    IF p_assigned_role IS NULL THEN
      RAISE EXCEPTION 'assigned_role is required when approving a company' USING ERRCODE = '22023';
    END IF;

    UPDATE public.companies
    SET
      status = 'approved',
      role = p_assigned_role,
      approved_at = now(),
      approved_by = v_uid,
      reviewed_at = now(),
      reviewed_by = v_uid,
      rejection_reason = NULL
    WHERE id = p_company_id;

    INSERT INTO public.chain_events (
      event_scope,
      target_company_id,
      event_type,
      actor_user_id,
      metadata
    )
    VALUES (
      'company',
      p_company_id,
      'company_approved',
      v_uid,
      jsonb_build_object(
        'desired_role', v_company.desired_role::text,
        'assigned_role', p_assigned_role::text
      )
    );

    RETURN jsonb_build_object(
      'company_id', p_company_id,
      'status', 'approved',
      'role', p_assigned_role::text
    );
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF char_length(v_reason) = 0 THEN
    RAISE EXCEPTION 'rejection reason is required' USING ERRCODE = '22023';
  END IF;

  UPDATE public.companies
  SET
    status = 'rejected',
    rejection_reason = v_reason,
    reviewed_at = now(),
    reviewed_by = v_uid
  WHERE id = p_company_id;

  INSERT INTO public.chain_events (
    event_scope,
    target_company_id,
    event_type,
    actor_user_id,
    metadata
  )
  VALUES (
    'company',
    p_company_id,
    'company_rejected',
    v_uid,
    jsonb_build_object(
      'reason', v_reason,
      'desired_role', v_company.desired_role::text
    )
  );

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'status', 'rejected',
    'role', v_company.role::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_company_suspension(
  p_company_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_reason text;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL OR NOT (SELECT public.is_platform_admin()) THEN
    RAISE EXCEPTION 'platform admin privileges required' USING ERRCODE = '42501';
  END IF;

  IF p_action NOT IN ('suspend', 'reactivate') OR p_action IS NULL THEN
    RAISE EXCEPTION 'action must be suspend or reactivate' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_company
  FROM public.companies c
  WHERE c.id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'company not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_action = 'suspend' THEN
    IF v_company.status <> 'approved' THEN
      RAISE EXCEPTION 'only approved companies can be suspended' USING ERRCODE = 'P0001';
    END IF;

    v_reason := btrim(coalesce(p_reason, ''));
    IF char_length(v_reason) = 0 THEN
      RAISE EXCEPTION 'suspension reason is required' USING ERRCODE = '22023';
    END IF;

    UPDATE public.companies
    SET
      status = 'suspended',
      suspension_reason = v_reason,
      suspended_at = now(),
      suspended_by = v_uid
    WHERE id = p_company_id;

    INSERT INTO public.chain_events (
      event_scope,
      target_company_id,
      event_type,
      actor_user_id,
      metadata
    )
    VALUES (
      'company',
      p_company_id,
      'company_suspended',
      v_uid,
      jsonb_build_object(
        'reason', v_reason,
        'role', v_company.role::text
      )
    );

    RETURN jsonb_build_object(
      'company_id', p_company_id,
      'status', 'suspended',
      'role', v_company.role::text
    );
  END IF;

  IF v_company.status <> 'suspended' THEN
    RAISE EXCEPTION 'only suspended companies can be reactivated' USING ERRCODE = 'P0001';
  END IF;

  v_reason := NULLIF(btrim(coalesce(p_reason, '')), '');

  UPDATE public.companies
  SET
    status = 'approved',
    suspension_reason = NULL,
    suspended_at = NULL,
    suspended_by = NULL
  WHERE id = p_company_id;

  INSERT INTO public.chain_events (
    event_scope,
    target_company_id,
    event_type,
    actor_user_id,
    metadata
  )
  VALUES (
    'company',
    p_company_id,
    'company_reactivated',
    v_uid,
    CASE
      WHEN v_reason IS NOT NULL THEN jsonb_build_object('reason', v_reason, 'role', v_company.role::text)
      ELSE jsonb_build_object('role', v_company.role::text)
    END
  );

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'status', 'approved',
    'role', v_company.role::text
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_company_onboarding(text, text, text, text, text, public.company_role, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_company_onboarding(text, text, text, text, text, public.company_role, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_review_company(uuid, text, public.company_role, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_review_company(uuid, text, public.company_role, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_company_suspension(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_company_suspension(uuid, text, text) TO authenticated;
