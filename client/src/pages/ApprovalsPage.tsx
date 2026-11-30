import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ApiError, ApprovalSummary, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWib, mapApiErrorToIndonesian } from '../lib/helpers';
import { SignatureCanvas } from '../components/SignatureCanvas';
import { StatusBadge } from '../components/StatusBadge';

export function ApprovalsPage() {
  const { user, refreshMe } = useAuth();
  const [approvals, setApprovals] = useState<ApprovalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingSig, setSavingSig] = useState(false);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ approvals: ApprovalSummary[] }>('/api/approvals');
      setApprovals(res.approvals || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  async function handleSaveSignature(dataUrl: string) {
    setSavingSig(true);
    setFeedback(null);
    try {
      await apiFetch('/api/approvals/signature', {
        method: 'PUT',
        body: JSON.stringify({ signature_data_url: dataUrl }),
      });
      await refreshMe();
      setFeedback({ type: 'ok', text: 'Tanda tangan digital Anda berhasil disimpan.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan tanda tangan',
      });
    } finally {
      setSavingSig(false);
    }
  }

  async function handleApprovePending(item: ApprovalSummary) {
    setApprovingId(item.id);
    setFeedback(null);
    try {
      await apiFetch('/api/approvals', {
        method: 'POST',
        body: JSON.stringify({
          document_type: item.document_type,
          document_ref_id: item.document_ref_id,
          payload_snapshot: {
            document_type: item.document_type,
            document_ref_id: item.document_ref_id,
            approved_from_ledger_id: item.id,
          },
          notes: 'Disetujui melalui halaman Approval & TTD Digital',
        }),
      });
      await loadApprovals();
      setFeedback({ type: 'ok', text: `Dokumen ${item.document_type} (#${item.document_ref_id}) berhasil disetujui.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyetujui dokumen',
      });
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#0F172A]">Approval &amp; Tanda Tangan Digital</h1>
        <p className="text-sm text-[#334155]">
          Daftarkan tanda tangan layar sentuh Anda dan kelola log persetujuan tidak dapat diubah (immutable) untuk DR/FM/05 &amp; DR/FM/08.
        </p>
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

      {/* Signature Registration Card */}
      <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">Pendaftaran Tanda Tangan Digital</h2>
            <p className="text-xs text-[#334155]">
              Akun: {user?.full_name} (<span className="font-mono">{user?.nik}</span>)
            </p>
          </div>
          <StatusBadge
            status={user?.has_signature ? 'APPROVED' : 'PENDING'}
            label={user?.has_signature ? 'Tanda Tangan Terdaftar' : 'Belum Terdaftar'}
          />
        </div>
        <SignatureCanvas onSave={handleSaveSignature} saving={savingSig} />
      </div>

      {/* Immutable Approval Ledger */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">Log Persetujuan Dokumen (Immutable)</h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat log persetujuan...</div>
        ) : approvals.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada catatan persetujuan.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Dokumen</th>
                <th className="px-4 py-3">Ref ID</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Approver</th>
                <th className="px-4 py-3">Waktu Disetujui</th>
                <th className="px-4 py-3">SHA-256</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {approvals.map((a) => (
                <tr key={a.id} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold">{a.document_type}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">#{a.document_ref_id}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.status} />
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0F172A]">{a.approver_name || a.approver_nik}</div>
                    <div className="font-mono text-[#334155] tabular-nums">{a.approver_nik}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                    {formatDateTimeWib(a.approved_at)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#334155]">
                    {a.document_hash ? `${a.document_hash.slice(0, 14)}...` : '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {a.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={approvingId === a.id}
                        onClick={() => handleApprovePending(a)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#2E6F40] px-3 py-1.5 text-xs font-medium text-[#FFFFFF] disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} strokeWidth={1.5} />
                        <span>{approvingId === a.id ? 'Menyetujui...' : 'Setujui'}</span>
                      </button>
                    )}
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
