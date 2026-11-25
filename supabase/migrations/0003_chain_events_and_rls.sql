-- Phase 2 Migration 0003: Unified Append-Only chain_events Ledger & Strict SELECT-Only RLS

CREATE TYPE public.chain_stage AS ENUM (
  'mineradora',
  'beneficiamento',
  'importadora',
  'distribuidora',
  'loja',
  'consumidor_final'
);

CREATE TABLE public.chain_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_scope text NOT NULL CHECK (event_scope IN ('company', 'certificate')),
  target_company_id uuid REFERENCES public.companies(id),
  certificate_id uuid,
  root_id uuid,
  event_type text NOT NULL CHECK (char_length(btrim(event_type)) > 0),
  actor_user_id uuid REFERENCES auth.users(id),
  actor_company_id uuid REFERENCES public.companies(id),
  from_stage public.chain_stage,
  to_stage public.chain_stage,
  related_transfer_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_chain_events_target_integrity CHECK (
    (
      event_scope = 'company'
      AND target_company_id IS NOT NULL
      AND certificate_id IS NULL
      AND root_id IS NULL
    )
    OR (
      event_scope = 'certificate'
      AND certificate_id IS NOT NULL
      AND root_id IS NOT NULL
    )
  )
);

CREATE INDEX idx_chain_events_target_company_time
  ON public.chain_events (target_company_id, created_at ASC);
CREATE INDEX idx_chain_events_cert_time
  ON public.chain_events (certificate_id, created_at ASC);
CREATE INDEX idx_chain_events_root_time
  ON public.chain_events (root_id, created_at ASC);
CREATE INDEX idx_chain_events_type_time
  ON public.chain_events (event_type, created_at ASC);

-- Zero anon access and zero direct write privileges on governance tables and audit ledger

REVOKE ALL ON public.companies, public.company_members, public.platform_admins, public.chain_events FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.companies, public.company_members, public.platform_admins, public.chain_events FROM authenticated;
GRANT SELECT ON public.companies, public.company_members, public.platform_admins, public.chain_events TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_chain_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'chain_events is strictly append-only' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_chain_event_mutation() FROM PUBLIC, anon;

CREATE TRIGGER trg_chain_events_immutable
  BEFORE UPDATE OR DELETE ON public.chain_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_chain_event_mutation();

CREATE TRIGGER trg_chain_events_no_truncate
  BEFORE TRUNCATE ON public.chain_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_chain_event_mutation();

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chain_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY companies_select_own_or_admin
  ON public.companies
  FOR SELECT
  TO authenticated
  USING (
    id = (SELECT public.current_user_company_id())
    OR (SELECT public.is_platform_admin())
  );

CREATE POLICY company_members_select_own_or_admin
  ON public.company_members
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.is_platform_admin())
  );

CREATE POLICY platform_admins_select_self
  ON public.platform_admins
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
  );

CREATE POLICY chain_events_select_company_or_admin
  ON public.chain_events
  FOR SELECT
  TO authenticated
  USING (
    (
      event_scope = 'company'
      AND target_company_id = (SELECT public.current_user_company_id())
    )
    OR (SELECT public.is_platform_admin())
  );
