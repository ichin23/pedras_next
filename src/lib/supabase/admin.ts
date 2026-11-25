import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicEnv, getSupabaseServiceRoleKey } from '@/lib/supabase/env';
import type { Database } from '@/types/database.types';

/**
 * Creates a privileged server-only Supabase admin client using SUPABASE_SERVICE_ROLE_KEY.
 */
export function createAdminSupabaseClient(): SupabaseClient<Database> {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = getSupabaseServiceRoleKey();

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
