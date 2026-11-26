-- Phase 4 Migration 0008: Hardened Downstream Routing, Row-Locked Batch Splitting, Scrap Closeout & Bounded Lineage RPCs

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

  IF v_cert.status <> 'active' THEN
    RAISE EXCEPTION 'certificate is not eligible for transfer (status must be active, got: %)', v_cert.status USING ERRCODE = 'P0001';
  END IF;

  IF v_cert.current_stage = 'beneficiamento' AND (v_cert.depth < 1 OR v_cert.parent_id IS NULL) THEN
    RAISE EXCEPTION 'beneficiamento must split raw parent block into child certificates before downstream transfer' USING ERRCODE = 'P0001';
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

CREATE OR REPLACE FUNCTION public.split_certificate(
  p_parent_certificate_id uuid,
  p_children jsonb,
  p_declared_waste_kg numeric DEFAULT 0,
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
  v_parent public.certificates%ROWTYPE;
  v_yield public.stone_yield_params%ROWTYPE;
  v_waste_kg numeric(12,3);
  v_child_count integer;
  v_idx integer;
  v_elem jsonb;
  v_raw_num text;
  v_stone_variety text;
  v_child_weight_kg numeric(12,3);
  v_area_m2 numeric(12,3);
  v_thickness_mm numeric(6,2);
  v_piece_count integer;
  v_dimensions_cm text;
  v_child_notes text;
  v_implied_density numeric;
  v_validated_children jsonb := '[]'::jsonb;
  v_batch_children_weight_kg numeric(12,3) := 0;
  v_new_allocated numeric(12,3);
  v_new_waste numeric(12,3);
  v_remaining_after numeric(12,3);
  v_split_batch_id uuid;
  v_batch_notes text;
  v_child_id uuid;
  v_child_code text;
  v_child_depth smallint;
  v_children_out jsonb := '[]'::jsonb;
  v_parent_status public.certificate_status;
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

  IF NOT FOUND OR v_company.status <> 'approved' OR v_company.role <> 'beneficiamento' THEN
    RAISE EXCEPTION 'approved beneficiamento company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_parent_certificate_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'parent_certificate_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  IF p_code_length IS NULL OR p_code_length NOT IN (10, 12) THEN
    RAISE EXCEPTION 'code_length must be 10 or 12' USING ERRCODE = '22023';
  END IF;

  IF p_declared_waste_kg IS NULL
     OR p_declared_waste_kg::text ~* 'nan|inf'
     OR p_declared_waste_kg < 0 THEN
    RAISE EXCEPTION 'declared_waste_kg must be zero or positive' USING ERRCODE = '22023';
  END IF;

  v_waste_kg := round(p_declared_waste_kg, 3);

  IF p_children IS NULL OR jsonb_typeof(p_children) <> 'array' THEN
    RAISE EXCEPTION 'children must be a JSON array' USING ERRCODE = '22023';
  END IF;

  v_child_count := jsonb_array_length(p_children);
  IF v_child_count < 1 OR v_child_count > 50 THEN
    RAISE EXCEPTION 'children array must contain between 1 and 50 items' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':split_certificate:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'split_certificate'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_parent
  FROM public.certificates c
  WHERE c.id = p_parent_certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent certificate not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_parent.current_custodian_company_id <> v_company.id THEN
    RAISE EXCEPTION 'parent certificate is not in caller company custody' USING ERRCODE = '42501';
  END IF;

  IF v_parent.current_stage <> 'beneficiamento' THEN
    RAISE EXCEPTION 'certificate must be at beneficiamento stage to split' USING ERRCODE = 'P0001';
  END IF;

  IF v_parent.status NOT IN ('active', 'partially_split') THEN
    RAISE EXCEPTION 'certificate is not eligible for splitting (status: %)', v_parent.status USING ERRCODE = 'P0001';
  END IF;

  IF v_parent.depth >= 10 THEN
    RAISE EXCEPTION 'maximum split depth (10) reached for certificate %', v_parent.certificate_code USING ERRCODE = 'P0001';
  END IF;

  SELECT *
  INTO v_yield
  FROM public.stone_yield_params yp
  WHERE yp.code = 'default_quartzite'
    AND yp.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'active quartzite yield parameters (default_quartzite) not configured' USING ERRCODE = 'P0001';
  END IF;

  FOR v_idx IN 0..(v_child_count - 1) LOOP
    v_elem := p_children -> v_idx;

    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'each child entry must be a JSON object' USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_elem -> 'stone_variety') <> 'string' THEN
      RAISE EXCEPTION 'child stone_variety must be a text string' USING ERRCODE = '22023';
    END IF;

    v_stone_variety := btrim(coalesce(v_elem ->> 'stone_variety', ''));
    IF char_length(v_stone_variety) < 2 THEN
      RAISE EXCEPTION 'child stone_variety must contain at least 2 characters' USING ERRCODE = '22023';
    END IF;

    IF NOT (v_elem ? 'weight_kg') OR jsonb_typeof(v_elem -> 'weight_kg') NOT IN ('number', 'string') THEN
      RAISE EXCEPTION 'child weight_kg must be a positive number' USING ERRCODE = '22023';
    END IF;

    v_raw_num := btrim(v_elem ->> 'weight_kg');
    IF v_raw_num !~ '^[0-9]+(\.[0-9]+)?$' THEN
      RAISE EXCEPTION 'child weight_kg has invalid numeric format' USING ERRCODE = '22023';
    END IF;

    IF v_raw_num::numeric > 999999999.999 THEN
      RAISE EXCEPTION 'child weight_kg exceeds numeric limit' USING ERRCODE = '22023';
    END IF;

    v_child_weight_kg := round(v_raw_num::numeric, 3);
    IF v_child_weight_kg <= 0 THEN
      RAISE EXCEPTION 'child weight_kg must be greater than zero' USING ERRCODE = '22023';
    END IF;

    v_area_m2 := NULL;
    IF v_elem ? 'area_m2' AND jsonb_typeof(v_elem -> 'area_m2') <> 'null' THEN
      IF jsonb_typeof(v_elem -> 'area_m2') NOT IN ('number', 'string') THEN
        RAISE EXCEPTION 'child area_m2 must be a positive number' USING ERRCODE = '22023';
      END IF;
      v_raw_num := btrim(v_elem ->> 'area_m2');
      IF v_raw_num !~ '^[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'child area_m2 has invalid numeric format' USING ERRCODE = '22023';
      END IF;
      IF v_raw_num::numeric > 999999999.999 THEN
        RAISE EXCEPTION 'child area_m2 exceeds numeric limit' USING ERRCODE = '22023';
      END IF;
      v_area_m2 := round(v_raw_num::numeric, 3);
      IF v_area_m2 <= 0 THEN
        RAISE EXCEPTION 'child area_m2 must be greater than zero' USING ERRCODE = '22023';
      END IF;
    END IF;

    v_thickness_mm := NULL;
    IF v_elem ? 'thickness_mm' AND jsonb_typeof(v_elem -> 'thickness_mm') <> 'null' THEN
      IF jsonb_typeof(v_elem -> 'thickness_mm') NOT IN ('number', 'string') THEN
        RAISE EXCEPTION 'child thickness_mm must be a positive number' USING ERRCODE = '22023';
      END IF;
      v_raw_num := btrim(v_elem ->> 'thickness_mm');
      IF v_raw_num !~ '^[0-9]+(\.[0-9]+)?$' THEN
        RAISE EXCEPTION 'child thickness_mm has invalid numeric format' USING ERRCODE = '22023';
      END IF;
      IF v_raw_num::numeric > 9999.99 THEN
        RAISE EXCEPTION 'child thickness_mm exceeds numeric limit' USING ERRCODE = '22023';
      END IF;
      v_thickness_mm := round(v_raw_num::numeric, 2);
      IF v_thickness_mm <= 0 THEN
        RAISE EXCEPTION 'child thickness_mm must be greater than zero' USING ERRCODE = '22023';
      END IF;
    END IF;

    v_piece_count := NULL;
    IF v_elem ? 'piece_count' AND jsonb_typeof(v_elem -> 'piece_count') <> 'null' THEN
      IF jsonb_typeof(v_elem -> 'piece_count') NOT IN ('number', 'string') THEN
        RAISE EXCEPTION 'child piece_count must be a positive integer' USING ERRCODE = '22023';
      END IF;
      v_raw_num := btrim(v_elem ->> 'piece_count');
      IF v_raw_num !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'child piece_count must be a positive integer without decimals' USING ERRCODE = '22023';
      END IF;
      IF char_length(v_raw_num) > 10 OR v_raw_num::bigint <= 0 OR v_raw_num::bigint > 2147483647 THEN
        RAISE EXCEPTION 'child piece_count must be a positive 32-bit integer' USING ERRCODE = '22023';
      END IF;
      v_piece_count := v_raw_num::integer;
    END IF;

    IF v_elem ? 'dimensions_cm' AND jsonb_typeof(v_elem -> 'dimensions_cm') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'child dimensions_cm must be text or null' USING ERRCODE = '22023';
    END IF;
    v_dimensions_cm := NULLIF(btrim(coalesce(v_elem ->> 'dimensions_cm', '')), '');

    IF v_elem ? 'notes' AND jsonb_typeof(v_elem -> 'notes') NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'child notes must be text or null' USING ERRCODE = '22023';
    END IF;
    v_child_notes := NULLIF(btrim(coalesce(v_elem ->> 'notes', '')), '');

    IF v_area_m2 IS NOT NULL AND v_thickness_mm IS NOT NULL THEN
      v_implied_density := v_child_weight_kg / (v_area_m2 * (v_thickness_mm / 1000.0));
      IF v_implied_density < v_yield.min_density_kg_m3 OR v_implied_density > v_yield.max_density_kg_m3 THEN
        RAISE EXCEPTION 'implied density (% kg/m3) outside quartzite density yield bounds [%, %]',
          round(v_implied_density, 2),
          v_yield.min_density_kg_m3,
          v_yield.max_density_kg_m3
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    v_batch_children_weight_kg := v_batch_children_weight_kg + v_child_weight_kg;

    v_validated_children := v_validated_children || jsonb_build_array(
      jsonb_build_object(
        'stone_variety', v_stone_variety,
        'weight_kg', v_child_weight_kg,
        'area_m2', v_area_m2,
        'thickness_mm', v_thickness_mm,
        'piece_count', v_piece_count,
        'dimensions_cm', v_dimensions_cm,
        'notes', v_child_notes
      )
    );
  END LOOP;

  v_new_allocated := v_parent.allocated_weight_kg + v_batch_children_weight_kg;
  v_new_waste := v_parent.waste_weight_kg + v_waste_kg;

  IF v_new_allocated + v_new_waste > v_parent.initial_weight_kg THEN
    RAISE EXCEPTION 'mass balance exceeded: allocated (%) + waste (%) exceeds initial weight (%)',
      v_new_allocated,
      v_new_waste,
      v_parent.initial_weight_kg
      USING ERRCODE = 'P0001';
  END IF;

  v_remaining_after := v_parent.initial_weight_kg - v_new_allocated - v_new_waste;
  v_split_batch_id := gen_random_uuid();
  v_batch_notes := NULLIF(btrim(coalesce(p_notes, '')), '');
  v_child_depth := v_parent.depth + 1;

  FOR v_idx IN 0..(v_child_count - 1) LOOP
    v_elem := v_validated_children -> v_idx;
    v_stone_variety := v_elem ->> 'stone_variety';
    v_child_weight_kg := (v_elem ->> 'weight_kg')::numeric(12,3);
    v_area_m2 := (v_elem ->> 'area_m2')::numeric(12,3);
    v_thickness_mm := (v_elem ->> 'thickness_mm')::numeric(6,2);
    v_piece_count := (v_elem ->> 'piece_count')::integer;
    v_dimensions_cm := v_elem ->> 'dimensions_cm';
    v_child_notes := v_elem ->> 'notes';

    v_child_id := gen_random_uuid();
    v_child_code := public.generate_certificate_code(p_code_length);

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
      thickness_mm,
      dimensions_cm,
      piece_count,
      stone_variety,
      quarry_lot_ref,
      notes
    )
    VALUES (
      v_child_id,
      v_child_code,
      v_parent.id,
      v_parent.root_id,
      v_child_depth,
      v_parent.origin_company_id,
      v_company.id,
      v_company.id,
      'beneficiamento',
      'active',
      v_child_weight_kg,
      v_area_m2,
      v_thickness_mm,
      v_dimensions_cm,
      v_piece_count,
      v_stone_variety,
      v_parent.quarry_lot_ref,
      v_child_notes
    );

    INSERT INTO public.certificate_splits (
      split_batch_id,
      parent_certificate_id,
      child_certificate_id,
      root_id,
      actor_company_id,
      actor_user_id,
      allocated_weight_kg,
      batch_waste_weight_kg,
      notes
    )
    VALUES (
      v_split_batch_id,
      v_parent.id,
      v_child_id,
      v_parent.root_id,
      v_company.id,
      v_uid,
      v_child_weight_kg,
      v_waste_kg,
      v_batch_notes
    );

    INSERT INTO public.chain_events (
      event_scope,
      certificate_id,
      root_id,
      event_type,
      actor_user_id,
      actor_company_id,
      from_stage,
      to_stage,
      metadata
    )
    VALUES (
      'certificate',
      v_child_id,
      v_parent.root_id,
      'certificate_split_child_minted',
      v_uid,
      v_company.id,
      'beneficiamento',
      'beneficiamento',
      jsonb_build_object(
        'certificate_code', v_child_code,
        'parent_certificate_id', v_parent.id,
        'parent_certificate_code', v_parent.certificate_code,
        'split_batch_id', v_split_batch_id,
        'stone_variety', v_stone_variety,
        'initial_weight_kg', v_child_weight_kg,
        'area_m2', v_area_m2,
        'thickness_mm', v_thickness_mm,
        'piece_count', v_piece_count
      )
    );

    v_children_out := v_children_out || jsonb_build_array(
      jsonb_build_object(
        'certificate_id', v_child_id,
        'certificate_code', v_child_code,
        'stone_variety', v_stone_variety,
        'initial_weight_kg', v_child_weight_kg,
        'area_m2', v_area_m2,
        'thickness_mm', v_thickness_mm,
        'piece_count', v_piece_count,
        'dimensions_cm', v_dimensions_cm,
        'depth', v_child_depth
      )
    );
  END LOOP;

  v_parent_status := CASE
    WHEN v_remaining_after <= 0 THEN 'split_exhausted'::public.certificate_status
    ELSE 'partially_split'::public.certificate_status
  END;

  UPDATE public.certificates
  SET
    allocated_weight_kg = v_new_allocated,
    waste_weight_kg = v_new_waste,
    status = v_parent_status
  WHERE id = v_parent.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    metadata
  )
  VALUES (
    'certificate',
    v_parent.id,
    v_parent.root_id,
    'certificate_split',
    v_uid,
    v_company.id,
    'beneficiamento',
    'beneficiamento',
    jsonb_build_object(
      'certificate_code', v_parent.certificate_code,
      'split_batch_id', v_split_batch_id,
      'child_count', v_child_count,
      'batch_allocated_kg', v_batch_children_weight_kg,
      'declared_waste_kg', v_waste_kg,
      'remaining_weight_kg', v_remaining_after,
      'parent_status', v_parent_status::text,
      'notes', v_batch_notes
    )
  );

  v_payload := jsonb_build_object(
    'split_batch_id', v_split_batch_id,
    'parent_certificate_id', v_parent.id,
    'parent_certificate_code', v_parent.certificate_code,
    'parent_status', v_parent_status::text,
    'initial_weight_kg', v_parent.initial_weight_kg,
    'allocated_weight_kg', v_new_allocated,
    'waste_weight_kg', v_new_waste,
    'remaining_weight_kg', v_remaining_after,
    'children', v_children_out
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
    'split_certificate',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.split_certificate(uuid, jsonb, numeric, text, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.split_certificate(uuid, jsonb, numeric, text, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.close_certificate_remainder(
  p_parent_certificate_id uuid,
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
  v_parent public.certificates%ROWTYPE;
  v_remaining numeric(12,3);
  v_total_waste numeric(12,3);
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

  IF NOT FOUND OR v_company.status <> 'approved' OR v_company.role <> 'beneficiamento' THEN
    RAISE EXCEPTION 'approved beneficiamento company membership required' USING ERRCODE = '42501';
  END IF;

  IF p_parent_certificate_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'parent_certificate_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  v_reason := btrim(coalesce(p_reason, ''));
  IF char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'closeout reason must contain at least 5 characters' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':close_certificate_remainder:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'close_certificate_remainder'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object('idempotent_replay', true);
  END IF;

  SELECT *
  INTO v_parent
  FROM public.certificates c
  WHERE c.id = p_parent_certificate_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'parent certificate not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_parent.current_custodian_company_id <> v_company.id THEN
    RAISE EXCEPTION 'parent certificate is not in caller company custody' USING ERRCODE = '42501';
  END IF;

  IF v_parent.current_stage <> 'beneficiamento' THEN
    RAISE EXCEPTION 'certificate must be at beneficiamento stage to close remainder' USING ERRCODE = 'P0001';
  END IF;

  IF v_parent.status NOT IN ('active', 'partially_split') THEN
    RAISE EXCEPTION 'certificate is not eligible for remainder closeout (status: %)', v_parent.status USING ERRCODE = 'P0001';
  END IF;

  v_remaining := v_parent.initial_weight_kg - v_parent.allocated_weight_kg - v_parent.waste_weight_kg;
  IF v_remaining <= 0 THEN
    RAISE EXCEPTION 'certificate has no remaining unallocated weight to close' USING ERRCODE = 'P0001';
  END IF;

  v_total_waste := v_parent.waste_weight_kg + v_remaining;

  UPDATE public.certificates
  SET
    waste_weight_kg = v_total_waste,
    status = 'split_exhausted'
  WHERE id = v_parent.id;

  INSERT INTO public.chain_events (
    event_scope,
    certificate_id,
    root_id,
    event_type,
    actor_user_id,
    actor_company_id,
    from_stage,
    to_stage,
    metadata
  )
  VALUES (
    'certificate',
    v_parent.id,
    v_parent.root_id,
    'certificate_remainder_closed',
    v_uid,
    v_company.id,
    'beneficiamento',
    'beneficiamento',
    jsonb_build_object(
      'certificate_code', v_parent.certificate_code,
      'closed_weight_kg', v_remaining,
      'total_waste_weight_kg', v_total_waste,
      'reason', v_reason
    )
  );

  v_payload := jsonb_build_object(
    'certificate_id', v_parent.id,
    'certificate_code', v_parent.certificate_code,
    'status', 'split_exhausted',
    'closed_weight_kg', v_remaining,
    'allocated_weight_kg', v_parent.allocated_weight_kg,
    'waste_weight_kg', v_total_waste,
    'remaining_weight_kg', 0,
    'reason', v_reason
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
    'close_certificate_remainder',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.close_certificate_remainder(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_certificate_remainder(uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_certificate_lineage(
  p_certificate_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_caller_company_id uuid;
  v_target public.certificates%ROWTYPE;
  v_root_json jsonb;
  v_target_json jsonb;
  v_ancestors_json jsonb;
  v_direct_children_json jsonb;
  v_descendants_json jsonb;
  v_companies_json jsonb;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_certificate_id IS NULL THEN
    RAISE EXCEPTION 'certificate_id is required' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_target
  FROM public.certificates c
  WHERE c.id = p_certificate_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (SELECT public.is_platform_admin()) THEN
    v_caller_company_id := (SELECT public.current_user_company_id());
    IF v_caller_company_id IS NULL OR NOT (
      v_target.origin_company_id = v_caller_company_id
      OR v_target.issuer_company_id = v_caller_company_id
      OR v_target.current_custodian_company_id = v_caller_company_id
      OR EXISTS (
        SELECT 1
        FROM public.transfers t
        WHERE t.certificate_id = v_target.id
          AND (
            t.from_company_id = v_caller_company_id
            OR t.to_company_id = v_caller_company_id
          )
      )
    ) THEN
      RAISE EXCEPTION 'not authorized to inspect certificate lineage' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT jsonb_build_object(
    'id', c.id,
    'certificate_code', c.certificate_code,
    'parent_id', c.parent_id,
    'root_id', c.root_id,
    'depth', c.depth,
    'origin_company_id', c.origin_company_id,
    'issuer_company_id', c.issuer_company_id,
    'current_custodian_company_id', c.current_custodian_company_id,
    'current_stage', c.current_stage::text,
    'status', c.status::text,
    'initial_weight_kg', c.initial_weight_kg,
    'allocated_weight_kg', c.allocated_weight_kg,
    'waste_weight_kg', c.waste_weight_kg,
    'area_m2', c.area_m2,
    'thickness_mm', c.thickness_mm,
    'dimensions_cm', c.dimensions_cm,
    'piece_count', c.piece_count,
    'stone_variety', c.stone_variety,
    'quarry_lot_ref', c.quarry_lot_ref,
    'created_at', c.created_at
  )
  INTO v_root_json
  FROM public.certificates c
  WHERE c.id = v_target.root_id;

  v_target_json := jsonb_build_object(
    'id', v_target.id,
    'certificate_code', v_target.certificate_code,
    'parent_id', v_target.parent_id,
    'root_id', v_target.root_id,
    'depth', v_target.depth,
    'origin_company_id', v_target.origin_company_id,
    'issuer_company_id', v_target.issuer_company_id,
    'current_custodian_company_id', v_target.current_custodian_company_id,
    'current_stage', v_target.current_stage::text,
    'status', v_target.status::text,
    'initial_weight_kg', v_target.initial_weight_kg,
    'allocated_weight_kg', v_target.allocated_weight_kg,
    'waste_weight_kg', v_target.waste_weight_kg,
    'area_m2', v_target.area_m2,
    'thickness_mm', v_target.thickness_mm,
    'dimensions_cm', v_target.dimensions_cm,
    'piece_count', v_target.piece_count,
    'stone_variety', v_target.stone_variety,
    'quarry_lot_ref', v_target.quarry_lot_ref,
    'created_at', v_target.created_at
  );

  WITH RECURSIVE anc AS (
    SELECT c.id, c.parent_id, c.depth, 0 AS hops
    FROM public.certificates c
    WHERE c.id = v_target.id

    UNION ALL

    SELECT p.id, p.parent_id, p.depth, a.hops + 1
    FROM public.certificates p
    JOIN anc a ON p.id = a.parent_id
    WHERE a.hops < 12
  )
  CYCLE id SET is_cycle USING path
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'certificate_code', c.certificate_code,
        'parent_id', c.parent_id,
        'root_id', c.root_id,
        'depth', c.depth,
        'origin_company_id', c.origin_company_id,
        'issuer_company_id', c.issuer_company_id,
        'current_custodian_company_id', c.current_custodian_company_id,
        'current_stage', c.current_stage::text,
        'status', c.status::text,
        'initial_weight_kg', c.initial_weight_kg,
        'allocated_weight_kg', c.allocated_weight_kg,
        'waste_weight_kg', c.waste_weight_kg,
        'area_m2', c.area_m2,
        'thickness_mm', c.thickness_mm,
        'dimensions_cm', c.dimensions_cm,
        'piece_count', c.piece_count,
        'stone_variety', c.stone_variety,
        'quarry_lot_ref', c.quarry_lot_ref,
        'created_at', c.created_at
      )
      ORDER BY c.depth ASC
    ),
    '[]'::jsonb
  )
  INTO v_ancestors_json
  FROM anc
  JOIN public.certificates c ON c.id = anc.id
  WHERE NOT anc.is_cycle
    AND c.id <> v_target.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'certificate_code', c.certificate_code,
        'parent_id', c.parent_id,
        'root_id', c.root_id,
        'depth', c.depth,
        'origin_company_id', c.origin_company_id,
        'issuer_company_id', c.issuer_company_id,
        'current_custodian_company_id', c.current_custodian_company_id,
        'current_stage', c.current_stage::text,
        'status', c.status::text,
        'initial_weight_kg', c.initial_weight_kg,
        'allocated_weight_kg', c.allocated_weight_kg,
        'waste_weight_kg', c.waste_weight_kg,
        'area_m2', c.area_m2,
        'thickness_mm', c.thickness_mm,
        'dimensions_cm', c.dimensions_cm,
        'piece_count', c.piece_count,
        'stone_variety', c.stone_variety,
        'quarry_lot_ref', c.quarry_lot_ref,
        'created_at', c.created_at
      )
      ORDER BY c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_direct_children_json
  FROM public.certificates c
  WHERE c.parent_id = v_target.id;

  WITH RECURSIVE desc_tree AS (
    SELECT c.id, c.parent_id, c.depth, c.created_at, 0 AS hops
    FROM public.certificates c
    WHERE c.id = v_target.id

    UNION ALL

    SELECT ch.id, ch.parent_id, ch.depth, ch.created_at, d.hops + 1
    FROM public.certificates ch
    JOIN desc_tree d ON ch.parent_id = d.id
    WHERE d.hops < 12
  )
  CYCLE id SET is_cycle USING path
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'certificate_code', c.certificate_code,
        'parent_id', c.parent_id,
        'root_id', c.root_id,
        'depth', c.depth,
        'origin_company_id', c.origin_company_id,
        'issuer_company_id', c.issuer_company_id,
        'current_custodian_company_id', c.current_custodian_company_id,
        'current_stage', c.current_stage::text,
        'status', c.status::text,
        'initial_weight_kg', c.initial_weight_kg,
        'allocated_weight_kg', c.allocated_weight_kg,
        'waste_weight_kg', c.waste_weight_kg,
        'area_m2', c.area_m2,
        'thickness_mm', c.thickness_mm,
        'dimensions_cm', c.dimensions_cm,
        'piece_count', c.piece_count,
        'stone_variety', c.stone_variety,
        'quarry_lot_ref', c.quarry_lot_ref,
        'created_at', c.created_at
      )
      ORDER BY c.depth ASC, c.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_descendants_json
  FROM desc_tree d
  JOIN public.certificates c ON c.id = d.id
  WHERE NOT d.is_cycle
    AND c.id <> v_target.id;

  WITH all_nodes AS (
    SELECT v_root_json AS node
    UNION ALL
    SELECT v_target_json AS node
    UNION ALL
    SELECT elem AS node FROM jsonb_array_elements(v_ancestors_json) AS elem
    UNION ALL
    SELECT elem AS node FROM jsonb_array_elements(v_direct_children_json) AS elem
    UNION ALL
    SELECT elem AS node FROM jsonb_array_elements(v_descendants_json) AS elem
  ),
  company_ids AS (
    SELECT DISTINCT cid
    FROM all_nodes,
    LATERAL (
      VALUES
        ((node ->> 'origin_company_id')::uuid),
        ((node ->> 'issuer_company_id')::uuid),
        ((node ->> 'current_custodian_company_id')::uuid)
    ) AS ids(cid)
    WHERE cid IS NOT NULL
  )
  SELECT COALESCE(
    jsonb_object_agg(
      co.id::text,
      jsonb_build_object(
        'id', co.id,
        'trade_name', co.trade_name,
        'role', co.role::text,
        'municipality', co.municipality,
        'state_uf', co.state_uf
      )
    ),
    '{}'::jsonb
  )
  INTO v_companies_json
  FROM company_ids ids
  JOIN public.companies co ON co.id = ids.cid;

  RETURN jsonb_build_object(
    'root', v_root_json,
    'ancestors', v_ancestors_json,
    'target', v_target_json,
    'direct_children', v_direct_children_json,
    'descendants', v_descendants_json,
    'companies', v_companies_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_certificate_lineage(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_certificate_lineage(uuid) TO authenticated;
