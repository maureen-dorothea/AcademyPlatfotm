import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, ChevronDown, ChevronUp } from 'lucide-react';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { mapApiErrorToIndonesian } from '../lib/helpers';

const DEMO_ACCOUNTS = [
  { nik: 'IKPP-0001', pass: 'Admin123!', role: 'Superadmin (Seluruh Pabrik)' },
  { nik: 'IKPP-1001', pass: 'Seksi123!', role: 'Admin Seksi (Power Boiler)' },
  { nik: 'IKPP-1003', pass: 'FirstLogin123!', role: 'Admin Seksi (Wajib Ganti Sandi)' },
  { nik: 'IKPP-2001', pass: 'Instr123!', role: 'Instruktur (TTD Terdaftar)' },
  { nik: 'IKPP-3001', pass: 'Kaseksi123!', role: 'Ka Seksi (Approver)' },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [nik, setNik] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showDemo, setShowDemo] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nik.trim() || !password) {
      setError('Masukkan NIK dan kata sandi');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(nik, password);
      if (user.must_change_password) {
        navigate('/change-password', { replace: true });
      } else if (user.role === 'ka_seksi') {
        navigate('/approvals', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(mapApiErrorToIndonesian(err.code, err.message));
      } else {
        setError('Koneksi gagal, coba lagi');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F1F5F9] p-4">
      <div className="w-full max-w-md space-y-4">
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
          <div className="mb-6 border-b border-slate-300 pb-4">
            <div className="font-mono text-xs font-medium text-[#334155]">SOP DR/OP/02</div>
            <h1 className="mt-1 text-xl font-semibold text-[#0F172A]">
              Sistem T&amp;D PT. IKPP Tbk.
            </h1>
            <p className="mt-1 text-sm text-[#334155]">
              Masuk menggunakan NIK dan kata sandi akun personal Anda.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-nik" className="mb-1 block text-sm font-medium text-[#0F172A]">
                Nomor Induk Karyawan (NIK) *
              </label>
              <input
                id="login-nik"
                type="text"
                autoComplete="username"
                required
                value={nik}
                onChange={(e) => setNik(e.target.value)}
                placeholder="IKPP-0001"
                className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 font-mono text-base text-[#0F172A]"
              />
            </div>

            <div>
              <label htmlFor="login-pw" className="mb-1 block text-sm font-medium text-[#0F172A]">
                Kata sandi *
              </label>
              <div className="relative">
                <input
                  id="login-pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 pr-12 text-base text-[#0F172A]"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1 top-1/2 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded text-[#334155] hover:bg-[#F1F5F9]"
                >
                  {showPw ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] px-3 py-2 text-sm text-[#7A1C24]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-base font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
            >
              <LogIn size={18} strokeWidth={1.5} />
              <span>{submitting ? 'Memeriksa...' : 'Masuk'}</span>
            </button>
          </form>
        </div>

        {/* Collapsible Demo Reference */}
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF]">
          <button
            type="button"
            onClick={() => setShowDemo((s) => !s)}
            className="flex min-h-[44px] w-full items-center justify-between px-4 py-2 text-sm font-medium text-[#334155]"
          >
            <span>Referensi Akun Demo</span>
            {showDemo ? <ChevronUp size={16} strokeWidth={1.5} /> : <ChevronDown size={16} strokeWidth={1.5} />}
          </button>
          {showDemo && (
            <div className="border-t border-slate-300 p-3 text-xs">
              <div className="space-y-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.nik}
                    type="button"
                    onClick={() => {
                      setNik(acc.nik);
                      setPassword(acc.pass);
                    }}
                    className="flex w-full items-center justify-between rounded border border-slate-300 bg-[#F1F5F9] px-3 py-2 text-left hover:bg-[#FFFFFF]"
                  >
                    <span className="font-mono font-medium text-[#0F172A] tabular-nums">{acc.nik}</span>
                    <span className="text-[#334155]">{acc.role}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
