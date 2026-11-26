-- Phase 4 Migration 0007: Quartzite Yield Parameters & Append-Only Certificate Splits Ledger

CREATE TABLE public.stone_yield_params (
  code text PRIMARY KEY CHECK (char_length(btrim(code)) >= 2),
  description text NOT NULL CHECK (char_length(btrim(description)) >= 2),
  min_density_kg_m3 numeric(8,2) NOT NULL CHECK (min_density_kg_m3 > 0),
  nominal_density_kg_m3 numeric(8,2) NOT NULL CHECK (nominal_density_kg_m3 >= min_density_kg_m3),
  max_density_kg_m3 numeric(8,2) NOT NULL CHECK (max_density_kg_m3 >= nominal_density_kg_m3),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.stone_yield_params (
  code,
  description,
  min_density_kg_m3,
  nominal_density_kg_m3,
  max_density_kg_m3,
  is_active
)
VALUES (
  'default_quartzite',
  'Quartzito Pedra de São Thomé — faixa física padrão de densidade aparente',
  2200.00,
  2650.00,
  3100.00,
  true
)
ON CONFLICT (code) DO NOTHING;

REVOKE ALL ON public.stone_yield_params FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.stone_yield_params FROM authenticated;
GRANT SELECT ON public.stone_yield_params TO authenticated;

ALTER TABLE public.stone_yield_params ENABLE ROW LEVEL SECURITY;

CREATE POLICY stone_yield_params_select_authenticated
  ON public.stone_yield_params
  FOR SELECT
  TO authenticated
  USING (true);

CREATE TABLE public.certificate_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  split_batch_id uuid NOT NULL,
  parent_certificate_id uuid NOT NULL REFERENCES public.certificates(id),
  child_certificate_id uuid NOT NULL UNIQUE REFERENCES public.certificates(id),
  root_id uuid NOT NULL REFERENCES public.certificates(id),
  actor_company_id uuid NOT NULL REFERENCES public.companies(id),
  actor_user_id uuid NOT NULL REFERENCES auth.users(id),
  allocated_weight_kg numeric(12,3) NOT NULL CHECK (allocated_weight_kg > 0),
  batch_waste_weight_kg numeric(12,3) NOT NULL DEFAULT 0 CHECK (batch_waste_weight_kg >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_certificate_splits_no_self CHECK (parent_certificate_id <> child_certificate_id)
);

CREATE INDEX idx_certificate_splits_parent_time
  ON public.certificate_splits (parent_certificate_id, created_at DESC);
CREATE INDEX idx_certificate_splits_root_time
  ON public.certificate_splits (root_id, created_at DESC);
CREATE INDEX idx_certificate_splits_batch_id
  ON public.certificate_splits (split_batch_id);

CREATE OR REPLACE FUNCTION public.prevent_certificate_split_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'certificate_splits is strictly append-only' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_certificate_split_mutation() FROM PUBLIC, anon;

CREATE TRIGGER trg_certificate_splits_immutable
  BEFORE UPDATE OR DELETE ON public.certificate_splits
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_certificate_split_mutation();

CREATE TRIGGER trg_certificate_splits_no_truncate
  BEFORE TRUNCATE ON public.certificate_splits
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_certificate_split_mutation();

REVOKE ALL ON public.certificate_splits FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.certificate_splits FROM authenticated;
GRANT SELECT ON public.certificate_splits TO authenticated;

ALTER TABLE public.certificate_splits ENABLE ROW LEVEL SECURITY;

CREATE POLICY certificate_splits_select_scoped
  ON public.certificate_splits
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.certificates c
      WHERE c.id = certificate_splits.parent_certificate_id
         OR c.id = certificate_splits.child_certificate_id
    )
    OR (SELECT public.is_platform_admin())
  );
