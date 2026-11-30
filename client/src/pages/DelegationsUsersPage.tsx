import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ApiError, DelegationRow, SystemUserRow, UserRole, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, mapApiErrorToIndonesian, roleLabelId } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function DelegationsUsersPage() {
  const { user } = useAuth();
  const [delegations, setDelegations] = useState<DelegationRow[]>([]);
  const [users, setUsers] = useState<SystemUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Delegation form
  const [showDelModal, setShowDelModal] = useState(false);
  const [delegatorNik, setDelegatorNik] = useState(user?.nik || '');
  const [delegateNik, setDelegateNik] = useState('');
  const [delSection, setDelSection] = useState(user?.section || '');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [reason, setReason] = useState('');

  // Create user form (superadmin)
  const [showUserModal, setShowUserModal] = useState(false);
  const [newNik, setNewNik] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('seksi_admin');
  const [newSection, setNewSection] = useState('');

  const isSuperadmin = user?.role === 'superadmin';
  const canDelegate = user?.role === 'superadmin' || user?.role === 'seksi_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    const reqs: Promise<unknown>[] = [
      apiFetch<{ delegations: DelegationRow[] }>('/api/auth/delegations').then((r) =>
        setDelegations(r.delegations || [])
      ),
    ];
    if (isSuperadmin) {
      reqs.push(
        apiFetch<{ users: SystemUserRow[] }>('/api/auth/users').then((r) => setUsers(r.users || []))
      );
    }
    await Promise.allSettled(reqs);
    setLoading(false);
  }, [isSuperadmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateDelegation(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/auth/delegations', {
        method: 'POST',
        body: JSON.stringify({
          delegator_nik: delegatorNik.trim(),
          delegate_nik: delegateNik.trim(),
          section: delSection.trim(),
          valid_from: new Date(validFrom).toISOString(),
          valid_until: new Date(validUntil).toISOString(),
          reason: reason.trim(),
        }),
      });
      setShowDelModal(false);
      setDelegateNik('');
      setReason('');
      await loadData();
      setFeedback({ type: 'ok', text: 'Delegasi berbatas waktu berhasil dibuat.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal membuat delegasi',
      });
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiFetch('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify({
          nik: newNik.trim(),
          password: newPassword,
          role: newRole,
          section: newSection.trim() || undefined,
          must_change_password: true,
        }),
      });
      setShowUserModal(false);
      setNewNik('');
      setNewPassword('');
      setNewSection('');
      await loadData();
      setFeedback({
        type: 'ok',
        text: 'Pengguna berhasil dibuat. Kata sandi sementara hanya ditampilkan sekali saat pembuatan.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal membuat pengguna',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Delegasi Berbatas Waktu &amp; Pengguna Sistem</h1>
          <p className="text-sm text-[#334155]">
            Setiap tindakan delegasi tercatat pada acted_by_nik tanpa berbagi kata sandi akun.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canDelegate && (
            <button
              type="button"
              onClick={() => setShowDelModal(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#2E6F40]"
            >
              <Plus size={16} strokeWidth={1.5} />
              <span>Buat Delegasi</span>
            </button>
          )}
          {isSuperadmin && (
            <button
              type="button"
              onClick={() => setShowUserModal(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]"
            >
              <Plus size={16} strokeWidth={1.5} />
              <span>Tambah Pengguna</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#2E6F40] bg-[#FFFFFF] text-[#2E6F40]'
              : 'border-[#7A1C24] bg-[#FFFFFF] text-[#7A1C24]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Delegations Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">Daftar Delegasi Aktif &amp; Riwayat</h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat data...</div>
        ) : delegations.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data delegasi.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Pemberi (Delegator)</th>
                <th className="px-4 py-3">Penerima (Delegate)</th>
                <th className="px-4 py-3">Seksi</th>
                <th className="px-4 py-3">Masa Berlaku</th>
                <th className="px-4 py-3">Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {delegations.map((d) => (
                <tr key={d.id} className="hover:bg-[#F1F5F9]">
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0F172A]">{d.delegator_name}</div>
                    <div className="font-mono text-[#334155] tabular-nums">{d.delegator_nik}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0F172A]">{d.delegate_name}</div>
                    <div className="font-mono text-[#334155] tabular-nums">{d.delegate_nik}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">{d.section}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    {formatDateId(d.valid_from)} — {formatDateId(d.valid_until)}
                  </td>
                  <td className="px-4 py-3 text-xs text-[#334155]">{d.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Superadmin Users Table */}
      {isSuperadmin && (
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
          <div className="border-b border-slate-300 px-5 py-3.5">
            <h2 className="text-base font-semibold text-[#0F172A]">Daftar Pengguna Sistem</h2>
          </div>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">NIK</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Peran</th>
                <th className="px-4 py-3">Seksi</th>
                <th className="px-4 py-3">TTD Digital</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">{u.nik}</td>
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{u.full_name}</td>
                  <td className="px-4 py-3 text-xs">{roleLabelId(u.role)}</td>
                  <td className="px-4 py-3 text-xs text-[#334155]">{u.section}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={u.has_signature ? 'APPROVED' : 'PENDING'}
                      label={u.has_signature ? 'Terdaftar' : 'Belum'}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={u.is_active ? 'ACTIVE' : 'CANCELLED'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Delegation Modal */}
      {showDelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Buat Delegasi Berbatas Waktu</h2>
            <form onSubmit={handleCreateDelegation} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">NIK Pemberi (Delegator) *</label>
                <input type="text" required value={delegatorNik} onChange={(e) => setDelegatorNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">NIK Penerima (Delegate) *</label>
                <input type="text" required value={delegateNik} onChange={(e) => setDelegateNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Seksi *</label>
                <input type="text" required value={delSection} onChange={(e) => setDelSection(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Berlaku Mulai *</label>
                  <input type="date" required value={validFrom} onChange={(e) => setValidFrom(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Berlaku Sampai *</label>
                  <input type="date" required value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Alasan *</label>
                <input type="text" required value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowDelModal(false)} className="min-h-[44px] rounded border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">Batal</button>
                <button type="submit" className="min-h-[44px] rounded bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Modal */}
      {showUserModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Tambah Pengguna Sistem</h2>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">NIK Karyawan *</label>
                <input type="text" required value={newNik} onChange={(e) => setNewNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Kata Sandi Sementara (min. 6 karakter) *</label>
                <input type="text" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Peran *</label>
                <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm">
                  <option value="superadmin">Superadmin</option>
                  <option value="seksi_admin">Admin Seksi</option>
                  <option value="ka_seksi">Ka Seksi</option>
                  <option value="instructor">Instruktur</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Seksi (opsional)</label>
                <input type="text" value={newSection} onChange={(e) => setNewSection(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowUserModal(false)} className="min-h-[44px] rounded border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">Batal</button>
                <button type="submit" className="min-h-[44px] rounded bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">Simpan</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
