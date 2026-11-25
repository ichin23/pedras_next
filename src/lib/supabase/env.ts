export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

/**
 * Reads and validates public Supabase environment variables safe for SSR and browser clients.
 */
export function getSupabasePublicEnv(): SupabasePublicEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    throw new Error(
      'Configuração Supabase ausente: defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }

  return { url, anonKey };
}

/**
 * Reads the server-only service_role key with a strict runtime guard against browser execution.
 */
export function getSupabaseServiceRoleKey(): string {
  if (typeof window !== 'undefined') {
    throw new Error(
      'Violação de segurança: SUPABASE_SERVICE_ROLE_KEY não pode ser acessada no navegador.',
    );
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new Error(
      'Configuração Supabase ausente: defina SUPABASE_SERVICE_ROLE_KEY no ambiente de servidor.',
    );
  }

  return serviceRoleKey;
}
