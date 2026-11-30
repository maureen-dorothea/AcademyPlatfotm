import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Lock, X } from 'lucide-react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { mapApiErrorToIndonesian } from '../lib/helpers';

export function ChangePasswordPage() {
  const { user, refreshMe, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasMinLen = newPassword.length >= 6;
  const matchesConfirm = newPassword.length > 0 && newPassword === confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!hasMinLen || !matchesConfirm) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      await refreshMe();
      navigate('/', { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? mapApiErrorToIndonesian(err.code, err.message)
          : 'Gagal mengganti kata sandi'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-4">
      <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
        <div className="mb-4 flex items-center gap-3 border-b border-slate-300 pb-4">
          <Lock size={20} strokeWidth={1.5} className="text-[#7A1C24]" />
          <div>
            <h1 className="text-lg font-semibold text-[#0F172A]">Ganti Kata Sandi</h1>
            <p className="text-sm text-[#334155]">
              Akun <span className="font-mono tabular-nums">{user?.nik}</span> wajib memperbarui kata sandi awal.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-[#0F172A]">
              Kata sandi saat ini *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-base"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-[#0F172A]">
              Kata sandi baru *
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-base"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-[#0F172A]">
              Konfirmasi kata sandi baru *
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-base"
            />
          </div>

          <div className="space-y-1 rounded-md border border-slate-300 bg-[#F1F5F9] p-3 text-sm">
            <div className="flex items-center gap-2 text-[#334155]">
              {hasMinLen ? (
                <Check size={16} strokeWidth={1.5} className="text-[#2E6F40]" />
              ) : (
                <X size={16} strokeWidth={1.5} className="text-[#7A1C24]" />
              )}
              <span>Minimal 6 karakter</span>
            </div>
            <div className="flex items-center gap-2 text-[#334155]">
              {matchesConfirm ? (
                <Check size={16} strokeWidth={1.5} className="text-[#2E6F40]" />
              ) : (
                <X size={16} strokeWidth={1.5} className="text-[#7A1C24]" />
              )}
              <span>Konfirmasi kata sandi cocok</span>
            </div>
          </div>

          {error && (
            <div className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] p-3 text-sm text-[#7A1C24]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#334155]"
            >
              Keluar
            </button>
            <button
              type="submit"
              disabled={submitting || !hasMinLen || !matchesConfirm}
              className="min-h-[44px] rounded-md bg-[#2E6F40] px-5 py-2 text-sm font-medium text-[#FFFFFF] disabled:opacity-50"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
