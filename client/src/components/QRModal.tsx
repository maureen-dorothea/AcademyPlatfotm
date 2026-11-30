import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, ExternalLink, Maximize2, Minimize2, X, Check } from 'lucide-react';
import { formatCountdown, formatTimeWib } from '../lib/helpers';

interface QRModalProps {
  open: boolean;
  onClose: () => void;
  eventId: number;
  eventCode: string;
  trainingTitle: string;
  checkinToken: string | null;
  exitToken: string | null;
  checkinUnlockAt: string | null;
}

export function QRModal({
  open,
  onClose,
  eventId,
  eventCode,
  trainingTitle,
  checkinToken,
  exitToken,
  checkinUnlockAt,
}: QRModalProps) {
  const [checkinQrUrl, setCheckinQrUrl] = useState<string>('');
  const [exitQrUrl, setExitQrUrl] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(Date.now());
  const [fullscreen, setFullscreen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const checkinLink = checkinToken
    ? `${origin}/checkin/${eventId}?token=${encodeURIComponent(checkinToken)}`
    : '';
  const exitLink = exitToken
    ? `${origin}/exit-eval/${eventId}?token=${encodeURIComponent(exitToken)}`
    : '';

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (checkinLink) {
      QRCode.toDataURL(checkinLink, {
        width: 280,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      })
        .then(setCheckinQrUrl)
        .catch(() => setCheckinQrUrl(''));
    }
    if (exitLink) {
      QRCode.toDataURL(exitLink, {
        width: 280,
        margin: 2,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      })
        .then(setExitQrUrl)
        .catch(() => setExitQrUrl(''));
    }
  }, [open, checkinLink, exitLink]);

  if (!open) return null;

  const unlockMs = checkinUnlockAt ? Date.parse(checkinUnlockAt) : 0;
  const remainingMs = unlockMs ? unlockMs - nowMs : 0;
  const isCheckinUnlocked = !unlockMs || remainingMs <= 0;

  const copyLink = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/75 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`overflow-y-auto rounded-lg border border-slate-300 bg-[#FFFFFF] p-6 ${
          fullscreen ? 'h-full w-full max-w-none' : 'max-h-[92vh] w-full max-w-4xl'
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-300 pb-4">
          <div className="min-w-0">
            <div className="font-mono text-sm font-medium text-[#334155] tabular-nums">
              {eventCode}
            </div>
            <h2 className="break-words text-lg font-semibold text-[#0F172A]">{trainingTitle}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              {fullscreen ? <Minimize2 size={16} strokeWidth={1.5} /> : <Maximize2 size={16} strokeWidth={1.5} />}
              <span>{fullscreen ? 'Keluar Layar Penuh' : 'Tampilkan Layar Penuh'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup modal QR"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-slate-300 bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Start Check-In QR */}
          <div className="flex flex-col items-center rounded-lg border border-slate-300 bg-[#F1F5F9] p-5">
            <h3 className="text-base font-semibold text-[#0F172A]">1. QR Absensi Awal (Menit ke-10)</h3>
            <p className="mt-1 text-center text-xs text-[#334155]">
              Khusus absensi kehadiran (tanpa L1/L2). Tap RFID tetap aktif sejak menit ke-0.
            </p>

            <div className="mt-3 w-full">
              {isCheckinUnlocked ? (
                <div className="rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-3 py-2 text-center text-sm font-medium text-[#2E6F40]">
                  AKTIF — Scan untuk Absensi Kehadiran
                </div>
              ) : (
                <div className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] px-3 py-2 text-center text-sm font-medium text-[#7A1C24] tabular-nums">
                  Terkunci — Terbuka dalam {formatCountdown(remainingMs)} ({formatTimeWib(checkinUnlockAt)})
                </div>
              )}
            </div>

            <div className="mt-4 rounded-md border border-slate-300 bg-[#FFFFFF] p-3">
              {checkinQrUrl ? (
                <img src={checkinQrUrl} alt="QR Absensi Awal" className="h-[240px] w-[240px]" />
              ) : (
                <div className="flex h-[240px] w-[240px] items-center justify-center text-sm text-[#334155]">
                  QR belum tersedia
                </div>
              )}
            </div>

            {checkinLink && (
              <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => copyLink('checkin', checkinLink)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                >
                  {copiedKey === 'checkin' ? <Check size={16} strokeWidth={1.5} className="text-[#2E6F40]" /> : <Copy size={16} strokeWidth={1.5} />}
                  <span>{copiedKey === 'checkin' ? 'Tersalin' : 'Salin Tautan'}</span>
                </button>
                <a
                  href={checkinLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                >
                  <ExternalLink size={16} strokeWidth={1.5} />
                  <span>Buka Halaman</span>
                </a>
              </div>
            )}
          </div>

          {/* Exit Evaluation QR */}
          <div className="flex flex-col items-center rounded-lg border border-slate-300 bg-[#F1F5F9] p-5">
            <h3 className="text-base font-semibold text-[#0F172A]">2. QR Evaluasi Akhir (L1 + L2)</h3>
            <p className="mt-1 text-center text-xs text-[#334155]">
              Untuk seluruh peserta berstatus HADIR (baik RFID maupun QR) di akhir sesi.
            </p>

            <div className="mt-3 w-full">
              <div className="rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-3 py-2 text-center text-sm font-medium text-[#2E6F40]">
                AKTIF — Reaksi L1 &amp; Post-Test L2
              </div>
            </div>

            <div className="mt-4 rounded-md border border-slate-300 bg-[#FFFFFF] p-3">
              {exitQrUrl ? (
                <img src={exitQrUrl} alt="QR Evaluasi Akhir" className="h-[240px] w-[240px]" />
              ) : (
                <div className="flex h-[240px] w-[240px] items-center justify-center text-sm text-[#334155]">
                  QR belum tersedia
                </div>
              )}
            </div>

            {exitLink && (
              <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => copyLink('exit', exitLink)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                >
                  {copiedKey === 'exit' ? <Check size={16} strokeWidth={1.5} className="text-[#2E6F40]" /> : <Copy size={16} strokeWidth={1.5} />}
                  <span>{copiedKey === 'exit' ? 'Tersalin' : 'Salin Tautan'}</span>
                </button>
                <a
                  href={exitLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                >
                  <ExternalLink size={16} strokeWidth={1.5} />
                  <span>Buka Halaman</span>
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
