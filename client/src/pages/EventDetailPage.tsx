import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Play,
  CheckSquare,
  QrCode,
  ArrowLeftRight,
  UserCog,
  CalendarClock,
  CreditCard,
  UserPlus,
} from 'lucide-react';
import { ApiError, EmployeeRow, EventDetailResponse, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, formatTimeWib, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';
import { QRModal } from '../components/QRModal';
import { AuditPdfControls } from '../components/AuditPdfControls';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface RfidLogItem {
  id: number;
  uid: string;
  name: string;
  nik: string;
  time: string;
  status: 'PRESENT' | 'DUPLICATE' | 'UNKNOWN';
  message: string;
}

export function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [event, setEvent] = useState<EventDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [qrOpen, setQrOpen] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // RFID scanner state
  const rfidRef = useRef<HTMLInputElement | null>(null);
  const [rfidInput, setRfidInput] = useState('');
  const [rfidBusy, setRfidBusy] = useState(false);
  const [rfidLogs, setRfidLogs] = useState<RfidLogItem[]>([]);

  // Modals
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapPrimaryId, setSwapPrimaryId] = useState<number>(0);
  const [swapBufferId, setSwapBufferId] = useState<number>(0);
  const [swapReason, setSwapReason] = useState('');

  const [switchOpen, setSwitchOpen] = useState(false);
  const [newInstrNik, setNewInstrNik] = useState('');
  const [switchReason, setSwitchReason] = useState('');

  const [reschedOpen, setReschedOpen] = useState(false);
  const [newDate, setNewDate] = useState('');
  const [reschedReason, setReschedReason] = useState('');

  const [enrollOpen, setEnrollOpen] = useState(false);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [enrollNik, setEnrollNik] = useState('');
  const [enrollRole, setEnrollRole] = useState<'PRIMARY' | 'BUFFER'>('PRIMARY');

  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadEvent = useCallback(async () => {
    if (!id) return;
    try {
      const data = await apiFetch<EventDetailResponse>(`/api/events/${id}`);
      setEvent(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal memuat sesi'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  // Auto-refresh every 10s while IN_PROGRESS
  useEffect(() => {
    if (event?.status !== 'IN_PROGRESS') return;
    const timer = setInterval(() => void loadEvent(), 10000);
    return () => clearInterval(timer);
  }, [event?.status, loadEvent]);

  const canOperate =
    user?.role === 'superadmin' || user?.role === 'seksi_admin' || user?.role === 'instructor';
  const canAdmin = user?.role === 'superadmin' || user?.role === 'seksi_admin';

  async function handleStart() {
    if (!event) return;
    setActionBusy(true);
    setBanner(null);
    try {
      await apiFetch(`/api/events/${event.id}/start`, { method: 'POST', body: '{}' });
      await loadEvent();
      setBanner({ type: 'ok', text: 'Training dimulai. Tap RFID aktif segera; QR Absensi terbuka dalam 10 menit.' });
      setTimeout(() => rfidRef.current?.focus(), 100);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal memulai training',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleComplete() {
    if (!event) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/events/${event.id}/complete`, { method: 'POST', body: '{}' });
      setConfirmCompleteOpen(false);
      await loadEvent();
      setBanner({ type: 'ok', text: 'Training diselesaikan. QR Evaluasi Akhir siap digunakan.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyelesaikan training',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRfidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!event || rfidBusy) return;
    const uid = rfidInput.trim();
    if (!uid) return;
    setRfidBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        employee: { nik: string; full_name: string };
      }>(`/api/events/${event.id}/checkin/rfid`, {
        method: 'POST',
        body: JSON.stringify({ rfid_uid: uid }),
      });
      setRfidLogs((prev) => [
        {
          id: Date.now(),
          uid,
          name: res.employee.full_name,
          nik: res.employee.nik,
          time: formatTimeWib(new Date().toISOString()),
          status: 'PRESENT',
          message: 'HADIR',
        },
        ...prev.slice(0, 14),
      ]);
      await loadEvent();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'ALREADY_CHECKED_IN') {
        setRfidLogs((prev) => [
          {
            id: Date.now(),
            uid,
            name: '-',
            nik: '-',
            time: formatTimeWib(new Date().toISOString()),
            status: 'DUPLICATE',
            message: 'SUDAH ABSEN',
          },
          ...prev.slice(0, 14),
        ]);
      } else {
        setRfidLogs((prev) => [
          {
            id: Date.now(),
            uid,
            name: '-',
            nik: '-',
            time: formatTimeWib(new Date().toISOString()),
            status: 'UNKNOWN',
            message: 'TIDAK TERDAFTAR',
          },
          ...prev.slice(0, 14),
        ]);
      }
    } finally {
      setRfidInput('');
      setRfidBusy(false);
      setTimeout(() => rfidRef.current?.focus(), 20);
    }
  }

  async function handleQuickSwap(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !swapPrimaryId || !swapBufferId || !swapReason.trim()) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/events/${event.id}/quick-swap`, {
        method: 'POST',
        body: JSON.stringify({
          primary_enrollment_id: swapPrimaryId,
          buffer_enrollment_id: swapBufferId,
          reason: swapReason.trim(),
        }),
      });
      setSwapOpen(false);
      setSwapReason('');
      await loadEvent();
      setBanner({ type: 'ok', text: 'Quick Swap peserta berhasil dicatat.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal melakukan Quick Swap',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSwitchInstructor(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !newInstrNik.trim() || !switchReason.trim()) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/events/${event.id}/switch-instructor`, {
        method: 'POST',
        body: JSON.stringify({
          new_instructor_nik: newInstrNik.trim(),
          reason: switchReason.trim(),
        }),
      });
      setSwitchOpen(false);
      setNewInstrNik('');
      setSwitchReason('');
      await loadEvent();
      setBanner({ type: 'ok', text: 'Instruktur berhasil diganti dan dicatat di log audit.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal mengganti instruktur',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !newDate || !reschedReason.trim()) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/events/${event.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ new_date: newDate, reason: reschedReason.trim() }),
      });
      setReschedOpen(false);
      setNewDate('');
      setReschedReason('');
      await loadEvent();
      setBanner({ type: 'ok', text: 'Jadwal diubah. Permintaan persetujuan DR/FM/08 telah dibuat.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menjadwal ulang',
      });
    } finally {
      setActionBusy(false);
    }
  }

  async function openEnrollModal() {
    setEnrollOpen(true);
    if (employees.length === 0) {
      try {
        const res = await apiFetch<{ employees: EmployeeRow[] }>('/api/employees?status=ACTIVE');
        setEmployees(res.employees || []);
      } catch {
        // ignore
      }
    }
  }

  async function handleEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !enrollNik.trim()) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/events/${event.id}/enrollments`, {
        method: 'POST',
        body: JSON.stringify({ nik: enrollNik.trim(), role_type: enrollRole }),
      });
      setEnrollOpen(false);
      setEnrollNik('');
      await loadEvent();
      setBanner({ type: 'ok', text: 'Peserta berhasil ditambahkan.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menambah peserta',
      });
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-6 text-sm">Memuat konsol sesi...</div>;
  }

  if (error || !event) {
    return (
      <div className="space-y-3 rounded-lg border border-[#7A1C24] bg-[#FFFFFF] p-6 text-sm text-[#7A1C24]">
        <div>{error || 'Sesi tidak ditemukan'}</div>
        <Link to="/ratt" className="inline-block text-[#0F172A] underline">
          Kembali ke daftar RATT
        </Link>
      </div>
    );
  }

  const primaries = event.enrollments.filter((e) => e.role_type === 'PRIMARY');
  const buffers = event.enrollments.filter((e) => e.role_type === 'BUFFER');
  const presentCount = event.enrollments.filter((e) => e.attendance_status === 'PRESENT').length;

  return (
    <div className="space-y-6">
      {/* Header & Top Action Bar */}
      <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link to="/ratt" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#334155] hover:text-[#0F172A]">
            <ArrowLeft size={16} strokeWidth={1.5} />
            <span>Kembali ke Daftar RATT</span>
          </Link>
          <StatusBadge status={event.status} />
        </div>

        <div className="font-mono text-xs font-medium text-[#334155] tabular-nums">
          {event.event_code} &middot; {event.category} &middot; Seksi {event.target_section}
        </div>
        <h1 className="mt-1 break-words text-xl font-semibold text-[#0F172A]">{event.training_title}</h1>
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-[#334155] tabular-nums">
          <span>Tanggal: {formatDateId(event.actual_date || event.planned_date)}</span>
          <span>Ruang: {event.room_name || '-'}</span>
          <span>Instruktur: {event.instructor_name || event.instructor_nik || '-'}</span>
          <span className="font-mono font-semibold text-[#0F172A]">
            Hadir {presentCount} / {primaries.length}
          </span>
        </div>

        {/* Sub-3s Primary Action Buttons */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-300 pt-4">
          {canOperate && (event.status === 'PLANNED' || event.status === 'CONFIRMED' || event.status === 'RESCHEDULED') && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleStart}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
            >
              <Play size={16} strokeWidth={1.5} />
              <span>Mulai Training</span>
            </button>
          )}

          {event.started_at && (
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#2E6F40] hover:bg-[#F1F5F9]"
            >
              <QrCode size={16} strokeWidth={1.5} />
              <span>Tampilkan QR Absensi &amp; Exit</span>
            </button>
          )}

          {canOperate && event.status === 'IN_PROGRESS' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => setConfirmCompleteOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#7A1C24] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90"
            >
              <CheckSquare size={16} strokeWidth={1.5} />
              <span>Selesaikan Training</span>
            </button>
          )}

          {canOperate && primaries.length > 0 && buffers.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSwapPrimaryId(primaries[0].id);
                setSwapBufferId(buffers[0].id);
                setSwapOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <ArrowLeftRight size={16} strokeWidth={1.5} />
              <span>Quick Swap</span>
            </button>
          )}

          {canAdmin && (
            <>
              <button
                type="button"
                onClick={openEnrollModal}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <UserPlus size={16} strokeWidth={1.5} />
                <span>Tambah Peserta</span>
              </button>
              <button
                type="button"
                onClick={() => setSwitchOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <UserCog size={16} strokeWidth={1.5} />
                <span>Ganti Instruktur</span>
              </button>
              <button
                type="button"
                onClick={() => setReschedOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[#7A1C24] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#7A1C24] hover:bg-[#F1F5F9]"
              >
                <CalendarClock size={16} strokeWidth={1.5} />
                <span>Jadwalkan Ulang</span>
              </button>
            </>
          )}
        </div>

        {banner && (
          <div
            className={`mt-4 rounded-md border px-4 py-2.5 text-sm ${
              banner.type === 'ok'
                ? 'border-[#2E6F40] bg-[#FFFFFF] text-[#2E6F40]'
                : 'border-[#7A1C24] bg-[#FFFFFF] text-[#7A1C24]'
            }`}
          >
            {banner.text}
          </div>
        )}
      </div>

      {/* USB HID RFID Scanner Panel */}
      {canOperate && (
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard size={18} strokeWidth={1.5} className="text-[#2E6F40]" />
              <h2 className="text-base font-semibold text-[#0F172A]">Tap Kartu RFID (USB HID)</h2>
            </div>
            <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
              Hadir {presentCount} / {primaries.length}
            </span>
          </div>
          <form onSubmit={handleRfidSubmit} className="flex flex-wrap gap-2">
            <input
              ref={rfidRef}
              type="text"
              value={rfidInput}
              onChange={(e) => setRfidInput(e.target.value)}
              placeholder="Tempelkan kartu RFID atau ketik UID (mis. RFID-PB-001) lalu Enter"
              className="min-h-[48px] min-w-[260px] flex-1 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 font-mono text-base tabular-nums"
            />
            <button
              type="submit"
              disabled={rfidBusy}
              className="min-h-[48px] rounded-md bg-[#2E6F40] px-5 py-2 text-sm font-medium text-[#FFFFFF] disabled:opacity-50"
            >
              {rfidBusy ? 'Memproses...' : 'Catat Tap'}
            </button>
          </form>

          {rfidLogs.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {rfidLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-[#F1F5F9] px-3 py-2 text-xs tabular-nums"
                >
                  <div className="font-mono">
                    <span className="font-semibold text-[#0F172A]">{log.uid}</span> &middot; {log.name} ({log.nik}) &middot; {log.time}
                  </div>
                  <StatusBadge
                    status={log.status === 'PRESENT' ? 'PRESENT' : log.status === 'DUPLICATE' ? 'PENDING' : 'ABSENT'}
                    label={log.message}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Roster Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Daftar Peserta Utama &amp; Cadangan (Buffer)
          </h2>
        </div>
        {event.enrollments.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada peserta terdaftar.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">NIK</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">Peran</th>
                <th className="px-4 py-3">Kehadiran</th>
                <th className="px-4 py-3">Metode</th>
                <th className="px-4 py-3 text-right">L1</th>
                <th className="px-4 py-3 text-right">L2</th>
                <th className="px-4 py-3 text-right">TEI Prov</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {event.enrollments.map((en) => (
                <tr key={en.id} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">{en.nik}</td>
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{en.full_name}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[#334155]">{en.shift_group}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className="rounded border border-slate-300 bg-[#F1F5F9] px-2 py-0.5 font-mono text-xs text-[#334155]">
                      {en.role_type}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <StatusBadge status={en.attendance_status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#334155]">
                    {en.checkin_method || '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {en.score_l1_reaction != null ? en.score_l1_reaction.toFixed(1) : '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {en.l2_post_score != null ? en.l2_post_score.toFixed(1) : '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {en.tei_provisional != null ? en.tei_provisional.toFixed(1) : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Audit PDF Controls */}
      <AuditPdfControls event={event} onApproved={() => void loadEvent()} />

      {/* Modals */}
      <QRModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        eventId={event.id}
        eventCode={event.event_code}
        trainingTitle={event.training_title}
        checkinToken={event.checkin_token}
        exitToken={event.exit_token}
        checkinUnlockAt={event.checkin_qr_unlock_at}
      />

      <ConfirmDialog
        open={confirmCompleteOpen}
        title="Selesaikan Sesi Training?"
        consequence="Status sesi akan berubah menjadi COMPLETED dan tidak dapat dikembalikan ke IN_PROGRESS."
        confirmLabel="Ya, Selesaikan Training"
        loading={actionBusy}
        onConfirm={handleComplete}
        onCancel={() => setConfirmCompleteOpen(false)}
      />

      {/* Quick Swap Modal */}
      {swapOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Quick Swap Peserta</h2>
            <form onSubmit={handleQuickSwap} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Peserta Utama (Diganti) *</label>
                <select
                  value={swapPrimaryId}
                  onChange={(e) => setSwapPrimaryId(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {primaries.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nik} — {p.full_name} ({p.shift_group})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Peserta Cadangan / Buffer *</label>
                <select
                  value={swapBufferId}
                  onChange={(e) => setSwapBufferId(Number(e.target.value))}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {buffers.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nik} — {b.full_name} ({b.shift_group})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Alasan penggantian *</label>
                <input
                  type="text"
                  required
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                  placeholder="Contoh: Operator shift pagi menangani gangguan unit"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSwapOpen(false)} className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">
                  Batal
                </button>
                <button type="submit" disabled={actionBusy} className="min-h-[44px] rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  Konfirmasi Swap
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Switch Instructor Modal */}
      {switchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Ganti Instruktur</h2>
            <form onSubmit={handleSwitchInstructor} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">NIK Instruktur Baru *</label>
                <input
                  type="text"
                  required
                  value={newInstrNik}
                  onChange={(e) => setNewInstrNik(e.target.value)}
                  placeholder="IKPP-2001"
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Alasan penggantian *</label>
                <input
                  type="text"
                  required
                  value={switchReason}
                  onChange={(e) => setSwitchReason(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSwitchOpen(false)} className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">
                  Batal
                </button>
                <button type="submit" disabled={actionBusy} className="min-h-[44px] rounded-md bg-[#7A1C24] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  Konfirmasi Ganti
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {reschedOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-2 text-lg font-semibold text-[#0F172A]">Reschedule Jadwal (DR/FM/08)</h2>
            <p className="mb-4 text-xs text-[#334155]">
              Tindakan ini mengubah status sesi menjadi RESCHEDULED dan membuat permintaan persetujuan DR/FM/08.
            </p>
            <form onSubmit={handleReschedule} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Tanggal Baru *</label>
                <input
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Alasan Penundaan *</label>
                <input
                  type="text"
                  required
                  value={reschedReason}
                  onChange={(e) => setReschedReason(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReschedOpen(false)} className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">
                  Batal
                </button>
                <button type="submit" disabled={actionBusy} className="min-h-[44px] rounded-md bg-[#7A1C24] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  Konfirmasi Reschedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enroll Modal */}
      {enrollOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Tambah Peserta</h2>
            <form onSubmit={handleEnroll} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium">Karyawan *</label>
                <select
                  required
                  value={enrollNik}
                  onChange={(e) => setEnrollNik(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Pilih karyawan...</option>
                  {employees.map((emp) => (
                    <option key={emp.nik} value={emp.nik}>
                      {emp.nik} — {emp.full_name} ({emp.section} / {emp.shift_group})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Peran *</label>
                <select
                  value={enrollRole}
                  onChange={(e) => setEnrollRole(e.target.value as 'PRIMARY' | 'BUFFER')}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PRIMARY">PRIMARY (Utama)</option>
                  <option value="BUFFER">BUFFER (Cadangan)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEnrollOpen(false)} className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">
                  Batal
                </button>
                <button type="submit" disabled={actionBusy} className="min-h-[44px] rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
