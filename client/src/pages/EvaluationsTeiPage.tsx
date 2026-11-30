import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, EvaluationRow, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

const L3_CRITERIA = [
  '1. Penerapan prosedur / SOP hasil pelatihan di area kerja',
  '2. Peningkatan ketepatan dan kualitas operasional',
  '3. Kepatuhan terhadap keselamatan kerja (K3) dan standar unit',
  '4. Kemampuan membimbing atau berbagi pengetahuan ke rekan shift',
];

export function EvaluationsTeiPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<EvaluationRow[]>([]);
  const [tab, setTab] = useState<'all' | 'remedial' | 'l3'>('all');
  const [loading, setLoading] = useState(true);

  const [selectedRow, setSelectedRow] = useState<EvaluationRow | null>(null);
  const [l3Scores, setL3Scores] = useState<number[]>([4, 4, 4, 4]);
  const [l3Notes, setL3Notes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const canEvaluateL3 =
    user?.role === 'superadmin' || user?.role === 'ka_seksi' || user?.role === 'seksi_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ evaluations: EvaluationRow[] }>('/api/evaluations');
      setRows(res.evaluations || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = rows.filter((r) => {
    if (tab === 'remedial') return r.l2_result === 'REMEDIAL';
    if (tab === 'l3') return r.is_l3_required;
    return true;
  });

  async function handleL3Submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRow) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/api/evaluations/l3', {
        method: 'POST',
        body: JSON.stringify({
          enrollment_id: selectedRow.id,
          scores: l3Scores,
          notes: l3Notes.trim() || null,
        }),
      });
      setSelectedRow(null);
      setL3Notes('');
      await loadData();
      setFeedback({ type: 'ok', text: 'Evaluasi L3 60-hari berhasil disimpan dan TEI Final dihitung.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan L3',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#0F172A]">Evaluasi Kirkpatrick (L1–L3) &amp; TEI</h1>
        <p className="text-sm text-[#334155]">
          Pemantauan nilai L1, L2, antrian remedial, serta input evaluasi perilaku L3 60-hari.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', 'Semua Evaluasi'],
            ['remedial', 'Antrian Remedial (L2 < 70)'],
            ['l3', 'Target L3 60-Hari'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[44px] rounded-md border px-4 py-2 text-sm font-medium ${
              tab === key
                ? 'border-[#2E6F40] bg-[#2E6F40] text-[#FFFFFF]'
                : 'border-slate-300 bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            {label}
          </button>
        ))}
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
          <div className="p-6 text-sm text-[#334155]">Memuat data evaluasi...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data evaluasi pada kategori ini.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Peserta</th>
                <th className="px-4 py-3">Pelatihan</th>
                <th className="px-4 py-3 text-right">L1</th>
                <th className="px-4 py-3 text-right">L2 Post</th>
                <th className="px-4 py-3">Hasil L2</th>
                <th className="px-4 py-3 text-right">TEI Prov</th>
                <th className="px-4 py-3 text-right">L3</th>
                <th className="px-4 py-3 text-right">TEI Final</th>
                <th className="px-4 py-3">Peringkat</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-[#F1F5F9]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F172A]">{r.full_name}</div>
                    <div className="font-mono text-xs text-[#334155] tabular-nums">{r.nik}</div>
                  </td>
                  <td className="max-w-xs break-words px-4 py-3 text-xs">
                    <div className="font-mono text-[#334155]">{r.event_code}</div>
                    <div className="font-medium text-[#0F172A]">{r.training_title}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {r.score_l1_reaction != null ? r.score_l1_reaction.toFixed(1) : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {r.l2_post_score != null ? r.l2_post_score.toFixed(1) : '-'}
                  </td>
                  <td className="px-4 py-3">
                    {r.l2_result ? <StatusBadge status={r.l2_result} /> : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {r.tei_provisional != null ? r.tei_provisional.toFixed(1) : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {r.score_l3_behavior != null ? r.score_l3_behavior.toFixed(1) : '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {r.tei_final != null ? r.tei_final.toFixed(1) : '-'}
                  </td>
                  <td className="px-4 py-3">
                    {r.tei_rating ? <StatusBadge status={r.tei_rating} /> : '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {canEvaluateL3 && r.is_l3_required && r.l2_post_score != null && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRow(r);
                          setL3Scores([4, 4, 4, 4]);
                          setL3Notes(r.l3_notes || '');
                        }}
                        className="min-h-[40px] rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2E6F40] hover:bg-[#F1F5F9]"
                      >
                        Input L3
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* L3 Modal */}
      {selectedRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="text-lg font-semibold text-[#0F172A]">Input Evaluasi L3 (60-Hari)</h2>
            <p className="mt-1 text-sm text-[#334155]">
              {selectedRow.full_name} (<span className="font-mono">{selectedRow.nik}</span>) &middot; {selectedRow.event_code}
            </p>
            <form onSubmit={handleL3Submit} className="mt-4 space-y-4">
              {L3_CRITERIA.map((label, idx) => (
                <div key={label} className="rounded-md border border-slate-300 bg-[#F1F5F9] p-3">
                  <div className="mb-2 text-sm font-medium text-[#0F172A]">{label}</div>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setL3Scores((prev) => {
                            const next = [...prev];
                            next[idx] = v;
                            return next;
                          })
                        }
                        className={`min-h-[44px] rounded-md border font-mono text-sm font-semibold tabular-nums ${
                          l3Scores[idx] === v
                            ? 'border-[#2E6F40] bg-[#2E6F40] text-[#FFFFFF]'
                            : 'border-slate-300 bg-[#FFFFFF] text-[#0F172A]'
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div>
                <label className="mb-1 block text-sm font-medium text-[#0F172A]">Catatan Atasan / Supervisor</label>
                <textarea
                  rows={3}
                  value={l3Notes}
                  onChange={(e) => setL3Notes(e.target.value)}
                  className="w-full rounded-md border border-slate-300 p-3 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedRow(null)}
                  className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] disabled:opacity-50"
                >
                  {submitting ? 'Menyimpan...' : 'Simpan Evaluasi L3'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
