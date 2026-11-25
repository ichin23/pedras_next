import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { getSupabasePublicEnv } from '@/lib/supabase/env';
import type { Database } from '@/types/database.types';

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

function isProtectedPath(pathname: string): boolean {
  return (
    pathname === '/painel' ||
    pathname.startsWith('/painel/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/')
  );
}

function buildSignInRedirectUrl(request: NextRequest): URL {
  const redirectUrl = request.nextUrl.clone();
  const nextTarget = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  redirectUrl.pathname = '/entrar';
  redirectUrl.search = `?next=${encodeURIComponent(nextTarget)}`;
  return redirectUrl;
}

/**
 * Next.js 16 proxy boundary: refreshes @supabase/ssr session cookies and performs
 * optimistic getClaims() redirects for /painel and /admin. Authoritative auth and
 * live company status checks are always re-verified via getUser() + DB in session.ts.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const protectedRoute = isProtectedPath(request.nextUrl.pathname);
  let response = NextResponse.next({ request });

  let publicEnv: { url: string; anonKey: string };
  try {
    publicEnv = getSupabasePublicEnv();
  } catch {
    if (protectedRoute) {
      return NextResponse.redirect(buildSignInRedirectUrl(request));
    }
    return response;
  }

  const supabase = createServerClient<Database>(publicEnv.url, publicEnv.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });

        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }

        if (headers) {
          for (const [key, value] of Object.entries(headers)) {
            response.headers.set(key, value);
          }
        }
      },
    },
  });

  let hasClaims = false;
  try {
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    hasClaims = Boolean(
      !error &&
        claims &&
        typeof claims === 'object' &&
        Object.keys(claims).length > 0,
    );
  } catch {
    hasClaims = false;
  }

  if (!hasClaims && protectedRoute) {
    const redirectResponse = NextResponse.redirect(buildSignInRedirectUrl(request));
    for (const cookie of response.cookies.getAll()) {
      redirectResponse.cookies.set(cookie);
    }
    for (const headerName of ['cache-control', 'expires', 'pragma']) {
      const headerValue = response.headers.get(headerName);
      if (headerValue) {
        redirectResponse.headers.set(headerName, headerValue);
      }
    }
    return redirectResponse;
  }

  return response;
}
