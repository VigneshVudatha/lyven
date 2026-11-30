import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isSafeRedirectPath } from '@/lib/auth/customer-auth';

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const next = isSafeRedirectPath(searchParams.get('next') ?? searchParams.get('redirect'), '/account');

  if (oauthError) {
    return NextResponse.redirect(`${origin}/account?error=oauth_cancelled`);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  // Return the user to account with a clear auth error indicator
  return NextResponse.redirect(`${origin}/account?error=auth_exchange_failed`);
}
