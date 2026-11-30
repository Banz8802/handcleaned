'use client';

import React, { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getSupabaseBrowserClient } from '@/lib/supabase/browser';

export function ResetPasswordView() {
  const pathname = usePathname();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [checkingLink, setCheckingLink] = useState(true);
  const [linkValid, setLinkValid] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;

    async function validateRecoveryLink() {
      try {
        const supabase = getSupabaseBrowserClient();
        const code = new URLSearchParams(window.location.search).get('code');
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) throw error;
        }

        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (!active) return;
        if (error || !session) {
          setLinkValid(false);
          setErrorMessage(
            'This password reset link is invalid or has expired. Please request a new link.'
          );
        } else {
          setLinkValid(true);
        }
      } catch {
        if (active) {
          setLinkValid(false);
          setErrorMessage(
            'This password reset link is invalid or has expired. Please request a new link.'
          );
        }
      } finally {
        if (active) setCheckingLink(false);
      }
    }

    validateRecoveryLink();
    return () => {
      active = false;
    };
  }, []);

  const handlePasswordSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!newPassword || !confirmPassword) {
      setErrorMessage('Please complete both password fields.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMessage('The new password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('The new password and confirmation do not match.');
      return;
    }

    startTransition(async () => {
      try {
        const supabase = getSupabaseBrowserClient();
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        if (error) {
          setErrorMessage('Unable to reset the password. Please request a new link.');
          return;
        }

        await supabase.auth.signOut();
        setSuccessMessage('Your password has been reset successfully.');
        setNewPassword('');
        setConfirmPassword('');
        setLinkValid(false);
      } catch {
        setErrorMessage('Unable to reset the password. Please try again.');
      }
    });
  };

  const loginHref = pathname?.startsWith('/admin') ? '/admin/login' : '/login';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1A2E44] via-[#152538] to-[#0d1722] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl">
        <h1 className="text-xl font-extrabold text-[#1A2E44]">Reset Password</h1>
        <p className="mt-1 text-sm text-slate-500">
          Enter and confirm your new Handcleaned Admin password.
        </p>

        {checkingLink ? (
          <p className="mt-6 text-sm text-slate-500">Checking your reset link...</p>
        ) : successMessage ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
              {successMessage}
            </div>
            <Link
              href={loginHref}
              className="block w-full rounded-xl bg-[#00AEEF] px-4 py-3 text-center text-sm font-bold text-white hover:bg-[#17739C]"
            >
              Return to Login
            </Link>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                {errorMessage}
              </div>
            )}
            {linkValid && (
              <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  />
                  <p className="mt-1.5 text-xs text-slate-500">Minimum 8 characters</p>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00AEEF]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowPasswords((visible) => !visible)}
                  className="text-xs font-bold text-[#17739C] cursor-pointer"
                >
                  {showPasswords ? 'Hide passwords' : 'Show passwords'}
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full rounded-xl bg-[#00AEEF] px-4 py-3 text-sm font-bold text-white hover:bg-[#17739C] disabled:opacity-60 cursor-pointer"
                >
                  {isPending ? 'Resetting password...' : 'Reset Password'}
                </button>
              </form>
            )}
            {!linkValid && (
              <Link
                href={loginHref}
                className="mt-5 block text-center text-xs font-bold text-[#17739C] hover:text-[#00AEEF]"
              >
                Back to sign in
              </Link>
            )}
          </>
        )}
      </div>
    </div>
  );
}
