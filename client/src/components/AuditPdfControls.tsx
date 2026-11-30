import { useCallback, useEffect, useState } from 'react';
import { FileDown, FileCheck2, Package } from 'lucide-react';
import { ApiError, EventDetailResponse, apiFetch } from '../api/client';
import {
  VerifiedApprovalRecord,
  downloadPdfBytes,
  generateDRFM05,
  generateDRFM07,
  generateDRFM08,
  generateMergedAuditPackage,
} from '../lib/pdfGenerator';
import { mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from './StatusBadge';

interface ApprovalFetchResponse {
  document_type: string;
  document_ref_id: string;
  is_approved: boolean;
  approvals: VerifiedApprovalRecord[];
}

interface AuditPdfControlsProps {
  event: EventDetailResponse;
  onApproved?: () => void;
}

export function AuditPdfControls({ event, onApproved }: AuditPdfControlsProps) {
  const [dr05Approvals, setDr05Approvals] = useState<VerifiedApprovalRecord[]>([]);
  const [dr07Approvals, setDr07Approvals] = useState<VerifiedApprovalRecord[]>([]);
  const [dr08Approvals, setDr08Approvals] = useState<VerifiedApprovalRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadApprovals = useCallback(async () => {
    const refId = String(event.id);
    const [r05, r07, r08] = await Promise.allSettled([
      apiFetch<ApprovalFetchResponse>(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${refId}`),
      apiFetch<ApprovalFetchResponse>(`/api/approvals/${encodeURIComponent('DR/FM/07')}/${refId}`),
      apiFetch<ApprovalFetchResponse>(`/api/approvals/${encodeURIComponent('DR/FM/08')}/${refId}`),
    ]);
    if (r05.status === 'fulfilled') setDr05Approvals(r05.value.approvals || []);
    if (r07.status === 'fulfilled') setDr07Approvals(r07.value.approvals || []);
    if (r08.status === 'fulfilled') setDr08Approvals(r08.value.approvals || []);
  }, [event.id]);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  const buildDrfm05Data = () => ({
    event_code: event.event_code,
    training_title: event.training_title,
    target_section: event.target_section,
    category: event.category,
    date: event.actual_date || event.planned_date,
    room_name: event.room_name,
    instructor_name: event.instructor_name,
    instructor_nik: event.instructor_nik,
    participants: event.enrollments.map((e) => ({
      nik: e.nik,
      full_name: e.full_name,
      shift_group: e.shift_group,
      role_type: e.role_type,
      attendance_status: e.attendance_status,
      checkin_method: e.checkin_method,
      checkin_at: e.checkin_at,
    })),
  });

  const buildDrfm07Data = () => ({
    event_code: event.event_code,
    training_title: event.training_title,
    target_section: event.target_section,
    date: event.actual_date || event.planned_date,
    absences: event.enrollments
      .filter((e) => e.attendance_status !== 'PRESENT')
      .map((e) => ({
        nik: e.nik,
        full_name: e.full_name,
        shift_group: e.shift_group,
        role_type: e.role_type,
        attendance_status: e.attendance_status,
        reason: e.attendance_status === 'SWAPPED_OUT' ? 'Digantikan peserta buffer' : 'Tidak hadir',
      })),
  });

  const buildDrfm08Data = () => {
    const reschedLog = event.audit_logs.find((l) => l.action_type === 'RESCHEDULE');
    return {
      event_code: event.event_code,
      training_title: event.training_title,
      target_section: event.target_section,
      previous_date: event.planned_date,
      new_date: event.actual_date || event.planned_date,
      reason: reschedLog?.reason || 'Penyesuaian jadwal operasional unit',
      requested_by_nik: reschedLog?.acted_by_nik || reschedLog?.actor_nik || event.acted_by_nik,
    };
  };

  const handleDownload = async (kind: 'DR/FM/05' | 'DR/FM/07' | 'DR/FM/08' | 'PACKAGE') => {
    setBusy(kind);
    setFeedback(null);
    try {
      if (kind === 'DR/FM/05') {
        const bytes = await generateDRFM05(buildDrfm05Data(), dr05Approvals);
        downloadPdfBytes(bytes, `${event.event_code}_DR-FM-05.pdf`);
      } else if (kind === 'DR/FM/07') {
        const bytes = await generateDRFM07(buildDrfm07Data(), dr07Approvals);
        downloadPdfBytes(bytes, `${event.event_code}_DR-FM-07.pdf`);
      } else if (kind === 'DR/FM/08') {
        const bytes = await generateDRFM08(buildDrfm08Data(), dr08Approvals);
        downloadPdfBytes(bytes, `${event.event_code}_DR-FM-08.pdf`);
      } else {
        const present = event.enrollments.filter((e) => e.attendance_status === 'PRESENT');
        const l1Vals = present.map((e) => e.score_l1_reaction).filter((v): v is number => v != null);
        const l2Vals = present.map((e) => e.l2_post_score).filter((v): v is number => v != null);
        const l3Vals = present.map((e) => e.score_l3_behavior).filter((v): v is number => v != null);
        const teiProvVals = present.map((e) => e.tei_provisional).filter((v): v is number => v != null);
        const teiFinalVals = present.map((e) => e.tei_final).filter((v): v is number => v != null);
        const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

        const dr07 = buildDrfm07Data();
        const hasReschedule = event.status === 'RESCHEDULED' || event.audit_logs.some((l) => l.action_type === 'RESCHEDULE');

        const bytes = await generateMergedAuditPackage({
          drfm05: buildDrfm05Data(),
          drfm05Approvals: dr05Approvals,
          drfm07: dr07.absences.length > 0 ? dr07 : undefined,
          drfm07Approvals: dr07Approvals,
          drfm08: hasReschedule ? buildDrfm08Data() : undefined,
          drfm08Approvals: dr08Approvals,
          summary: {
            total_enrolled: event.enrollments.length,
            total_present: present.length,
            remedial_count: present.filter((e) => e.l2_result === 'REMEDIAL').length,
            avg_l1: avg(l1Vals),
            avg_l2: avg(l2Vals),
            avg_l3: avg(l3Vals),
            avg_tei_provisional: avg(teiProvVals),
            avg_tei_final: avg(teiFinalVals),
          },
        });
        downloadPdfBytes(bytes, `${event.event_code}_Audit_Package.pdf`);
      }
      setFeedback({ type: 'ok', text: `Dokumen ${kind} berhasil diunduh` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat dokumen PDF',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleApproveInline = async (docType: 'DR/FM/05' | 'DR/FM/08') => {
    setBusy(`APPROVE_${docType}`);
    setFeedback(null);
    try {
      await apiFetch('/api/approvals', {
        method: 'POST',
        body: JSON.stringify({
          document_type: docType,
          document_ref_id: String(event.id),
          payload_snapshot: {
            event_code: event.event_code,
            training_title: event.training_title,
            target_section: event.target_section,
            date: event.actual_date || event.planned_date,
            total_participants: event.enrollments.length,
          },
          notes: `Persetujuan digital ${docType} melalui konsol sesi`,
        }),
      });
      await loadApprovals();
      onApproved?.();
      setFeedback({ type: 'ok', text: `${docType} berhasil disetujui. Tanda tangan siap dicetak di PDF` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyetujui dokumen',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A]">Dokumen Audit PDF (Client-Side)</h3>
          <p className="text-sm text-[#334155]">
            Tanda tangan digital hanya dicetak apabila terdapat catatan persetujuan terverifikasi.
          </p>
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => handleDownload('PACKAGE')}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
        >
          <Package size={16} strokeWidth={1.5} />
          <span>{busy === 'PACKAGE' ? 'Menyusun Paket...' : 'Unduh Paket Audit (Audit Package PDF)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {/* DR/FM/05 */}
        <div className="flex flex-col justify-between rounded-md border border-slate-300 bg-[#F1F5F9] p-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-[#0F172A]">DR/FM/05</span>
              <StatusBadge
                status={dr05Approvals.length > 0 ? 'APPROVED' : 'UNSIGNED'}
                label={dr05Approvals.length > 0 ? 'Disetujui' : 'Draft Belum TTD'}
              />
            </div>
            <p className="text-xs text-[#334155]">Daftar Hadir Pelatihan</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleDownload('DR/FM/05')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <FileDown size={16} strokeWidth={1.5} />
              <span>Unduh DR/FM/05 PDF</span>
            </button>
            {dr05Approvals.length === 0 && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleApproveInline('DR/FM/05')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#2E6F40] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:opacity-90"
              >
                <FileCheck2 size={16} strokeWidth={1.5} />
                <span>Setujui</span>
              </button>
            )}
          </div>
        </div>

        {/* DR/FM/07 */}
        <div className="flex flex-col justify-between rounded-md border border-slate-300 bg-[#F1F5F9] p-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-[#0F172A]">DR/FM/07</span>
              <StatusBadge
                status={dr07Approvals.length > 0 ? 'APPROVED' : 'UNSIGNED'}
                label={dr07Approvals.length > 0 ? 'Disetujui' : 'Draft Belum TTD'}
              />
            </div>
            <p className="text-xs text-[#334155]">Laporan Ketidakhadiran Peserta</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleDownload('DR/FM/07')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <FileDown size={16} strokeWidth={1.5} />
              <span>Unduh DR/FM/07 PDF</span>
            </button>
          </div>
        </div>

        {/* DR/FM/08 */}
        <div className="flex flex-col justify-between rounded-md border border-slate-300 bg-[#F1F5F9] p-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-semibold text-[#0F172A]">DR/FM/08</span>
              <StatusBadge
                status={dr08Approvals.length > 0 ? 'APPROVED' : 'UNSIGNED'}
                label={dr08Approvals.length > 0 ? 'Disetujui' : 'Draft Belum TTD'}
              />
            </div>
            <p className="text-xs text-[#334155]">Memo Perubahan / Penundaan Jadwal</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => handleDownload('DR/FM/08')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <FileDown size={16} strokeWidth={1.5} />
              <span>Unduh DR/FM/08 PDF</span>
            </button>
            {dr08Approvals.length === 0 && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleApproveInline('DR/FM/08')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-[#2E6F40] px-3 py-2 text-xs font-medium text-[#FFFFFF] hover:opacity-90"
              >
                <FileCheck2 size={16} strokeWidth={1.5} />
                <span>Setujui</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-3 rounded-md border px-3 py-2 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#2E6F40] bg-[#FFFFFF] text-[#2E6F40]'
              : 'border-[#7A1C24] bg-[#FFFFFF] text-[#7A1C24]'
          }`}
        >
          {feedback.text}
        </div>
      )}
    </div>
  );
}
