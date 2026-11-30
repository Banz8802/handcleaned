import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/services/adminAuthService';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session.authenticated || !session.user) {
    return NextResponse.json(
      { success: false, error: 'Please sign in again before changing your password.' },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const currentPassword =
      typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!currentPassword || !newPassword || !confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'Please complete all password fields.' },
        { status: 400 }
      );
    }
    if (newPassword.length < 8) {
      return NextResponse.json(
        { success: false, error: 'The new password must be at least 8 characters.' },
        { status: 400 }
      );
    }
    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'The new password and confirmation do not match.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    const { data: signInData, error: signInError } =
      await supabase.auth.signInWithPassword({
        email: session.user.email,
        password: currentPassword,
      });

    if (signInError || !signInData.user) {
      return NextResponse.json(
        { success: false, error: 'The current password is incorrect.' },
        { status: 400 }
      );
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      return NextResponse.json(
        { success: false, error: 'Unable to update the password. Please try again.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Your password has been changed successfully.',
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Unable to update the password. Please try again.' },
      { status: 400 }
    );
  }
}
