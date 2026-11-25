-- Phase 3 Migration 0006: SECURITY DEFINER Origin Minting, Counterparty Lookup & Two-Party First-Hop RPCs

CREATE OR REPLACE FUNCTION public.is_valid_b2b_transition(
  p_from public.chain_stage,
  p_to public.chain_stage
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_from = 'mineradora' THEN p_to = 'beneficiamento'
    WHEN p_from = 'beneficiamento' THEN p_to IN ('importadora', 'distribuidora', 'loja')
    WHEN p_from = 'importadora' THEN p_to IN ('distribuidora', 'loja')
    WHEN p_from = 'distribuidora' THEN p_to = 'loja'
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_b2b_transition(public.chain_stage, public.chain_stage) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_b2b_transition(public.chain_stage, public.chain_stage) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.list_approved_counterparties(
  p_roles public.company_role[] DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  trade_name text,
  legal_name text,
  cnpj text,
  role public.company_role,
  municipality text,
  state_uf char(2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_caller_company_id uuid;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  v_caller_company_id := (SELECT public.current_approved_company_id());
  IF v_caller_company_id IS NULL THEN
    RAISE EXCEPTION 'approved company membership required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.trade_name,
    c.legal_name,
    c.cnpj,
    c.role,
    c.municipality,
    c.state_uf
  FROM public.companies c
  WHERE c.status = 'approved'
    AND c.id <> v_caller_company_id
    AND (p_roles IS NULL OR c.role = ANY(p_roles))
  ORDER BY c.trade_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_approved_counterparties(public.company_role[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_approved_counterparties(public.company_role[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.mint_origin_certificate(
  p_stone_variety text,
  p_quarry_lot_ref text,
  p_initial_weight_kg numeric,
  p_area_m2 numeric DEFAULT NULL,
  p_dimensions_cm text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL,
  p_code_length integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_existing_payload jsonb;
  v_variety text;
  v_lot_ref text;
  v_dimensions_cm text;
  v_notes text;
  v_cert_id uuid;
  v_code text;
  v_payload jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_company
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.is_active = true
  LIMIT 1;

  IF NOT FOUND OR v_company.status <> 'approved' OR v_company.role <> 'mineradora' THEN
    RAISE EXCEPTION 'approved mineradora company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'idempotency_key is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':mint_origin_certificate:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'mint_origin_certificate'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  v_variety := btrim(coalesce(p_stone_variety, ''));
  IF char_length(v_variety) < 2 THEN
    RAISE EXCEPTION 'stone_variety must contain at least 2 characters' USING ERRCODE = '22023';
  END IF;

  v_lot_ref := btrim(coalesce(p_quarry_lot_ref, ''));
  IF char_length(v_lot_ref) < 2 THEN
    RAISE EXCEPTION 'quarry_lot_ref must contain at least 2 characters' USING ERRCODE = '22023';
  END IF;

  IF p_initial_weight_kg IS NULL OR p_initial_weight_kg <= 0 THEN
    RAISE EXCEPTION 'initial_weight_kg must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_area_m2 IS NOT NULL AND p_area_m2 <= 0 THEN
    RAISE EXCEPTION 'area_m2 must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_code_length IS NULL OR p_code_length NOT IN (10, 12) THEN
    RAISE EXCEPTION 'code_length must be 10 or 12' USING ERRCODE = '22023';
  END IF;

  v_dimensions_cm := NULLIF(btrim(coalesce(p_dimensions_cm, '')), '');
  v_notes := NULLIF(btrim(coalesce(p_notes, '')), '');

  v_cert_id := gen_random_uuid();
  v_code := public.generate_certificate_code(p_code_length);

  INSERT INTO public.certificates (
    id,
    certificate_code,
    parent_id,
    root_id,
    depth,
    origin_company_id,
    issuer_company_id,
    current_custodian_company_id,
    current_stage,
    status,
    initial_weight_kg,
    area_m2,
    dimensions_cm,
    stone_variety,
    quarry_lot_ref,
    notes
  )
  VALUES (
    v_cert_id,
    v_code,
    NULL,
    v_cert_id,
    0,
    v_company.id,
    v_company.id,
    v_company.id,
    'mineradora',
    'active',
    p_initial_weight_kg,
    p_area_m2,
    v_dimensions_cm,
    v_variety,
    v_lot_ref,
    v_notes
  );

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    to_stage,
    metadata
  )
  VALUES (
    'certificate',
    v_cert_id,
    v_cert_id,
    'certificate_minted',
    v_uid,
    v_company.id,
    'mineradora',
    jsonb_build_object(
      'certificate_code', v_code,
      'stone_variety', v_variety,
      'quarry_lot_ref', v_lot_ref,
      'initial_weight_kg', p_initial_weight_kg,
      'area_m2', p_area_m2,
      'dimensions_cm', v_dimensions_cm
    )
  );

  v_payload := jsonb_build_object(
    'certificate_id', v_cert_id,
    'certificate_code', v_code,
    'root_id', v_cert_id,
    'status', 'active',
    'current_stage', 'mineradora',
    'initial_weight_kg', p_initial_weight_kg
  );

  INSERT INTO public.idempotency_keys (
    idempotency_key,
    company_id,
    operation,
    response_payload
  )
  VALUES (
    p_idempotency_key,
    v_company.id,
    'mint_origin_certificate',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.mint_origin_certificate(text, text, numeric, numeric, text, text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mint_origin_certificate(text, text, numeric, numeric, text, text, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.initiate_transfer(
  p_certificate_id uuid,
  p_to_company_id uuid,
  p_idempotency_key uuid,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_existing_payload jsonb;
  v_cert public.certificates%ROWTYPE;
  v_to_company public.companies%ROWTYPE;
  v_to_stage public.chain_stage;
  v_notes text;
  v_transfer public.transfers%ROWTYPE;
  v_payload jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_company
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.is_active = true
  LIMIT 1;

  IF NOT FOUND OR v_company.status <> 'approved' THEN
    RAISE EXCEPTION 'approved company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_certificate_id IS NULL OR p_to_company_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'certificate_id, to_company_id, and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':initiate_transfer:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'initiate_transfer'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.id = p_certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_cert.current_custodian_company_id <> v_company.id THEN
    RAISE EXCEPTION 'certificate is not in caller company custody' USING ERRCODE = '42501';
  END IF;

  IF v_cert.status NOT IN ('active', 'partially_split') THEN
    RAISE EXCEPTION 'certificate is not eligible for transfer (pending or locked status: %)', v_cert.status USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_to_company
  FROM public.companies c
  WHERE c.id = p_to_company_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'recipient company not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_to_company.id = v_company.id THEN
    RAISE EXCEPTION 'cannot transfer certificate to own company' USING ERRCODE = '22023';
  END IF;

  IF v_to_company.status <> 'approved' THEN
    RAISE EXCEPTION 'recipient company is not approved' USING ERRCODE = 'P0001';
  END IF;

  v_to_stage := v_to_company.role::text::public.chain_stage;
  IF public.is_valid_b2b_transition(v_cert.current_stage, v_to_stage) IS NOT TRUE THEN
    IF v_cert.current_stage = 'mineradora' THEN
      RAISE EXCEPTION 'invalid stage transition: mineradora first hop must target approved beneficiamento' USING ERRCODE = 'P0001';
    ELSE
      RAISE EXCEPTION 'invalid stage transition from % to %', v_cert.current_stage, v_to_stage USING ERRCODE = 'P0001';
    END IF;
  END IF;

  v_notes := NULLIF(btrim(coalesce(p_notes, '')), '');

  INSERT INTO public.transfers (
    certificate_id,
    from_company_id,
    to_company_id,
    from_stage,
    to_stage,
    status,
    initiated_by,
    dispatch_note
  )
  VALUES (
    v_cert.id,
    v_company.id,
    v_to_company.id,
    v_cert.current_stage,
    v_to_stage,
    'pending',
    v_uid,
    v_notes
  )
  RETURNING * INTO v_transfer;

  UPDATE public.certificates
  SET status = 'in_transit'
  WHERE id = v_cert.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    related_transfer_id,
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'transfer_initiated',
    v_uid,
    v_company.id,
    v_cert.current_stage,
    v_to_stage,
    v_transfer.id,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'from_company_id', v_company.id,
      'to_company_id', v_to_company.id,
      'dispatch_note', v_notes
    )
  );

  v_payload := jsonb_build_object(
    'transfer_id', v_transfer.id,
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'pending',
    'from_stage', v_cert.current_stage::text,
    'to_stage', v_to_stage::text
  );

  INSERT INTO public.idempotency_keys (
    idempotency_key,
    company_id,
    operation,
    response_payload
  )
  VALUES (
    p_idempotency_key,
    v_company.id,
    'initiate_transfer',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.initiate_transfer(uuid, uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initiate_transfer(uuid, uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_transfer(
  p_transfer_id uuid,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_existing_payload jsonb;
  v_transfer public.transfers%ROWTYPE;
  v_cert public.certificates%ROWTYPE;
  v_restored_status public.certificate_status;
  v_payload jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_company
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.is_active = true
  LIMIT 1;

  IF NOT FOUND OR v_company.status <> 'approved' THEN
    RAISE EXCEPTION 'approved company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_transfer_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'transfer_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':cancel_transfer:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'cancel_transfer'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_transfer
  FROM public.transfers t
  WHERE t.id = p_transfer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'transfer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_transfer.from_company_id <> v_company.id THEN
    RAISE EXCEPTION 'only sending company can cancel pending transfer' USING ERRCODE = '42501';
  END IF;

  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'transfer is not pending' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.id = v_transfer.certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.transfers
  SET
    status = 'cancelled',
    cancelled_by = v_uid,
    resolved_at = now(),
    updated_at = now()
  WHERE id = v_transfer.id;

  v_restored_status := CASE
    WHEN v_cert.allocated_weight_kg > 0 THEN 'partially_split'::public.certificate_status
    ELSE 'active'::public.certificate_status
  END;

  UPDATE public.certificates
  SET status = v_restored_status
  WHERE id = v_cert.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    related_transfer_id,
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'transfer_cancelled',
    v_uid,
    v_company.id,
    v_transfer.from_stage,
    v_transfer.to_stage,
    v_transfer.id,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'from_company_id', v_transfer.from_company_id,
      'to_company_id', v_transfer.to_company_id
    )
  );

  v_payload := jsonb_build_object(
    'transfer_id', v_transfer.id,
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'cancelled',
    'certificate_status', v_restored_status::text
  );

  INSERT INTO public.idempotency_keys (
    idempotency_key,
    company_id,
    operation,
    response_payload
  )
  VALUES (
    p_idempotency_key,
    v_company.id,
    'cancel_transfer',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_transfer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_transfer(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.confirm_transfer(
  p_transfer_id uuid,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_existing_payload jsonb;
  v_transfer public.transfers%ROWTYPE;
  v_cert public.certificates%ROWTYPE;
  v_restored_status public.certificate_status;
  v_payload jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_company
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.is_active = true
  LIMIT 1;

  IF NOT FOUND OR v_company.status <> 'approved' THEN
    RAISE EXCEPTION 'approved company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_transfer_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'transfer_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':confirm_transfer:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'confirm_transfer'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_transfer
  FROM public.transfers t
  WHERE t.id = p_transfer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'transfer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_transfer.to_company_id <> v_company.id THEN
    RAISE EXCEPTION 'only designated recipient company can confirm transfer' USING ERRCODE = '42501';
  END IF;

  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'transfer is not pending' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.id = v_transfer.certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.transfers
  SET
    status = 'accepted',
    confirmed_by = v_uid,
    resolved_at = now(),
    updated_at = now()
  WHERE id = v_transfer.id;

  v_restored_status := CASE
    WHEN v_cert.allocated_weight_kg > 0 THEN 'partially_split'::public.certificate_status
    ELSE 'active'::public.certificate_status
  END;

  UPDATE public.certificates
  SET
    current_custodian_company_id = v_company.id,
    current_stage = v_transfer.to_stage,
    status = v_restored_status
  WHERE id = v_cert.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    related_transfer_id,
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'transfer_confirmed',
    v_uid,
    v_company.id,
    v_transfer.from_stage,
    v_transfer.to_stage,
    v_transfer.id,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'from_company_id', v_transfer.from_company_id,
      'to_company_id', v_transfer.to_company_id
    )
  );

  v_payload := jsonb_build_object(
    'transfer_id', v_transfer.id,
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'accepted',
    'current_stage', v_transfer.to_stage::text,
    'certificate_status', v_restored_status::text
  );

  INSERT INTO public.idempotency_keys (
    idempotency_key,
    company_id,
    operation,
    response_payload
  )
  VALUES (
    p_idempotency_key,
    v_company.id,
    'confirm_transfer',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_transfer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_transfer(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.reject_transfer(
  p_transfer_id uuid,
  p_reason text,
  p_idempotency_key uuid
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
  v_existing_payload jsonb;
  v_transfer public.transfers%ROWTYPE;
  v_cert public.certificates%ROWTYPE;
  v_restored_status public.certificate_status;
  v_payload jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_company
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = v_uid
    AND cm.is_active = true
  LIMIT 1;

  IF NOT FOUND OR v_company.status <> 'approved' THEN
    RAISE EXCEPTION 'approved company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_transfer_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'transfer_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF char_length(v_reason) = 0 THEN
    RAISE EXCEPTION 'rejection reason is required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':reject_transfer:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'reject_transfer'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_transfer
  FROM public.transfers t
  WHERE t.id = p_transfer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'transfer not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_transfer.to_company_id <> v_company.id THEN
    RAISE EXCEPTION 'only designated recipient company can reject transfer' USING ERRCODE = '42501';
  END IF;

  IF v_transfer.status <> 'pending' THEN
    RAISE EXCEPTION 'transfer is not pending' USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.id = v_transfer.certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.transfers
  SET
    status = 'rejected',
    rejection_reason = v_reason,
    rejected_by = v_uid,
    resolved_at = now(),
    updated_at = now()
  WHERE id = v_transfer.id;

  v_restored_status := CASE
    WHEN v_cert.allocated_weight_kg > 0 THEN 'partially_split'::public.certificate_status
    ELSE 'active'::public.certificate_status
  END;

  UPDATE public.certificates
  SET
    current_custodian_company_id = v_transfer.from_company_id,
    status = v_restored_status
  WHERE id = v_cert.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    related_transfer_id,
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'transfer_rejected',
    v_uid,
    v_company.id,
    v_transfer.from_stage,
    v_transfer.to_stage,
    v_transfer.id,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'from_company_id', v_transfer.from_company_id,
      'to_company_id', v_transfer.to_company_id,
      'reason', v_reason
    )
  );

  v_payload := jsonb_build_object(
    'transfer_id', v_transfer.id,
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'rejected',
    'rejection_reason', v_reason,
    'certificate_status', v_restored_status::text
  );

  INSERT INTO public.idempotency_keys (
    idempotency_key,
    company_id,
    operation,
    response_payload
  )
  VALUES (
    p_idempotency_key,
    v_company.id,
    'reject_transfer',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.reject_transfer(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_transfer(uuid, text, uuid) TO authenticated;
