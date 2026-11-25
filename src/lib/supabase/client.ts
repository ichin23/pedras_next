import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabasePublicEnv } from '@/lib/supabase/env';
import type { Database } from '@/types/database.types';

let browserClient: SupabaseClient<Database> | undefined;

/**
 * Returns a module-scoped browser Supabase singleton so concurrent tabs and
 * components share one navigator lock and avoid refresh-token collisions.
 */
export function createBrowserSupabaseClient(): SupabaseClient<Database> {
  if (typeof window !== 'undefined' && browserClient) {
    return browserClient;
  }

  const { url, anonKey } = getSupabasePublicEnv();
  const client = createBrowserClient<Database>(url, anonKey);

  if (typeof window !== 'undefined') {
    browserClient = client;
  }

  return client;
}
