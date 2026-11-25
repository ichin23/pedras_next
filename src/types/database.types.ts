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
    };
    Enums: {
      company_role: CompanyRole;
      company_status: CompanyStatus;
      chain_stage: ChainStage;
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
