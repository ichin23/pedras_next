-- Phase 2 Migration 0002: Companies, RBAC Tables, Immutable Role Guard & InitPlan Helpers

CREATE TYPE public.company_role AS ENUM (
  'mineradora',
  'beneficiamento',
  'importadora',
  'distribuidora',
  'loja'
);

CREATE TYPE public.company_status AS ENUM (
  'pending',
  'approved',
  'rejected',
  'suspended'
);

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cnpj text NOT NULL UNIQUE CHECK (cnpj ~ '^[0-9]{14}$'),
  legal_name text NOT NULL CHECK (char_length(btrim(legal_name)) >= 2),
  trade_name text NOT NULL CHECK (char_length(btrim(trade_name)) >= 2),
  desired_role public.company_role NOT NULL,
  role public.company_role NOT NULL,
  status public.company_status NOT NULL DEFAULT 'pending',
  state_uf char(2) NOT NULL CHECK (state_uf ~ '^[A-Z]{2}$'),
  municipality text NOT NULL CHECK (char_length(btrim(municipality)) >= 2),
  quarry_registry text,
  rejection_reason text,
  suspension_reason text,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  approved_by uuid REFERENCES auth.users(id),
  suspended_at timestamptz,
  suspended_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_rejection_reason_required CHECK (
    status <> 'rejected'
    OR (rejection_reason IS NOT NULL AND char_length(btrim(rejection_reason)) > 0)
  ),
  CONSTRAINT chk_suspension_reason_required CHECK (
    status <> 'suspended'
    OR (suspension_reason IS NOT NULL AND char_length(btrim(suspension_reason)) > 0)
  )
);

CREATE OR REPLACE FUNCTION public.prevent_company_role_mutation_after_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (OLD.approved_at IS NOT NULL OR OLD.status IN ('approved', 'suspended'))
     AND (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW.desired_role IS DISTINCT FROM OLD.desired_role
       OR (OLD.approved_at IS NOT NULL AND NEW.approved_at IS DISTINCT FROM OLD.approved_at)
     ) THEN
    RAISE EXCEPTION 'company role is immutable after approval' USING ERRCODE = '42501';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_company_role_mutation_after_approval() FROM PUBLIC, anon;

CREATE TRIGGER trg_companies_immutable_role
  BEFORE UPDATE ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_company_role_mutation_after_approval();

CREATE TABLE public.company_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  member_role text NOT NULL DEFAULT 'owner' CHECK (member_role IN ('owner', 'operator')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  granted_note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_companies_status ON public.companies (status);
CREATE INDEX idx_company_members_company_id ON public.company_members (company_id);
CREATE INDEX idx_company_members_user_id ON public.company_members (user_id);

-- InitPlan-friendly STABLE SECURITY DEFINER helpers wrapping (SELECT auth.uid())

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = (SELECT auth.uid())
      AND pa.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT cm.company_id
  FROM public.company_members cm
  WHERE cm.user_id = (SELECT auth.uid())
    AND cm.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_approved_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id
  FROM public.company_members cm
  JOIN public.companies c ON c.id = cm.company_id
  WHERE cm.user_id = (SELECT auth.uid())
    AND cm.is_active = true
    AND c.status = 'approved'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_user_company_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_company_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.current_approved_company_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_approved_company_id() TO authenticated, service_role;
