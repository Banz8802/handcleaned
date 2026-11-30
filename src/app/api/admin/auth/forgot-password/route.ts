import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const { email } = await req.json();
    const cleanEmail =
      typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (cleanEmail) {
      const supabase = getSupabaseServerClient();
      const host = req.headers.get('host') || '';
      const forwardedProto = req.headers.get('x-forwarded-proto');
      const protocol =
        forwardedProto ||
        (process.env.NODE_ENV === 'production' ? 'https' : req.nextUrl.protocol.replace(':', ''));
      const isAdminSubdomain =
        host.startsWith('admin.') || host.includes('admin.handcleaned');
      const redirectTo = isAdminSubdomain
        ? `${protocol}//${host}/reset-password`
        : `${process.env.NEXT_PUBLIC_SITE_URL || `${protocol}//${host}`}/admin/reset-password`;

      await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
    }

    return NextResponse.json({
      success: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  } catch {
    return NextResponse.json({
      success: true,
      message: 'If an account exists for that email, a password reset link has been sent.',
    });
  }
}
