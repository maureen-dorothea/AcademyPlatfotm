import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, Trash2, Save } from 'lucide-react';
import { ApiError, AtcRecord, apiFetch, downloadAuthenticatedBlob } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, isAtcCompetent, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

interface BulkRow {
  nik: string;
  module_code: string;
  assessment_date: string;
  theory_score: number;
  practical_score: number;
  subty: string;
}

const emptyRow = (): BulkRow => ({
  nik: '',
  module_code: 'ATC-BLR-101',
  assessment_date: new Date().toISOString().slice(0, 10),
  theory_score: 80,
  practical_score: 80,
  subty: '9001',
});

export function AtcBulkSapPage() {
  const { user } = useAuth();
  const [records, setRecords] = useState<AtcRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [bulkRows, setBulkRows] = useState<BulkRow[]>([emptyRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canBulk =
    user?.role === 'superadmin' || user?.role === 'seksi_admin' || user?.role === 'instructor';

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ records: AtcRecord[] }>('/api/atc');
      setRecords(res.records || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const updateRow = (idx: number, patch: Partial<BulkRow>) => {
    setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  async function handleBulkSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const valid = bulkRows.filter((r) => r.nik.trim() && r.module_code.trim());
    if (valid.length === 0) {
      setFeedback({ type: 'err', text: 'Isi minimal satu baris data NIK dan Kode Modul.' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ count: number }>('/api/atc/bulk', {
        method: 'POST',
        body: JSON.stringify({ records: valid }),
      });
      setBulkRows([emptyRow()]);
      await loadRecords();
      setFeedback({ type: 'ok', text: `${res.count} data penilaian ATC berhasil disimpan.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan bulk ATC',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExportSap() {
    setExporting(true);
    setFeedback(null);
    try {
      await downloadAuthenticatedBlob('/api/atc/export/sap', 'sap_hr_atc_export.xlsx');
      setFeedback({ type: 'ok', text: 'File SAP HR (.xlsx) berhasil diunduh.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal mengekspor SAP .xlsx',
      });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">ATC Bulk Input &amp; Ekspor SAP HR</h1>
          <p className="text-sm text-[#334155]">
            Input massal nilai Teori &amp; Praktik (kompeten jika keduanya &ge; 70) dan unduh batch SAP .xlsx.
          </p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportSap}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
        >
          <Download size={16} strokeWidth={1.5} />
          <span>{exporting ? 'Menyiapkan...' : 'Ekspor SAP HR (.xlsx)'}</span>
        </button>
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

      {canBulk && (
        <form onSubmit={handleBulkSubmit} className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Input Massal Penilaian ATC</h2>
            <button
              type="button"
              onClick={() => setBulkRows((prev) => [...prev, emptyRow()])}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <Plus size={16} strokeWidth={1.5} />
              <span>Tambah Baris</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                  <th className="px-2 py-2">NIK *</th>
                  <th className="px-2 py-2">Kode Modul *</th>
                  <th className="px-2 py-2">Tanggal *</th>
                  <th className="px-2 py-2">Teori (0–100)</th>
                  <th className="px-2 py-2">Praktik (0–100)</th>
                  <th className="px-2 py-2">Pratinjau</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {bulkRows.map((row, idx) => {
                  const comp = isAtcCompetent(row.theory_score, row.practical_score);
                  return (
                    <tr key={idx}>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          required
                          value={row.nik}
                          onChange={(e) => updateRow(idx, { nik: e.target.value })}
                          placeholder="IKPP-4001"
                          className="min-h-[40px] w-32 rounded border border-slate-300 px-2 font-mono text-xs"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          required
                          value={row.module_code}
                          onChange={(e) => updateRow(idx, { module_code: e.target.value })}
                          className="min-h-[40px] w-36 rounded border border-slate-300 px-2 font-mono text-xs"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="date"
                          required
                          value={row.assessment_date}
                          onChange={(e) => updateRow(idx, { assessment_date: e.target.value })}
                          className="min-h-[40px] rounded border border-slate-300 px-2 text-xs"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={row.theory_score}
                          onChange={(e) => updateRow(idx, { theory_score: Number(e.target.value) })}
                          className="min-h-[40px] w-20 rounded border border-slate-300 px-2 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={row.practical_score}
                          onChange={(e) => updateRow(idx, { practical_score: Number(e.target.value) })}
                          className="min-h-[40px] w-20 rounded border border-slate-300 px-2 font-mono text-xs tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <StatusBadge status={comp ? 'COMPETENT' : 'NOT_COMPETENT'} />
                      </td>
                      <td className="px-2 py-2 text-right">
                        {bulkRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setBulkRows((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Hapus baris"
                            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded text-[#7A1C24] hover:bg-[#F1F5F9]"
                          >
                            <Trash2 size={16} strokeWidth={1.5} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-5 py-2 text-sm font-medium text-[#FFFFFF] disabled:opacity-50"
            >
              <Save size={16} strokeWidth={1.5} />
              <span>{submitting ? 'Menyimpan...' : 'Simpan Bulk ATC'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Historical ATC Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">Riwayat Penilaian ATC</h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat data ATC...</div>
        ) : records.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data penilaian ATC.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">NIK</th>
                <th className="px-4 py-3">Nama</th>
                <th className="px-4 py-3">Modul</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3 text-right">Teori</th>
                <th className="px-4 py-3 text-right">Praktik</th>
                <th className="px-4 py-3 text-right">Akhir</th>
                <th className="px-4 py-3">Hasil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">{r.nik}</td>
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{r.full_name}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{r.module_code}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    {formatDateId(r.assessment_date)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{r.theory_score}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{r.practical_score}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {r.final_score}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.result_flag} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
