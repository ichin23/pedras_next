export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type CompanyRole =
  | 'mineradora'
  | 'beneficiamento'
  | 'importadora'
  | 'distribuidora'
  | 'loja';

export type CompanyStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type ChainStage =
  | 'mineradora'
  | 'beneficiamento'
  | 'importadora'
  | 'distribuidora'
  | 'loja'
  | 'consumidor_final';

export type CertificateStatus =
  | 'active'
  | 'in_transit'
  | 'partially_split'
  | 'split_exhausted'
  | 'ready_for_claim'
  | 'claimed'
  | 'revoked';

export type TransferStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export type CompanyMemberRole = 'owner' | 'operator';

export type ChainEventScope = 'company' | 'certificate';

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
      companies: {
        Row: {
          id: string;
          cnpj: string;
          legal_name: string;
          trade_name: string;
          desired_role: CompanyRole;
          role: CompanyRole;
          status: CompanyStatus;
          state_uf: string;
          municipality: string;
          quarry_registry: string | null;
          rejection_reason: string | null;
          suspension_reason: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          approved_at: string | null;
          approved_by: string | null;
          suspended_at: string | null;
          suspended_by: string | null;
          public_suspension_warning: boolean;
          public_suspension_warning_note: string | null;
          public_suspension_warning_updated_at: string | null;
          public_suspension_warning_updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          cnpj: string;
          legal_name: string;
          trade_name: string;
          desired_role: CompanyRole;
          role: CompanyRole;
          status?: CompanyStatus;
          state_uf: string;
          municipality: string;
          quarry_registry?: string | null;
          rejection_reason?: string | null;
          suspension_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          suspended_at?: string | null;
          suspended_by?: string | null;
          public_suspension_warning?: boolean;
          public_suspension_warning_note?: string | null;
          public_suspension_warning_updated_at?: string | null;
          public_suspension_warning_updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          cnpj?: string;
          legal_name?: string;
          trade_name?: string;
          desired_role?: CompanyRole;
          role?: CompanyRole;
          status?: CompanyStatus;
          state_uf?: string;
          municipality?: string;
          quarry_registry?: string | null;
          rejection_reason?: string | null;
          suspension_reason?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          suspended_at?: string | null;
          suspended_by?: string | null;
          public_suspension_warning?: boolean;
          public_suspension_warning_note?: string | null;
          public_suspension_warning_updated_at?: string | null;
          public_suspension_warning_updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      company_members: {
        Row: {
          id: string;
          company_id: string;
          user_id: string;
          member_role: CompanyMemberRole;
          is_active: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          company_id: string;
          user_id: string;
          member_role?: CompanyMemberRole;
          is_active?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          company_id?: string;
          user_id?: string;
          member_role?: CompanyMemberRole;
          is_active?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'company_members_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_admins: {
        Row: {
          user_id: string;
          is_active: boolean;
          granted_note: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          is_active?: boolean;
          granted_note?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          is_active?: boolean;
          granted_note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      certificates: {
        Row: {
          id: string;
          certificate_code: string;
          parent_id: string | null;
          root_id: string;
          depth: number;
          origin_company_id: string;
          issuer_company_id: string;
          current_custodian_company_id: string;
          current_stage: ChainStage;
          status: CertificateStatus;
          initial_weight_kg: number;
          allocated_weight_kg: number;
          waste_weight_kg: number;
          area_m2: number | null;
          thickness_mm: number | null;
          dimensions_cm: string | null;
          piece_count: number | null;
          stone_variety: string;
          quarry_lot_ref: string | null;
          notes: string | null;
          evidence_photo_path: string | null;
          claim_token_hash: string | null;
          claim_ready_at: string | null;
          claim_ready_by: string | null;
          claim_ready_company_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          certificate_code: string;
          parent_id?: string | null;
          root_id: string;
          depth?: number;
          origin_company_id: string;
          issuer_company_id: string;
          current_custodian_company_id: string;
          current_stage: ChainStage;
          status?: CertificateStatus;
          initial_weight_kg: number;
          allocated_weight_kg?: number;
          waste_weight_kg?: number;
          area_m2?: number | null;
          thickness_mm?: number | null;
          dimensions_cm?: string | null;
          piece_count?: number | null;
          stone_variety: string;
          quarry_lot_ref?: string | null;
          notes?: string | null;
          evidence_photo_path?: string | null;
          claim_token_hash?: string | null;
          claim_ready_at?: string | null;
          claim_ready_by?: string | null;
          claim_ready_company_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          certificate_code?: string;
          parent_id?: string | null;
          root_id?: string;
          depth?: number;
          origin_company_id?: string;
          issuer_company_id?: string;
          current_custodian_company_id?: string;
          current_stage?: ChainStage;
          status?: CertificateStatus;
          initial_weight_kg?: number;
          allocated_weight_kg?: number;
          waste_weight_kg?: number;
          area_m2?: number | null;
          thickness_mm?: number | null;
          dimensions_cm?: string | null;
          piece_count?: number | null;
          stone_variety?: string;
          quarry_lot_ref?: string | null;
          notes?: string | null;
          evidence_photo_path?: string | null;
          claim_token_hash?: string | null;
          claim_ready_at?: string | null;
          claim_ready_by?: string | null;
          claim_ready_company_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'certificates_parent_id_fkey';
            columns: ['parent_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificates_root_id_fkey';
            columns: ['root_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificates_origin_company_id_fkey';
            columns: ['origin_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificates_issuer_company_id_fkey';
            columns: ['issuer_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificates_current_custodian_company_id_fkey';
            columns: ['current_custodian_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      transfers: {
        Row: {
          id: string;
          certificate_id: string;
          from_company_id: string;
          to_company_id: string;
          from_stage: ChainStage;
          to_stage: ChainStage;
          status: TransferStatus;
          initiated_by: string;
          confirmed_by: string | null;
          cancelled_by: string | null;
          rejected_by: string | null;
          dispatch_note: string | null;
          rejection_reason: string | null;
          initiated_at: string;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          certificate_id: string;
          from_company_id: string;
          to_company_id: string;
          from_stage: ChainStage;
          to_stage: ChainStage;
          status?: TransferStatus;
          initiated_by: string;
          confirmed_by?: string | null;
          cancelled_by?: string | null;
          rejected_by?: string | null;
          dispatch_note?: string | null;
          rejection_reason?: string | null;
          initiated_at?: string;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          certificate_id?: string;
          from_company_id?: string;
          to_company_id?: string;
          from_stage?: ChainStage;
          to_stage?: ChainStage;
          status?: TransferStatus;
          initiated_by?: string;
          confirmed_by?: string | null;
          cancelled_by?: string | null;
          rejected_by?: string | null;
          dispatch_note?: string | null;
          rejection_reason?: string | null;
          initiated_at?: string;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'transfers_certificate_id_fkey';
            columns: ['certificate_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'transfers_from_company_id_fkey';
            columns: ['from_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'transfers_to_company_id_fkey';
            columns: ['to_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      idempotency_keys: {
        Row: {
          idempotency_key: string;
          company_id: string;
          operation: string;
          response_payload: Json;
          created_at: string;
        };
        Insert: {
          idempotency_key: string;
          company_id: string;
          operation: string;
          response_payload: Json;
          created_at?: string;
        };
        Update: {
          idempotency_key?: string;
          company_id?: string;
          operation?: string;
          response_payload?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'idempotency_keys_company_id_fkey';
            columns: ['company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      stone_yield_params: {
        Row: {
          code: string;
          description: string;
          min_density_kg_m3: number;
          nominal_density_kg_m3: number;
          max_density_kg_m3: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          code: string;
          description: string;
          min_density_kg_m3: number;
          nominal_density_kg_m3: number;
          max_density_kg_m3: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          description?: string;
          min_density_kg_m3?: number;
          nominal_density_kg_m3?: number;
          max_density_kg_m3?: number;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      certificate_splits: {
        Row: {
          id: string;
          split_batch_id: string;
          parent_certificate_id: string;
          child_certificate_id: string;
          root_id: string;
          actor_company_id: string;
          actor_user_id: string;
          allocated_weight_kg: number;
          batch_waste_weight_kg: number;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          split_batch_id: string;
          parent_certificate_id: string;
          child_certificate_id: string;
          root_id: string;
          actor_company_id: string;
          actor_user_id: string;
          allocated_weight_kg: number;
          batch_waste_weight_kg?: number;
          notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          split_batch_id?: string;
          parent_certificate_id?: string;
          child_certificate_id?: string;
          root_id?: string;
          actor_company_id?: string;
          actor_user_id?: string;
          allocated_weight_kg?: number;
          batch_waste_weight_kg?: number;
          notes?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'certificate_splits_parent_certificate_id_fkey';
            columns: ['parent_certificate_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificate_splits_child_certificate_id_fkey';
            columns: ['child_certificate_id'];
            isOneToOne: true;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificate_splits_root_id_fkey';
            columns: ['root_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'certificate_splits_actor_company_id_fkey';
            columns: ['actor_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
      chain_events: {
        Row: {
          id: number;
          event_scope: ChainEventScope;
          target_company_id: string | null;
          certificate_id: string | null;
          root_id: string | null;
          event_type: string;
          actor_user_id: string | null;
          actor_company_id: string | null;
          from_stage: ChainStage | null;
          to_stage: ChainStage | null;
          related_transfer_id: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          event_scope: ChainEventScope;
          target_company_id?: string | null;
          certificate_id?: string | null;
          root_id?: string | null;
          event_type: string;
          actor_user_id?: string | null;
          actor_company_id?: string | null;
          from_stage?: ChainStage | null;
          to_stage?: ChainStage | null;
          related_transfer_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: {
          event_scope?: ChainEventScope;
          target_company_id?: string | null;
          certificate_id?: string | null;
          root_id?: string | null;
          event_type?: string;
          actor_user_id?: string | null;
          actor_company_id?: string | null;
          from_stage?: ChainStage | null;
          to_stage?: ChainStage | null;
          related_transfer_id?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'chain_events_actor_company_id_fkey';
            columns: ['actor_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'chain_events_target_company_id_fkey';
            columns: ['target_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fk_chain_events_certificate_id';
            columns: ['certificate_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fk_chain_events_root_id';
            columns: ['root_id'];
            isOneToOne: false;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'fk_chain_events_related_transfer_id';
            columns: ['related_transfer_id'];
            isOneToOne: false;
            referencedRelation: 'transfers';
            referencedColumns: ['id'];
          },
        ];
      };
      consumer_claims: {
        Row: {
          id: string;
          certificate_id: string;
          seller_company_id: string;
          seller_stage: ChainStage;
          claimed_at: string;
          claim_source: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          certificate_id: string;
          seller_company_id: string;
          seller_stage: ChainStage;
          claimed_at?: string;
          claim_source?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          certificate_id?: string;
          seller_company_id?: string;
          seller_stage?: ChainStage;
          claimed_at?: string;
          claim_source?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'consumer_claims_certificate_id_fkey';
            columns: ['certificate_id'];
            isOneToOne: true;
            referencedRelation: 'certificates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'consumer_claims_seller_company_id_fkey';
            columns: ['seller_company_id'];
            isOneToOne: false;
            referencedRelation: 'companies';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_valid_damm: {
        Args: {
          p_code: string;
        };
        Returns: boolean;
      };
      compute_damm_check_digit: {
        Args: {
          p_payload: string;
        };
        Returns: string;
      };
      generate_certificate_code: {
        Args: {
          p_length?: number;
        };
        Returns: string;
      };
      is_valid_b2b_transition: {
        Args: {
          p_from: ChainStage;
          p_to: ChainStage;
        };
        Returns: boolean;
      };
      list_approved_counterparties: {
        Args: {
          p_roles?: CompanyRole[] | null;
        };
        Returns: {
          id: string;
          trade_name: string;
          legal_name: string;
          cnpj: string;
          role: CompanyRole;
          municipality: string;
          state_uf: string;
        }[];
      };
      mint_origin_certificate: {
        Args: {
          p_stone_variety: string;
          p_quarry_lot_ref: string;
          p_initial_weight_kg: number;
          p_area_m2?: number | null;
          p_dimensions_cm?: string | null;
          p_notes?: string | null;
          p_idempotency_key?: string | null;
          p_code_length?: number;
        };
        Returns: Json;
      };
      initiate_transfer: {
        Args: {
          p_certificate_id: string;
          p_to_company_id: string;
          p_idempotency_key: string;
          p_notes?: string | null;
        };
        Returns: Json;
      };
      cancel_transfer: {
        Args: {
          p_transfer_id: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      confirm_transfer: {
        Args: {
          p_transfer_id: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      reject_transfer: {
        Args: {
          p_transfer_id: string;
          p_reason: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      split_certificate: {
        Args: {
          p_parent_certificate_id: string;
          p_children: Json;
          p_declared_waste_kg?: number;
          p_notes?: string | null;
          p_idempotency_key?: string | null;
          p_code_length?: number;
        };
        Returns: Json;
      };
      close_certificate_remainder: {
        Args: {
          p_parent_certificate_id: string;
          p_reason: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      get_certificate_lineage: {
        Args: {
          p_certificate_id: string;
        };
        Returns: Json;
      };
      is_platform_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      current_user_company_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      current_approved_company_id: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      submit_company_onboarding: {
        Args: {
          p_legal_name: string;
          p_trade_name: string;
          p_cnpj: string;
          p_state_uf: string;
          p_municipality: string;
          p_desired_role: CompanyRole;
          p_quarry_registry?: string | null;
        };
        Returns: Json;
      };
      admin_review_company: {
        Args: {
          p_company_id: string;
          p_decision: 'approve' | 'reject';
          p_assigned_role?: CompanyRole | null;
          p_reason?: string | null;
        };
        Returns: Json;
      };
      admin_set_company_suspension: {
        Args: {
          p_company_id: string;
          p_action: 'suspend' | 'reactivate';
          p_reason?: string | null;
        };
        Returns: Json;
      };
      admin_set_suspension_warning: {
        Args: {
          p_company_id: string;
          p_enabled: boolean;
          p_note?: string | null;
        };
        Returns: Json;
      };
      lookup_certificate_public: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      mark_ready_for_claim: {
        Args: {
          p_certificate_id: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      cancel_ready_for_claim: {
        Args: {
          p_certificate_id: string;
          p_idempotency_key: string;
        };
        Returns: Json;
      };
      claim_certificate_public: {
        Args: {
          p_code: string;
          p_pin: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      company_role: CompanyRole;
      company_status: CompanyStatus;
      chain_stage: ChainStage;
      certificate_status: CertificateStatus;
      transfer_status: TransferStatus;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database['public'];

export type Tables<TableName extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][TableName]['Row'];

export type TablesInsert<TableName extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][TableName]['Insert'];

export type TablesUpdate<TableName extends keyof PublicSchema['Tables']> =
  PublicSchema['Tables'][TableName]['Update'];

export type Enums<EnumName extends keyof PublicSchema['Enums']> =
  PublicSchema['Enums'][EnumName];
