import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/primitives';
import { PublicVerificationConsole } from '@/components/verify/PublicVerificationConsole';
import { getCertCodeLength } from '@/lib/damm/damm';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import {
  parsePublicLookupCode,
  parsePublicLookupRpcPayload,
  type PublicLookupResult,
} from '@/lib/validation/public-lookup';

export const dynamic = 'force-dynamic';

interface VerifyCodePageProps {
  params: Promise<{ code: string }>;
}

export default async function VerifyCertificateByCodePage({ params }: VerifyCodePageProps) {
  const { code } = await params;
  const decoded = decodeURIComponent(code);
  const certCodeLength = getCertCodeLength();
  const codeCheck = parsePublicLookupCode(decoded, certCodeLength);

  let initialResult: PublicLookupResult;

  if (!codeCheck.ok) {
    initialResult = {
      found: false,
      reason: 'invalid_code',
      certificate_code: codeCheck.digits,
      message: codeCheck.error,
    };
  } else {
    try {
      const supabase = createAdminSupabaseClient();
      const { data, error } = await supabase.rpc('lookup_certificate_public', {
        p_code: codeCheck.digits,
      });

      if (error) {
        initialResult = {
          found: false,
          reason: 'unavailable',
          certificate_code: codeCheck.digits,
          message: 'Não foi possível consultar o registro público no momento.',
        };
      } else {
        initialResult = parsePublicLookupRpcPayload(data);
      }
    } catch {
      initialResult = {
        found: false,
        reason: 'unavailable',
        certificate_code: codeCheck.digits,
        message: 'Não foi possível consultar o registro público no momento.',
      };
    }
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4.5rem)] w-full max-w-4xl flex-col gap-6 px-4 py-8 text-stone-900 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/verificar"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm font-bold text-stone-900 hover:bg-stone-100"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Nova consulta pública
        </Link>
        <Badge variant="approved">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Consulta Pública • Consumidor Final
        </Badge>
      </div>

      <PublicVerificationConsole
        initialCode={codeCheck.digits || decoded}
        initialResult={initialResult}
        certCodeLength={certCodeLength}
      />
    </main>
  );
}
