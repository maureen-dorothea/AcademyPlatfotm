import React, { useCallback, useEffect, useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { ApiError, RetrainingRecord, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function RetrainingPage() {
  const { user } = useAuth();
  const [records, setRecords] = useState<RetrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [nik, setNik] = useState('');
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [completionDate, setCompletionDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canAdd = user?.role === 'superadmin' || user?.role === 'seksi_admin';
  const canVerify =
    user?.role === 'superadmin' || user?.role === 'ka_seksi' || user?.role === 'seksi_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ retraining_records: RetrainingRecord[] }>(
        '/api/compliance/retraining'
      );
      setRecords(res.retraining_records || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/compliance/retraining', {
        method: 'POST',
        body: JSON.stringify({
          nik: nik.trim(),
          external_training_title: title.trim(),
          provider: provider.trim() || null,
          completion_date: completionDate,
        }),
      });
      setShowAdd(false);
      setNik('');
      setTitle('');
      setProvider('');
      setCompletionDate('');
      await loadData();
      setFeedback({ type: 'ok', text: 'Kewajiban retraining berhasil dicatat.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal mencatat retraining',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleVerify(id: number) {
    setFeedback(null);
    try {
      await apiFetch(`/api/compliance/retraining/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ sharing_date: new Date().toISOString().slice(0, 10) }),
      });
      await loadData();
      setFeedback({ type: 'ok', text: 'Retraining berhasil diverifikasi.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal memverifikasi',
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Pelacakan Retraining / Knowledge Sharing</h1>
          <p className="text-sm text-[#334155]">
            Batas waktu otomatis 31 Des tahun berjalan, atau 31 Mar tahun berikutnya untuk pelatihan selesai Q4 (Okt–Des).
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]"
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Catat Retraining</span>
          </button>
        )}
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

      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat data retraining...</div>
        ) : records.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data retraining.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Pelatihan Eksternal</th>
                <th className="px-4 py-3">Selesai</th>
                <th className="px-4 py-3">Batas Sharing</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-[#F1F5F9]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F172A]">{r.full_name}</div>
                    <div className="font-mono text-xs text-[#334155] tabular-nums">{r.nik}</div>
                  </td>
                  <td className="max-w-xs break-words px-4 py-3 font-medium text-[#0F172A]">
                    {r.external_training_title}
                    <div className="text-xs font-normal text-[#334155]">{r.provider || '-'}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    {formatDateId(r.completion_date)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    <div>{formatDateId(r.deadline_date)}</div>
                    {r.is_q4_rollover && (
                      <span className="mt-0.5 inline-block rounded border border-[#B45309] px-1.5 py-0.5 text-[11px] text-[#B45309]">
                        Q4 Rollover (31 Mar)
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {canVerify && r.status === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() => handleVerify(r.id)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#2E6F40] px-3 py-1.5 text-xs font-medium text-[#FFFFFF]"
                      >
                        <CheckCircle2 size={14} strokeWidth={1.5} />
                        <span>Verifikasi</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Catat Kewajiban Retraining</h2>
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">NIK Karyawan *</label>
                <input type="text" required value={nik} onChange={(e) => setNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Judul Pelatihan Eksternal *</label>
                <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Penyelenggara / Provider</label>
                <input type="text" value={provider} onChange={(e) => setProvider(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Tanggal Selesai Pelatihan *</label>
                <input type="date" required value={completionDate} onChange={(e) => setCompletionDate(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="min-h-[44px] rounded border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">Batal</button>
                <button type="submit" disabled={saving} className="min-h-[44px] rounded bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
