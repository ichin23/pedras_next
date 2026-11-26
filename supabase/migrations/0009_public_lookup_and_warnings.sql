-- Phase 5 Migration 0009: Retroactive Public Suspension Warnings (GOV-05) & Service-Role Public Provenance Lookup (VERIF-02, VERIF-03)

-- 1. Extend public.companies with GOV-05 retroactive public suspension warning columns
ALTER TABLE public.companies
  ADD COLUMN public_suspension_warning boolean NOT NULL DEFAULT false,
  ADD COLUMN public_suspension_warning_note text,
  ADD COLUMN public_suspension_warning_updated_at timestamptz,
  ADD COLUMN public_suspension_warning_updated_by uuid REFERENCES auth.users(id);

ALTER TABLE public.companies
  ADD CONSTRAINT chk_companies_warning_note_when_enabled CHECK (
    NOT public_suspension_warning
    OR (
      public_suspension_warning_note IS NOT NULL
      AND char_length(btrim(public_suspension_warning_note)) >= 5
    )
  );

CREATE INDEX idx_companies_public_suspension_warning
  ON public.companies (id)
  WHERE status = 'suspended' AND public_suspension_warning = true;

-- 2. Central Admin RPC: toggle retroactive public suspension warning without mutating historical chain_events
CREATE OR REPLACE FUNCTION public.admin_set_suspension_warning(
  p_company_id uuid,
  p_enabled boolean,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_company public.companies%ROWTYPE;
  v_previous_warning boolean;
  v_previous_note text;
  v_note text;
  v_updated_at timestamptz;
BEGIN
  v_uid := (SELECT auth.uid());
  IF v_uid IS NULL OR NOT (SELECT public.is_platform_admin()) THEN
    RAISE EXCEPTION 'platform admin privileges required' USING ERRCODE = '42501';
  END IF;

  IF p_company_id IS NULL OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'company_id and enabled are required' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_company
  FROM public.companies c
  WHERE c.id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'company not found' USING ERRCODE = 'P0002';
  END IF;

  v_previous_warning := v_company.public_suspension_warning;
  v_previous_note := v_company.public_suspension_warning_note;
  v_updated_at := now();

  IF p_enabled = true THEN
    IF v_company.status <> 'suspended' THEN
      RAISE EXCEPTION 'public retroactive warning can only be enabled on suspended companies' USING ERRCODE = 'P0001';
    END IF;

    v_note := btrim(coalesce(p_note, ''));
    IF char_length(v_note) < 5 OR char_length(v_note) > 500 THEN
      RAISE EXCEPTION 'public warning note must contain between 5 and 500 characters' USING ERRCODE = '22023';
    END IF;

    UPDATE public.companies
    SET
      public_suspension_warning = true,
      public_suspension_warning_note = v_note,
      public_suspension_warning_updated_at = v_updated_at,
      public_suspension_warning_updated_by = v_uid
    WHERE id = p_company_id;
  ELSE
    v_note := NULLIF(btrim(coalesce(p_note, '')), '');
    IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
      RAISE EXCEPTION 'public warning note must contain between 5 and 500 characters' USING ERRCODE = '22023';
    END IF;

    UPDATE public.companies
    SET
      public_suspension_warning = false,
      public_suspension_warning_note = NULL,
      public_suspension_warning_updated_at = v_updated_at,
      public_suspension_warning_updated_by = v_uid
    WHERE id = p_company_id;
  END IF;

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
    CASE
      WHEN p_enabled THEN 'company_suspension_warning_enabled'
      ELSE 'company_suspension_warning_disabled'
    END,
    v_uid,
    jsonb_build_object(
      'role', v_company.role::text,
      'note', v_note,
      'previous_warning', v_previous_warning,
      'previous_note', v_previous_note
    )
  );

  RETURN jsonb_build_object(
    'company_id', p_company_id,
    'status', v_company.status::text,
    'public_suspension_warning', p_enabled,
    'public_suspension_warning_note', CASE WHEN p_enabled THEN v_note ELSE NULL END,
    'updated_at', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_suspension_warning(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_suspension_warning(uuid, boolean, text) TO authenticated;

-- 3. Service-Role-Only Public Provenance Lookup RPC (Zero anon/authenticated table or RPC access)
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
    'retroactive_warnings', v_retroactive_warnings_json
  );
END;
$$;

REVOKE ALL ON FUNCTION public.lookup_certificate_public(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_certificate_public(text) TO service_role;
