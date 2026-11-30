import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, AlertTriangle, XCircle } from 'lucide-react';
import { ApiError, PublicEventInfo, publicFetch } from '../api/client';
import { formatCountdown, formatDateId, formatTimeWib, mapApiErrorToIndonesian } from '../lib/helpers';

const NIK_STORAGE_KEY = 'ikpp_operator_nik';

export function OperatorCheckInPage() {
  const params = useParams<{ eventId?: string }>();
  const [searchParams] = useSearchParams();
  const eventId = Number(params.eventId || searchParams.get('event_id') || searchParams.get('eventId') || 0);
  const token = searchParams.get('token') || '';

  const [eventInfo, setEventInfo] = useState<PublicEventInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [nik, setNik] = useState<string>(() => {
    try {
      return sessionStorage.getItem(NIK_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [nowMs, setNowMs] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [outcome, setOutcome] = useState<
    | null
    | { kind: 'success'; name: string; nik: string; time: string }
    | { kind: 'duplicate'; message: string }
    | { kind: 'error'; message: string }
  >(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!eventId) {
      setInfoError('Training tidak ditemukan / sudah ditutup. Hubungi koordinator.');
      setLoadingInfo(false);
      return;
    }
    setLoadingInfo(true);
    publicFetch<PublicEventInfo>(`/api/public/event-info/${eventId}`)
      .then((info) => {
        setEventInfo(info);
        setInfoError(null);
      })
      .catch(() => {
        setInfoError('Training tidak ditemukan / sudah ditutup. Hubungi koordinator.');
      })
      .finally(() => setLoadingInfo(false));
  }, [eventId]);

  const unlockMs = eventInfo?.checkin_qr_unlock_at ? Date.parse(eventInfo.checkin_qr_unlock_at) : 0;
  const remainingMs = unlockMs ? unlockMs - nowMs : 0;
  const isLocked = Boolean(eventInfo && (!eventInfo.started_at || (unlockMs && remainingMs > 0)));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || isLocked) return;
    const trimmed = nik.trim().toUpperCase();
    if (!trimmed) {
      setOutcome({ kind: 'error', message: 'Masukkan Nomor Induk Karyawan (NIK) terlebih dahulu.' });
      return;
    }
    try {
      sessionStorage.setItem(NIK_STORAGE_KEY, trimmed);
    } catch {
      // ignore
    }
    setSubmitting(true);
    setOutcome(null);
    try {
      const res = await publicFetch<{
        ok: boolean;
        nik: string;
        full_name: string;
        checkin_at: string;
      }>('/api/public/checkin', {
        method: 'POST',
        body: JSON.stringify({ event_id: eventId, token, nik: trimmed }),
      });
      setOutcome({
        kind: 'success',
        name: res.full_name,
        nik: res.nik,
        time: formatTimeWib(res.checkin_at),
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ALREADY_CHECKED_IN') {
          setOutcome({ kind: 'duplicate', message: 'Anda sudah absen pada sesi pelatihan ini.' });
        } else if (err.code === 'EMPLOYEE_NOT_FOUND') {
          setOutcome({ kind: 'error', message: 'NIK tidak terdaftar. Lapor ke instruktur.' });
        } else {
          setOutcome({ kind: 'error', message: mapApiErrorToIndonesian(err.code, err.message) });
        }
      } else {
        setOutcome({ kind: 'error', message: 'Koneksi gagal, coba lagi.' });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] px-4 py-5 text-[#0F172A]">
      <div className="mx-auto w-full max-w-md space-y-4">
        <header className="rounded-lg border border-slate-300 bg-[#334155] p-4 text-[#FFFFFF]">
          <div className="font-mono text-xs text-[#F1F5F9]/80">PT. IKPP Tbk. &middot; ABSENSI QR</div>
          <h1 className="mt-1 text-lg font-semibold">Konfirmasi Kehadiran</h1>
        </header>

        {loadingInfo && (
          <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-6 text-center text-base text-[#334155]">
            Memuat informasi pelatihan...
          </div>
        )}

        {!loadingInfo && infoError && (
          <div className="rounded-lg border border-[#7A1C24] bg-[#7A1C24] p-6 text-[#FFFFFF]">
            <div className="flex items-start gap-3">
              <XCircle size={24} strokeWidth={1.5} className="shrink-0" />
              <div className="text-base font-medium">{infoError}</div>
            </div>
          </div>
        )}

        {!loadingInfo && eventInfo && (
          <>
            <section className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
              <div className="font-mono text-xs font-medium text-[#334155] tabular-nums">
                {eventInfo.event_code} &middot; {eventInfo.target_section}
              </div>
              <h2 className="mt-1 break-words text-base font-semibold leading-snug text-[#0F172A]">
                {eventInfo.training_title}
              </h2>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#334155] tabular-nums">
                <span>Ruang: {eventInfo.room_name || '-'}</span>
                {eventInfo.started_at && <span>Mulai: {formatDateId(eventInfo.started_at)} {formatTimeWib(eventInfo.started_at)}</span>}
              </div>
            </section>

            {isLocked && (
              <div className="rounded-lg border border-[#7A1C24] bg-[#FFFFFF] p-4 text-[#7A1C24]">
                <div className="flex items-start gap-3">
                  <Clock size={22} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                  <div className="space-y-1">
                    <div className="font-semibold">QR Absensi Belum Dibuka</div>
                    <p className="text-sm tabular-nums">
                      {eventInfo.checkin_qr_unlock_at
                        ? `Absen QR dibuka 10 menit setelah training mulai (${formatTimeWib(eventInfo.checkin_qr_unlock_at)}). Sisa waktu: ${formatCountdown(remainingMs)}.`
                        : 'Training belum dimulai oleh instruktur. Silakan tunggu atau gunakan tap kartu RFID.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {outcome?.kind === 'success' ? (
              <div className="rounded-lg border border-[#2E6F40] bg-[#2E6F40] p-6 text-[#FFFFFF]">
                <div className="flex flex-col items-center text-center">
                  <CheckCircle2 size={44} strokeWidth={1.5} />
                  <h3 className="mt-3 text-xl font-semibold">Absen berhasil</h3>
                  <div className="mt-2 text-lg font-medium">{outcome.name}</div>
                  <div className="mt-1 font-mono text-sm tabular-nums">
                    NIK: {outcome.nik} &middot; {outcome.time}
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="space-y-4 rounded-lg border border-slate-300 bg-[#FFFFFF] p-4"
              >
                <div>
                  <label htmlFor="op-nik" className="mb-2 block text-base font-medium text-[#0F172A]">
                    Nomor Induk Karyawan (NIK)
                  </label>
                  <input
                    id="op-nik"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={nik}
                    onChange={(e) => setNik(e.target.value)}
                    placeholder="Contoh: IKPP-4001"
                    className="min-h-[56px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-3 font-mono text-2xl text-[#0F172A] tabular-nums"
                  />
                </div>

                {outcome?.kind === 'duplicate' && (
                  <div className="flex items-start gap-3 rounded-md border border-[#B45309] bg-[#FFFFFF] p-4 text-sm font-medium text-[#B45309]">
                    <AlertTriangle size={20} strokeWidth={1.5} className="shrink-0" />
                    <span>{outcome.message}</span>
                  </div>
                )}

                {outcome?.kind === 'error' && (
                  <div className="flex items-start gap-3 rounded-md border border-[#7A1C24] bg-[#FFFFFF] p-4 text-sm font-medium text-[#7A1C24]">
                    <XCircle size={20} strokeWidth={1.5} className="shrink-0" />
                    <span>{outcome.message}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isLocked}
                  className="min-h-[56px] w-full rounded-md bg-[#2E6F40] px-4 py-3 text-xl font-semibold text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
                >
                  {submitting ? 'Mengirim...' : 'Konfirmasi Kehadiran'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
