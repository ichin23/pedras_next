import { LogOut } from 'lucide-react';
import { signOutAction } from '@/app/(auth)/actions';
import { AdminCompaniesConsole } from '@/components/admin/AdminCompaniesConsole';
import { Button, Card, CardContent } from '@/components/ui/primitives';
import { requirePlatformAdmin } from '@/lib/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function AdminEmpresasPage() {
  const ctx = await requirePlatformAdmin();
  const supabase = await createServerSupabaseClient();

  const [{ data: companies }, { data: events }] = await Promise.all([
    supabase.from('companies').select('*').order('created_at', { ascending: false }),
    supabase
      .from('chain_events')
      .select('*')
      .eq('event_scope', 'company')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--stone-muted)]">
              Autoridade certificadora central
            </p>
            <h1 className="text-2xl font-medium tracking-tight text-[var(--foreground)]">
              Governança e credenciamento de empresas
            </h1>
            <p className="text-sm text-[var(--stone-secondary)]">
              Operando como <strong className="font-medium text-[var(--foreground)]">{ctx.user.email}</strong>
            </p>
          </div>

          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm">
              <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Sair
            </Button>
          </form>
        </CardContent>
      </Card>

      <AdminCompaniesConsole companies={companies ?? []} events={events ?? []} />
    </main>
  );
}
