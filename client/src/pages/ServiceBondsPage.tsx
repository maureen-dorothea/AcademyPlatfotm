import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ApiError, ServiceBondRow, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, formatIdr, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function ServiceBondsPage() {
  const { user } = useAuth();
  const [bonds, setBonds] = useState<ServiceBondRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [nik, setNik] = useState('');
  const [title, setTitle] = useState('');
  const [bondStart, setBondStart] = useState('');
  const [bondEnd, setBondEnd] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canAdd = user?.role === 'superadmin' || user?.role === 'seksi_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ service_bonds: ServiceBondRow[] }>(
        '/api/compliance/service-bonds'
      );
      setBonds(res.service_bonds || []);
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
      await apiFetch('/api/compliance/service-bonds', {
        method: 'POST',
        body: JSON.stringify({
          nik: nik.trim(),
          training_title: title.trim(),
          bond_start: bondStart,
          bond_end: bondEnd,
          bond_amount_idr: Number(amount) || 0,
        }),
      });
      setShowAdd(false);
      setNik('');
      setTitle('');
      setBondStart('');
      setBondEnd('');
      setAmount('');
      await loadData();
      setFeedback({ type: 'ok', text: 'Data ikatan dinas berhasil ditambahkan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan ikatan dinas',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Ikatan Dinas (Service Bonds)</h1>
          <p className="text-sm text-[#334155]">
            Pemantauan masa ikatan dinas pelatihan eksternal beserta deteksi otomatis offboarding/resign.
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]"
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Tambah Ikatan Dinas</span>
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
          <div className="p-6 text-sm text-[#334155]">Memuat data ikatan dinas...</div>
        ) : bonds.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data ikatan dinas.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Karyawan</th>
                <th className="px-4 py-3">Judul Pelatihan</th>
                <th className="px-4 py-3">Periode Ikatan</th>
                <th className="px-4 py-3 text-right">Nilai Biaya</th>
                <th className="px-4 py-3">Status Karyawan</th>
                <th className="px-4 py-3">Status / Peringatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {bonds.map((b) => (
                <tr key={b.id} className="hover:bg-[#F1F5F9]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F172A]">{b.full_name}</div>
                    <div className="font-mono text-xs text-[#334155] tabular-nums">{b.nik}</div>
                  </td>
                  <td className="max-w-xs break-words px-4 py-3 font-medium text-[#0F172A]">
                    {b.training_title}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    {formatDateId(b.bond_start)} — {formatDateId(b.bond_end)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {formatIdr(b.bond_amount_idr)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.employment_status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge status={b.status} />
                      {b.alert_flag && <StatusBadge status={b.alert_flag} />}
                    </div>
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
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Tambah Ikatan Dinas</h2>
            <form onSubmit={handleAdd} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">NIK Karyawan *</label>
                <input type="text" required value={nik} onChange={(e) => setNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Judul Pelatihan *</label>
                <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-sm font-medium">Mulai Ikatan *</label>
                  <input type="date" required value={bondStart} onChange={(e) => setBondStart(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">Akhir Ikatan *</label>
                  <input type="date" required value={bondEnd} onChange={(e) => setBondEnd(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Nilai Biaya (IDR) *</label>
                <input type="number" min={0} required value={amount} onChange={(e) => setAmount(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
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
