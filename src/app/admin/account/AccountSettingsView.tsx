'use client';

import React, { useState, useTransition } from 'react';

export function AccountSettingsView() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setErrorMessage('Please complete all password fields.');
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
        const res = await fetch('/api/admin/auth/change-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentPassword,
            newPassword,
            confirmPassword,
          }),
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          setErrorMessage(data.error || 'Unable to update the password.');
          return;
        }

        setSuccessMessage(data.message);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } catch {
        setErrorMessage('Unable to update the password. Please try again.');
      }
    });
  };

  const inputClass =
    'w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#00AEEF] focus:bg-white transition-all';

  return (
    <div className="max-w-2xl">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7">
        <h2 className="text-lg font-bold text-[#1A2E44]">Change Password</h2>
        <p className="mt-1 text-sm text-slate-500">
          Update the password used to sign in to the Handcleaned Admin CRM.
        </p>

        {errorMessage && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              Current Password
            </label>
            <input
              type={showPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
              New Password
            </label>
            <input
              type={showPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              className={inputClass}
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
              className={inputClass}
            />
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords((visible) => !visible)}
            className="text-xs font-bold text-[#17739C] hover:text-[#00AEEF] cursor-pointer"
          >
            {showPasswords ? 'Hide passwords' : 'Show passwords'}
          </button>

          <button
            type="submit"
            disabled={isPending}
            className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-[#00AEEF] px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-[#17739C] disabled:opacity-60 cursor-pointer"
          >
            {isPending ? 'Updating password...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
