-- Phase 6 Migration 0010: Delivery Claim PIN (CLAIM-01), Atomic Consumer Claims (CLAIM-02, CLAIM-03) & Extended Public Lookup

-- 1. Extend public.certificates with readiness audit metadata (claim_token_hash already exists from 0005)
ALTER TABLE public.certificates
  ADD COLUMN claim_ready_at timestamptz,
  ADD COLUMN claim_ready_by uuid REFERENCES auth.users(id),
  ADD COLUMN claim_ready_company_id uuid REFERENCES public.companies(id);

-- 2. Single-use append-only consumer_claims registry (UNIQUE certificate_id, zero buyer PII)
CREATE TABLE public.consumer_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL UNIQUE REFERENCES public.certificates(id),
  seller_company_id uuid NOT NULL REFERENCES public.companies(id),
  seller_stage public.chain_stage NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  claim_source text NOT NULL DEFAULT 'public_web' CHECK (claim_source IN ('public_web')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_consumer_claims_seller_company
  ON public.consumer_claims (seller_company_id, claimed_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_consumer_claims_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'consumer_claims is strictly append-only' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_consumer_claims_mutation() FROM PUBLIC, anon;

CREATE TRIGGER trg_consumer_claims_immutable
  BEFORE UPDATE OR DELETE ON public.consumer_claims
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_consumer_claims_mutation();

CREATE TRIGGER trg_consumer_claims_no_truncate
  BEFORE TRUNCATE ON public.consumer_claims
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_consumer_claims_mutation();

-- Zero anon access and strict SELECT-only RLS for authenticated actors
REVOKE ALL ON public.consumer_claims FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.consumer_claims FROM authenticated;
GRANT SELECT ON public.consumer_claims TO authenticated;

ALTER TABLE public.consumer_claims ENABLE ROW LEVEL SECURITY;

CREATE POLICY consumer_claims_select_scoped
  ON public.consumer_claims
  FOR SELECT
  TO authenticated
  USING (
    seller_company_id = (SELECT public.current_user_company_id())
    OR (SELECT public.is_platform_admin())
    OR EXISTS (
      SELECT 1
      FROM public.certificates c
      WHERE c.id = consumer_claims.certificate_id
    )
  );

-- 3. B2B Seller RPC: mark child lot ready for consumer delivery and mint one-time 6-digit PIN
CREATE OR REPLACE FUNCTION public.mark_ready_for_claim(
  p_certificate_id uuid,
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
  v_cert public.certificates%ROWTYPE;
  v_was_ready boolean;
  v_bytes bytea;
  v_rand_uint bigint;
  v_attempts integer := 0;
  v_pin text;
  v_pin_hash text;
  v_now timestamptz := now();
  v_stored_payload jsonb;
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

  IF v_company.role NOT IN ('beneficiamento', 'distribuidora', 'loja') THEN
    RAISE EXCEPTION 'only beneficiamento, distribuidora, or loja can issue consumer delivery PINs'
      USING ERRCODE = '42501';
  END IF;

  IF p_certificate_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'certificate_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':mark_ready_for_claim:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'mark_ready_for_claim'
    AND ik.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN v_existing_payload || jsonb_build_object(
      'delivery_pin', NULL,
      'idempotent_replay', true
    );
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

  IF v_cert.depth < 1 OR v_cert.parent_id IS NULL THEN
    RAISE EXCEPTION 'raw parent blocks (depth 0) cannot be released directly to final consumers'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_cert.status NOT IN ('active', 'ready_for_claim') THEN
    RAISE EXCEPTION 'certificate is not eligible for consumer delivery PIN (status: %)', v_cert.status
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transfers t
    WHERE t.certificate_id = v_cert.id
      AND t.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'certificate has a pending custody transfer' USING ERRCODE = 'P0001';
  END IF;

  v_was_ready := (v_cert.status = 'ready_for_claim');

  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 64 THEN
      RAISE EXCEPTION 'random PIN generation exceeded maximum attempts' USING ERRCODE = '54000';
    END IF;
    v_bytes := extensions.gen_random_bytes(4);
    v_rand_uint := (get_byte(v_bytes, 0)::bigint << 24)
                | (get_byte(v_bytes, 1)::bigint << 16)
                | (get_byte(v_bytes, 2)::bigint << 8)
                | get_byte(v_bytes, 3)::bigint;
    EXIT WHEN v_rand_uint < 4294000000::bigint;
  END LOOP;

  v_pin := lpad((v_rand_uint % 1000000)::text, 6, '0');
  v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf', 10));

  UPDATE public.certificates
  SET
    status = 'ready_for_claim',
    claim_token_hash = v_pin_hash,
    claim_ready_at = v_now,
    claim_ready_by = v_uid,
    claim_ready_company_id = v_company.id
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
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    CASE
      WHEN v_was_ready THEN 'certificate_claim_pin_reissued'
      ELSE 'certificate_ready_for_claim'
    END,
    v_uid,
    v_company.id,
    v_cert.current_stage,
    v_cert.current_stage,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'reissued', v_was_ready,
      'seller_stage', v_company.role::text
    )
  );

  v_stored_payload := jsonb_build_object(
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'ready_for_claim',
    'claim_ready_at', v_now,
    'reissued', v_was_ready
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
    'mark_ready_for_claim',
    v_stored_payload
  );

  RETURN v_stored_payload || jsonb_build_object(
    'delivery_pin', v_pin,
    'idempotent_replay', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.mark_ready_for_claim(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_ready_for_claim(uuid, uuid) TO authenticated;

-- 4. B2B Seller RPC: cancel consumer delivery readiness before claim (reverts status to active)
CREATE OR REPLACE FUNCTION public.cancel_ready_for_claim(
  p_certificate_id uuid,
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
  v_cert public.certificates%ROWTYPE;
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

  IF v_company.role NOT IN ('beneficiamento', 'distribuidora', 'loja') THEN
    RAISE EXCEPTION 'only beneficiamento, distribuidora, or loja can cancel consumer delivery readiness'
      USING ERRCODE = '42501';
  END IF;

  IF p_certificate_id IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'certificate_id and idempotency_key are required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext(v_company.id::text || ':cancel_ready_for_claim:' || p_idempotency_key::text)
  );

  SELECT ik.response_payload
  INTO v_existing_payload
  FROM public.idempotency_keys ik
  WHERE ik.company_id = v_company.id
    AND ik.operation = 'cancel_ready_for_claim'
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

  IF v_cert.status <> 'ready_for_claim' THEN
    RAISE EXCEPTION 'certificate is not awaiting consumer claim (status: %)', v_cert.status
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.certificates
  SET
    status = 'active',
    claim_token_hash = NULL,
    claim_ready_at = NULL,
    claim_ready_by = NULL,
    claim_ready_company_id = NULL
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
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'certificate_claim_cancelled',
    v_uid,
    v_company.id,
    v_cert.current_stage,
    v_cert.current_stage,
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'seller_stage', v_company.role::text
    )
  );

  v_payload := jsonb_build_object(
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'status', 'active'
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
    'cancel_ready_for_claim',
    v_payload
  );

  RETURN v_payload || jsonb_build_object('idempotent_replay', false);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_ready_for_claim(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_ready_for_claim(uuid, uuid) TO authenticated;

-- 5. Service-Role-Only Consumer Claim RPC (atomic single-use lock via FOR UPDATE + UNIQUE certificate_id)
CREATE OR REPLACE FUNCTION public.claim_certificate_public(
  p_code text,
  p_pin text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text;
  v_pin text;
  v_cert public.certificates%ROWTYPE;
  v_existing_claim public.consumer_claims%ROWTYPE;
  v_claimed_at timestamptz := now();
  v_seller_company_id uuid;
  v_from_stage public.chain_stage;
BEGIN
  v_code := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
  v_pin := regexp_replace(coalesce(p_pin, ''), '[^0-9]', '', 'g');

  IF char_length(v_code) NOT IN (10, 12) OR NOT public.is_valid_damm(v_code) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_code',
      'certificate_code', v_code
    );
  END IF;

  IF v_pin !~ '^[0-9]{6}$' THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_pin_format',
      'certificate_code', v_code
    );
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.certificate_code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'not_found',
      'certificate_code', v_code
    );
  END IF;

  SELECT *
  INTO v_existing_claim
  FROM public.consumer_claims cc
  WHERE cc.certificate_id = v_cert.id;

  IF v_cert.status = 'claimed' OR FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'already_claimed',
      'certificate_id', v_cert.id,
      'certificate_code', v_cert.certificate_code,
      'claimed_at', COALESCE(v_existing_claim.claimed_at, v_cert.updated_at)
    );
  END IF;

  IF v_cert.status <> 'ready_for_claim' OR v_cert.claim_token_hash IS NULL THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'not_ready_for_claim',
      'certificate_id', v_cert.id,
      'certificate_code', v_cert.certificate_code,
      'current_status', v_cert.status::text
    );
  END IF;

  IF extensions.crypt(v_pin, v_cert.claim_token_hash) IS DISTINCT FROM v_cert.claim_token_hash THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_pin',
      'certificate_id', v_cert.id,
      'certificate_code', v_cert.certificate_code
    );
  END IF;

  v_seller_company_id := COALESCE(v_cert.claim_ready_company_id, v_cert.current_custodian_company_id);
  v_from_stage := v_cert.current_stage;

  INSERT INTO public.consumer_claims (
    certificate_id,
    seller_company_id,
    seller_stage,
    claimed_at,
    claim_source
  )
  VALUES (
    v_cert.id,
    v_seller_company_id,
    v_from_stage,
    v_claimed_at,
    'public_web'
  );

  UPDATE public.certificates
  SET
    status = 'claimed',
    current_stage = 'consumidor_final',
    claim_token_hash = NULL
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
    metadata
  )
  VALUES (
    'certificate',
    v_cert.id,
    v_cert.root_id,
    'consumer_claimed',
    NULL,
    v_seller_company_id,
    v_from_stage,
    'consumidor_final',
    jsonb_build_object(
      'certificate_code', v_cert.certificate_code,
      'seller_stage', v_from_stage::text,
      'claimed_at', v_claimed_at
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'reason', 'claimed',
    'certificate_id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'claimed_at', v_claimed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_certificate_public(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_certificate_public(text, text) TO service_role;

-- 6. Extend Service-Role-Only Public Provenance Lookup with sanitized claim_info (STABLE, no SET LOCAL)
CREATE OR REPLACE FUNCTION public.lookup_certificate_public(
  p_code text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text;
  v_cert public.certificates%ROWTYPE;
  v_claim_row public.consumer_claims%ROWTYPE;
  v_claim_seller_json jsonb;
  v_claim_info_json jsonb;
  v_lineage_cert_ids uuid[];
  v_target_json jsonb;
  v_root_json jsonb;
  v_parent_json jsonb;
  v_ancestors_json jsonb;
  v_origin_company_json jsonb;
  v_custodian_company_json jsonb;
  v_direct_children_json jsonb;
  v_direct_children_count integer;
  v_pending_transfer_json jsonb;
  v_timeline_json jsonb;
  v_visited_stages public.chain_stage[];
  v_skipped_stages text[] := ARRAY[]::text[];
  v_is_direct_domestic_sale boolean := false;
  v_retroactive_warnings_json jsonb := '[]'::jsonb;
BEGIN
  v_code := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');

  IF char_length(v_code) NOT IN (10, 12) OR NOT public.is_valid_damm(v_code) THEN
    RETURN jsonb_build_object(
      'found', false,
      'reason', 'invalid_code',
      'certificate_code', v_code
    );
  END IF;

  SELECT *
  INTO v_cert
  FROM public.certificates c
  WHERE c.certificate_code = v_code;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'reason', 'not_found',
      'certificate_code', v_code
    );
  END IF;

  SELECT *
  INTO v_claim_row
  FROM public.consumer_claims cc
  WHERE cc.certificate_id = v_cert.id;

  IF COALESCE(v_claim_row.seller_company_id, v_cert.claim_ready_company_id) IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', co.id,
      'trade_name', co.trade_name,
      'role', co.role::text,
      'municipality', co.municipality,
      'state_uf', co.state_uf,
      'status', co.status::text
    )
    INTO v_claim_seller_json
    FROM public.companies co
    WHERE co.id = COALESCE(v_claim_row.seller_company_id, v_cert.claim_ready_company_id);
  ELSE
    v_claim_seller_json := NULL;
  END IF;

  v_claim_info_json := jsonb_build_object(
    'is_claimed', (v_cert.status::text = 'claimed' OR v_claim_row.id IS NOT NULL),
    'is_ready_for_claim', (v_cert.status::text = 'ready_for_claim'),
    'claim_ready_at', v_cert.claim_ready_at,
    'claimed_at', CASE
      WHEN v_claim_row.id IS NOT NULL THEN v_claim_row.claimed_at
      WHEN v_cert.status::text = 'claimed' THEN v_cert.updated_at
      ELSE NULL
    END,
    'seller_company', v_claim_seller_json
  );

  WITH RECURSIVE anc AS (
    SELECT c.id, c.parent_id, c.depth, 0 AS hops
    FROM public.certificates c
    WHERE c.id = v_cert.id

    UNION ALL

    SELECT p.id, p.parent_id, p.depth, a.hops + 1
    FROM public.certificates p
    JOIN anc a ON p.id = a.parent_id
    WHERE a.hops < 12
  )
  CYCLE id SET is_cycle USING path
  SELECT
    COALESCE(array_agg(anc.id) FILTER (WHERE NOT anc.is_cycle), ARRAY[v_cert.id]),
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'certificate_code', c.certificate_code,
          'parent_id', c.parent_id,
          'root_id', c.root_id,
          'depth', c.depth,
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
          'created_at', c.created_at,
          'updated_at', c.updated_at
        )
        ORDER BY c.depth ASC
      ) FILTER (WHERE NOT anc.is_cycle AND c.id <> v_cert.id),
      '[]'::jsonb
    )
  INTO v_lineage_cert_ids, v_ancestors_json
  FROM anc
  JOIN public.certificates c ON c.id = anc.id;

  v_target_json := jsonb_build_object(
    'id', v_cert.id,
    'certificate_code', v_cert.certificate_code,
    'parent_id', v_cert.parent_id,
    'root_id', v_cert.root_id,
    'depth', v_cert.depth,
    'current_stage', v_cert.current_stage::text,
    'status', v_cert.status::text,
    'initial_weight_kg', v_cert.initial_weight_kg,
    'allocated_weight_kg', v_cert.allocated_weight_kg,
    'waste_weight_kg', v_cert.waste_weight_kg,
    'area_m2', v_cert.area_m2,
    'thickness_mm', v_cert.thickness_mm,
    'dimensions_cm', v_cert.dimensions_cm,
    'piece_count', v_cert.piece_count,
    'stone_variety', v_cert.stone_variety,
    'quarry_lot_ref', v_cert.quarry_lot_ref,
    'created_at', v_cert.created_at,
    'updated_at', v_cert.updated_at
  );

  SELECT jsonb_build_object(
    'id', c.id,
    'certificate_code', c.certificate_code,
    'parent_id', c.parent_id,
    'root_id', c.root_id,
    'depth', c.depth,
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
    'created_at', c.created_at,
    'updated_at', c.updated_at
  )
  INTO v_root_json
  FROM public.certificates c
  WHERE c.id = v_cert.root_id;

  IF v_cert.parent_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', c.id,
      'certificate_code', c.certificate_code,
      'parent_id', c.parent_id,
      'root_id', c.root_id,
      'depth', c.depth,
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
      'created_at', c.created_at,
      'updated_at', c.updated_at
    )
    INTO v_parent_json
    FROM public.certificates c
    WHERE c.id = v_cert.parent_id;
  ELSE
    v_parent_json := NULL;
  END IF;

  SELECT jsonb_build_object(
    'id', co.id,
    'trade_name', co.trade_name,
    'role', co.role::text,
    'municipality', co.municipality,
    'state_uf', co.state_uf,
    'status', co.status::text
  )
  INTO v_origin_company_json
  FROM public.companies co
  WHERE co.id = v_cert.origin_company_id;

  SELECT jsonb_build_object(
    'id', co.id,
    'trade_name', co.trade_name,
    'role', co.role::text,
    'municipality', co.municipality,
    'state_uf', co.state_uf,
    'status', co.status::text
  )
  INTO v_custodian_company_json
  FROM public.companies co
  WHERE co.id = v_cert.current_custodian_company_id;

  SELECT
    count(*)::integer,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'certificate_code', c.certificate_code,
          'parent_id', c.parent_id,
          'root_id', c.root_id,
          'depth', c.depth,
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
          'created_at', c.created_at,
          'updated_at', c.updated_at
        )
        ORDER BY c.created_at ASC, c.id ASC
      ),
      '[]'::jsonb
    )
  INTO v_direct_children_count, v_direct_children_json
  FROM public.certificates c
  WHERE c.parent_id = v_cert.id;

  SELECT jsonb_build_object(
    'id', t.id,
    'status', t.status::text,
    'from_stage', t.from_stage::text,
    'to_stage', t.to_stage::text,
    'initiated_at', t.initiated_at,
    'from_company', jsonb_build_object(
      'id', fc.id,
      'trade_name', fc.trade_name,
      'role', fc.role::text,
      'municipality', fc.municipality,
      'state_uf', fc.state_uf,
      'status', fc.status::text
    ),
    'to_company', jsonb_build_object(
      'id', tc.id,
      'trade_name', tc.trade_name,
      'role', tc.role::text,
      'municipality', tc.municipality,
      'state_uf', tc.state_uf,
      'status', tc.status::text
    )
  )
  INTO v_pending_transfer_json
  FROM public.transfers t
  JOIN public.companies fc ON fc.id = t.from_company_id
  JOIN public.companies tc ON tc.id = t.to_company_id
  WHERE t.certificate_id = v_cert.id
    AND t.status = 'pending'
  ORDER BY t.initiated_at DESC
  LIMIT 1;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ce.id,
        'event_type', ce.event_type,
        'certificate_id', ce.certificate_id,
        'certificate_code', lc.certificate_code,
        'certificate_depth', lc.depth,
        'from_stage', ce.from_stage::text,
        'to_stage', ce.to_stage::text,
        'created_at', ce.created_at,
        'actor_company', CASE
          WHEN ac.id IS NOT NULL THEN jsonb_build_object(
            'id', ac.id,
            'trade_name', ac.trade_name,
            'role', ac.role::text,
            'municipality', ac.municipality,
            'state_uf', ac.state_uf,
            'status', ac.status::text
          )
          ELSE NULL
        END,
        'from_company', CASE
          WHEN fc.id IS NOT NULL THEN jsonb_build_object(
            'id', fc.id,
            'trade_name', fc.trade_name,
            'role', fc.role::text,
            'municipality', fc.municipality,
            'state_uf', fc.state_uf,
            'status', fc.status::text
          )
          ELSE NULL
        END,
        'to_company', CASE
          WHEN tc.id IS NOT NULL THEN jsonb_build_object(
            'id', tc.id,
            'trade_name', tc.trade_name,
            'role', tc.role::text,
            'municipality', tc.municipality,
            'state_uf', tc.state_uf,
            'status', tc.status::text
          )
          ELSE NULL
        END,
        'skipped_stages', CASE
          WHEN t.id IS NOT NULL AND t.from_stage = 'beneficiamento' AND t.to_stage = 'distribuidora'
            THEN '["importadora"]'::jsonb
          WHEN t.id IS NOT NULL AND t.from_stage = 'beneficiamento' AND t.to_stage = 'loja'
            THEN '["importadora","distribuidora"]'::jsonb
          WHEN t.id IS NOT NULL AND t.from_stage = 'importadora' AND t.to_stage = 'loja'
            THEN '["distribuidora"]'::jsonb
          ELSE '[]'::jsonb
        END
      )
      ORDER BY ce.created_at ASC, ce.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_timeline_json
  FROM public.chain_events ce
  JOIN public.certificates lc ON lc.id = ce.certificate_id
  LEFT JOIN public.companies ac ON ac.id = ce.actor_company_id
  LEFT JOIN public.transfers t ON t.id = ce.related_transfer_id
  LEFT JOIN public.companies fc ON fc.id = t.from_company_id
  LEFT JOIN public.companies tc ON tc.id = t.to_company_id
  WHERE ce.event_scope = 'certificate'
    AND ce.certificate_id = ANY(v_lineage_cert_ids);

  SELECT COALESCE(array_agg(DISTINCT stage_val), ARRAY[v_cert.current_stage])
  INTO v_visited_stages
  FROM (
    SELECT v_cert.current_stage AS stage_val
    UNION
    SELECT t.from_stage AS stage_val
    FROM public.transfers t
    WHERE t.certificate_id = ANY(v_lineage_cert_ids)
      AND t.status = 'accepted'
    UNION
    SELECT t.to_stage AS stage_val
    FROM public.transfers t
    WHERE t.certificate_id = ANY(v_lineage_cert_ids)
      AND t.status = 'accepted'
  ) visited;

  IF EXISTS (
    SELECT 1
    FROM public.transfers t
    WHERE t.certificate_id = ANY(v_lineage_cert_ids)
      AND t.status = 'accepted'
      AND t.from_stage = 'beneficiamento'
      AND t.to_stage IN ('distribuidora', 'loja')
  ) OR (
    v_cert.current_stage IN ('distribuidora', 'loja', 'consumidor_final')
    AND NOT ('importadora'::public.chain_stage = ANY(v_visited_stages))
  ) THEN
    v_skipped_stages := array_append(v_skipped_stages, 'importadora');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.transfers t
    WHERE t.certificate_id = ANY(v_lineage_cert_ids)
      AND t.status = 'accepted'
      AND t.from_stage IN ('beneficiamento', 'importadora')
      AND t.to_stage = 'loja'
  ) OR (
    v_cert.current_stage IN ('loja', 'consumidor_final')
    AND NOT ('distribuidora'::public.chain_stage = ANY(v_visited_stages))
  ) THEN
    v_skipped_stages := array_append(v_skipped_stages, 'distribuidora');
  END IF;

  v_is_direct_domestic_sale := ('importadora' = ANY(v_skipped_stages));

  IF v_cert.status::text <> 'claimed' THEN
    WITH lineage_companies AS (
      SELECT c.origin_company_id AS company_id
      FROM public.certificates c
      WHERE c.id = ANY(v_lineage_cert_ids)
      UNION
      SELECT c.issuer_company_id AS company_id
      FROM public.certificates c
      WHERE c.id = ANY(v_lineage_cert_ids)
      UNION
      SELECT c.current_custodian_company_id AS company_id
      FROM public.certificates c
      WHERE c.id = ANY(v_lineage_cert_ids)
      UNION
      SELECT t.from_company_id AS company_id
      FROM public.transfers t
      WHERE t.certificate_id = ANY(v_lineage_cert_ids)
        AND t.status = 'accepted'
      UNION
      SELECT t.to_company_id AS company_id
      FROM public.transfers t
      WHERE t.certificate_id = ANY(v_lineage_cert_ids)
        AND t.status = 'accepted'
    )
    SELECT COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'company_id', co.id,
          'trade_name', co.trade_name,
          'role', co.role::text,
          'municipality', co.municipality,
          'state_uf', co.state_uf,
          'warning_note', co.public_suspension_warning_note,
          'suspension_reason', co.suspension_reason,
          'updated_at', co.public_suspension_warning_updated_at
        )
        ORDER BY co.public_suspension_warning_updated_at DESC NULLS LAST, co.trade_name ASC, co.id ASC
      ),
      '[]'::jsonb
    )
    INTO v_retroactive_warnings_json
    FROM lineage_companies lc
    JOIN public.companies co ON co.id = lc.company_id
    WHERE co.status = 'suspended'
      AND co.public_suspension_warning = true;
  ELSE
    v_retroactive_warnings_json := '[]'::jsonb;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'certificate', v_target_json,
    'origin_company', v_origin_company_json,
    'current_custodian', v_custodian_company_json,
    'root_certificate', v_root_json,
    'parent_certificate', v_parent_json,
    'ancestors', v_ancestors_json,
    'direct_children_count', v_direct_children_count,
    'direct_children', v_direct_children_json,
    'pending_transfer', v_pending_transfer_json,
    'timeline', v_timeline_json,
    'skipped_stages', to_jsonb(v_skipped_stages),
    'is_direct_domestic_sale', v_is_direct_domestic_sale,
    'retroactive_warnings', v_retroactive_warnings_json,
    'claim_info', v_claim_info_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_certificate_public(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_certificate_public(text) TO service_role;
