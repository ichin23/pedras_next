-- Phase 3 Migration 0005: Certificates, Transfers, Idempotency Keys, Feistel + Damm Generator & SELECT-Only RLS

CREATE TYPE public.certificate_status AS ENUM (
  'active',
  'in_transit',
  'partially_split',
  'split_exhausted',
  'ready_for_claim',
  'claimed',
  'revoked'
);

CREATE TYPE public.transfer_status AS ENUM (
  'pending',
  'accepted',
  'rejected',
  'cancelled'
);

CREATE SEQUENCE public.certificate_code_seq
  START WITH 1
  INCREMENT BY 1
  NO MAXVALUE
  CACHE 1;

REVOKE ALL ON SEQUENCE public.certificate_code_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.compute_damm_check_digit(p_payload text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
STRICT
SET search_path = ''
AS $$
DECLARE
  v_table constant smallint[10][10] := ARRAY[
    ARRAY[0, 3, 1, 7, 5, 9, 8, 6, 4, 2],
    ARRAY[7, 0, 9, 2, 1, 5, 4, 8, 6, 3],
    ARRAY[4, 2, 0, 6, 8, 7, 1, 3, 5, 9],
    ARRAY[1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
    ARRAY[6, 1, 2, 3, 0, 4, 5, 9, 7, 8],
    ARRAY[3, 6, 7, 4, 2, 0, 9, 5, 8, 1],
    ARRAY[5, 8, 6, 9, 7, 2, 0, 1, 3, 4],
    ARRAY[8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
    ARRAY[9, 4, 3, 8, 6, 1, 7, 2, 0, 5],
    ARRAY[2, 5, 8, 1, 4, 3, 6, 7, 9, 0]
  ];
  v_interim integer := 0;
  v_len integer;
  v_digit integer;
  i integer;
BEGIN
  IF p_payload !~ '^[0-9]+$' THEN
    RAISE EXCEPTION 'certificate payload must contain digits only' USING ERRCODE = '22023';
  END IF;

  v_len := char_length(p_payload);
  FOR i IN 1..v_len LOOP
    v_digit := ascii(substr(p_payload, i, 1)) - 48;
    v_interim := v_table[v_interim + 1][v_digit + 1];
  END LOOP;

  RETURN v_interim::text;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_damm_check_digit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compute_damm_check_digit(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.generate_certificate_code(p_length integer DEFAULT 10)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_payload_len integer;
  v_domain bigint;
  v_half_bits integer;
  v_half_mask bigint;
  v_seq bigint;
  v_val bigint;
  v_attempts integer := 0;
  v_l bigint;
  v_r bigint;
  v_next_l bigint;
  v_round_in bigint;
  v_mix bigint;
  v_keys constant bigint[4] := ARRAY[314159::bigint, 271828::bigint, 161803::bigint, 141421::bigint];
  r integer;
  v_payload text;
BEGIN
  IF p_length IS NULL OR p_length NOT IN (10, 12) THEN
    RAISE EXCEPTION 'certificate code length must be 10 or 12' USING ERRCODE = '22023';
  END IF;

  IF p_length = 10 THEN
    v_payload_len := 9;
    v_domain := 1000000000::bigint;
    v_half_bits := 15;
    v_half_mask := 32767::bigint;
  ELSE
    v_payload_len := 11;
    v_domain := 100000000000::bigint;
    v_half_bits := 19;
    v_half_mask := 524287::bigint;
  END IF;

  v_seq := nextval('public.certificate_code_seq') - 1;
  IF v_seq < 0 OR v_seq >= v_domain THEN
    RAISE EXCEPTION 'certificate code sequence exhausted' USING ERRCODE = '54000';
  END IF;

  v_val := v_seq;
  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 128 THEN
      RAISE EXCEPTION 'certificate code permutation exceeded maximum cycle-walk attempts' USING ERRCODE = '54000';
    END IF;

    v_l := (v_val >> v_half_bits) & v_half_mask;
    v_r := v_val & v_half_mask;

    FOR r IN 1..4 LOOP
      v_round_in := (v_r # v_keys[r]) & 1048575::bigint;
      v_mix := (((v_round_in * 1103515245::bigint + 12345::bigint) >> 7) # (v_round_in * 2654435761::bigint)) & v_half_mask;
      v_next_l := v_r;
      v_r := v_l # v_mix;
      v_l := v_next_l;
    END LOOP;

    v_val := (v_l << v_half_bits) | v_r;
    EXIT WHEN v_val < v_domain;
  END LOOP;

  v_payload := lpad(v_val::text, v_payload_len, '0');
  RETURN v_payload || public.compute_damm_check_digit(v_payload);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_certificate_code(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_certificate_code(integer) TO service_role;

CREATE TABLE public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_code text NOT NULL UNIQUE CHECK (
    certificate_code ~ '^[0-9]+$'
    AND char_length(certificate_code) IN (10, 12)
    AND public.is_valid_damm(certificate_code)
  ),
  parent_id uuid REFERENCES public.certificates(id),
  root_id uuid NOT NULL REFERENCES public.certificates(id),
  depth smallint NOT NULL DEFAULT 0 CHECK (depth >= 0 AND depth <= 10),
  origin_company_id uuid NOT NULL REFERENCES public.companies(id),
  issuer_company_id uuid NOT NULL REFERENCES public.companies(id),
  current_custodian_company_id uuid NOT NULL REFERENCES public.companies(id),
  current_stage public.chain_stage NOT NULL,
  status public.certificate_status NOT NULL DEFAULT 'active',
  initial_weight_kg numeric(12,3) NOT NULL CHECK (initial_weight_kg > 0),
  allocated_weight_kg numeric(12,3) NOT NULL DEFAULT 0 CHECK (allocated_weight_kg >= 0),
  waste_weight_kg numeric(12,3) NOT NULL DEFAULT 0 CHECK (waste_weight_kg >= 0),
  area_m2 numeric(12,3) CHECK (area_m2 IS NULL OR area_m2 > 0),
  thickness_mm numeric(6,2) CHECK (thickness_mm IS NULL OR thickness_mm > 0),
  dimensions_cm text CHECK (dimensions_cm IS NULL OR char_length(btrim(dimensions_cm)) > 0),
  piece_count integer CHECK (piece_count IS NULL OR piece_count > 0),
  stone_variety text NOT NULL CHECK (char_length(btrim(stone_variety)) >= 2),
  quarry_lot_ref text CHECK (quarry_lot_ref IS NULL OR char_length(btrim(quarry_lot_ref)) >= 2),
  notes text,
  evidence_photo_path text,
  claim_token_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_certificates_no_self_parent CHECK (parent_id IS DISTINCT FROM id),
  CONSTRAINT chk_certificates_mass_balance CHECK (allocated_weight_kg + waste_weight_kg <= initial_weight_kg),
  CONSTRAINT chk_certificates_root_depth CHECK (
    (depth = 0 AND parent_id IS NULL AND root_id = id)
    OR (depth > 0 AND parent_id IS NOT NULL AND root_id <> id)
  )
);

CREATE INDEX idx_certificates_parent_id
  ON public.certificates (parent_id);
CREATE INDEX idx_certificates_root_id
  ON public.certificates (root_id);
CREATE INDEX idx_certificates_origin_company
  ON public.certificates (origin_company_id);
CREATE INDEX idx_certificates_issuer_company
  ON public.certificates (issuer_company_id);
CREATE INDEX idx_certificates_custodian_status
  ON public.certificates (current_custodian_company_id, status);

CREATE OR REPLACE FUNCTION public.prevent_certificate_origin_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.certificate_code IS DISTINCT FROM OLD.certificate_code
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.root_id IS DISTINCT FROM OLD.root_id
     OR NEW.depth IS DISTINCT FROM OLD.depth
     OR NEW.origin_company_id IS DISTINCT FROM OLD.origin_company_id
     OR NEW.issuer_company_id IS DISTINCT FROM OLD.issuer_company_id
     OR NEW.initial_weight_kg IS DISTINCT FROM OLD.initial_weight_kg THEN
    RAISE EXCEPTION 'certificate origin attributes are immutable' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_certificate_origin_mutation() FROM PUBLIC, anon;

CREATE TRIGGER trg_certificates_immutable_origin
  BEFORE UPDATE ON public.certificates
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_certificate_origin_mutation();

CREATE TABLE public.transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_id uuid NOT NULL REFERENCES public.certificates(id),
  from_company_id uuid NOT NULL REFERENCES public.companies(id),
  to_company_id uuid NOT NULL REFERENCES public.companies(id),
  from_stage public.chain_stage NOT NULL,
  to_stage public.chain_stage NOT NULL,
  status public.transfer_status NOT NULL DEFAULT 'pending',
  initiated_by uuid NOT NULL REFERENCES auth.users(id),
  confirmed_by uuid REFERENCES auth.users(id),
  cancelled_by uuid REFERENCES auth.users(id),
  rejected_by uuid REFERENCES auth.users(id),
  dispatch_note text,
  rejection_reason text,
  initiated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_transfers_distinct_companies CHECK (from_company_id <> to_company_id),
  CONSTRAINT chk_transfers_rejection_reason_required CHECK (
    status <> 'rejected'
    OR (rejection_reason IS NOT NULL AND char_length(btrim(rejection_reason)) > 0)
  )
);

CREATE UNIQUE INDEX uq_transfers_one_pending_per_cert
  ON public.transfers (certificate_id)
  WHERE status = 'pending';

CREATE INDEX idx_transfers_from_company_status
  ON public.transfers (from_company_id, status, initiated_at DESC);
CREATE INDEX idx_transfers_to_company_status
  ON public.transfers (to_company_id, status, initiated_at DESC);
CREATE INDEX idx_transfers_certificate_id
  ON public.transfers (certificate_id, initiated_at DESC);

CREATE TABLE public.idempotency_keys (
  idempotency_key uuid NOT NULL,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  operation text NOT NULL CHECK (char_length(btrim(operation)) > 0),
  response_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, operation, idempotency_key)
);

ALTER TABLE public.chain_events
  ADD CONSTRAINT fk_chain_events_certificate_id
    FOREIGN KEY (certificate_id) REFERENCES public.certificates(id),
  ADD CONSTRAINT fk_chain_events_root_id
    FOREIGN KEY (root_id) REFERENCES public.certificates(id),
  ADD CONSTRAINT fk_chain_events_related_transfer_id
    FOREIGN KEY (related_transfer_id) REFERENCES public.transfers(id);

CREATE INDEX idx_chain_events_related_transfer
  ON public.chain_events (related_transfer_id)
  WHERE related_transfer_id IS NOT NULL;

-- Zero anon access and strict SELECT-only RLS for authenticated actors

REVOKE ALL ON public.certificates, public.transfers, public.idempotency_keys FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.certificates, public.transfers, public.idempotency_keys FROM authenticated;
REVOKE SELECT ON public.idempotency_keys FROM authenticated;
GRANT SELECT ON public.certificates, public.transfers TO authenticated;

ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY transfers_select_scoped
  ON public.transfers
  FOR SELECT
  TO authenticated
  USING (
    from_company_id = (SELECT public.current_user_company_id())
    OR to_company_id = (SELECT public.current_user_company_id())
    OR (SELECT public.is_platform_admin())
  );

CREATE POLICY certificates_select_scoped
  ON public.certificates
  FOR SELECT
  TO authenticated
  USING (
    origin_company_id = (SELECT public.current_user_company_id())
    OR issuer_company_id = (SELECT public.current_user_company_id())
    OR current_custodian_company_id = (SELECT public.current_user_company_id())
    OR EXISTS (
      SELECT 1
      FROM public.transfers t
      WHERE t.certificate_id = certificates.id
        AND t.status = 'pending'
        AND (
          t.to_company_id = (SELECT public.current_user_company_id())
          OR t.from_company_id = (SELECT public.current_user_company_id())
        )
    )
    OR (SELECT public.is_platform_admin())
  );

CREATE POLICY chain_events_select_certificate_scoped
  ON public.chain_events
  FOR SELECT
  TO authenticated
  USING (
    (
      event_scope = 'certificate'
      AND EXISTS (
        SELECT 1
        FROM public.certificates c
        WHERE c.id = chain_events.certificate_id
      )
    )
    OR (SELECT public.is_platform_admin())
  );

CREATE POLICY idempotency_keys_select_admin
  ON public.idempotency_keys
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_platform_admin())
  );
