import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  CertMatrixRow,
  EvaluationRow,
  EventRow,
  RetrainingRecord,
  ServiceBondRow,
  apiFetch,
} from '../api/client';
import { formatDateId, formatIdr } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function DashboardPage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [remedialCount, setRemedialCount] = useState(0);
  const [certMatrix, setCertMatrix] = useState<CertMatrixRow[]>([]);
  const [retraining, setRetraining] = useState<RetrainingRecord[]>([]);
  const [bonds, setBonds] = useState<ServiceBondRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      apiFetch<{ events: EventRow[] }>('/api/events'),
      apiFetch<{ remedial_queue: EvaluationRow[] }>('/api/evaluations/remedial'),
      apiFetch<{ matrix: CertMatrixRow[] }>('/api/compliance/certifications'),
      apiFetch<{ retraining_records: RetrainingRecord[] }>('/api/compliance/retraining'),
      apiFetch<{ service_bonds: ServiceBondRow[] }>('/api/compliance/service-bonds'),
    ]).then(([ev, rem, cert, ret, bnd]) => {
      if (ev.status === 'fulfilled') setEvents(ev.value.events || []);
      if (rem.status === 'fulfilled') setRemedialCount((rem.value.remedial_queue || []).length);
      if (cert.status === 'fulfilled') setCertMatrix(cert.value.matrix || []);
      if (ret.status === 'fulfilled') setRetraining(ret.value.retraining_records || []);
      if (bnd.status === 'fulfilled') setBonds(bnd.value.service_bonds || []);
      setLoading(false);
    });
  }, []);

  const inProgressCount = events.filter((e) => e.status === 'IN_PROGRESS').length;
  const certGapCount = certMatrix.filter((m) => m.gap > 0).length;
  const pendingRetraining = retraining.filter((r) => r.status === 'PENDING').length;
  const bondAlerts = bonds.filter((b) => b.alert_flag === 'OFFBOARDING_ALERT');

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-6 text-base text-[#334155]">
        Memuat ringkasan operasional...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Ringkasan Operasional T&amp;D</h1>
          <p className="text-sm text-[#334155]">
            Pemantauan RATT, evaluasi TEI, kepatuhan sertifikasi, dan ikatan dinas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/ratt"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90"
          >
            <span>Kelola RATT</span>
            <ArrowRight size={16} strokeWidth={1.5} />
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Total Event RATT</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {events.length}
          </div>
          <div className="mt-1 text-xs text-[#334155] tabular-nums">{inProgressCount} sedang berjalan</div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Antrian Remedial</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              remedialCount > 0 ? 'text-[#7A1C24]' : 'text-[#2E6F40]'
            }`}
          >
            {remedialCount}
          </div>
          <div className="mt-1 text-xs text-[#334155]">Nilai L2 di bawah 70</div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Gap Sertifikasi</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              certGapCount > 0 ? 'text-[#7A1C24]' : 'text-[#2E6F40]'
            }`}
          >
            {certGapCount}
          </div>
          <div className="mt-1 text-xs text-[#334155]">Lisensi wajib kurang</div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Retraining Pending</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#B45309] tabular-nums">
            {pendingRetraining}
          </div>
          <div className="mt-1 text-xs text-[#334155]">Menunggu verifikasi</div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Alert Ikatan Dinas</div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              bondAlerts.length > 0 ? 'text-[#7A1C24]' : 'text-[#2E6F40]'
            }`}
          >
            {bondAlerts.length}
          </div>
          <div className="mt-1 text-xs text-[#334155]">Offboarding aktif</div>
        </div>

        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
          <div className="text-xs font-medium text-[#334155]">Sertifikasi Terpantau</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#0F172A] tabular-nums">
            {certMatrix.length}
          </div>
          <div className="mt-1 text-xs text-[#334155]">Kemnaker / ESDM / KLHK</div>
        </div>
      </div>

      {/* Main Split: Upcoming Events + Compliance Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F172A]">Jadwal RATT Terbaru</h2>
            <Link to="/ratt" className="text-sm font-medium text-[#2E6F40] hover:underline">
              Lihat semua
            </Link>
          </div>
          {events.length === 0 ? (
            <p className="text-sm text-[#334155]">Belum ada data jadwal RATT.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                    <th className="px-3 py-2.5">Kode</th>
                    <th className="px-3 py-2.5">Judul Pelatihan</th>
                    <th className="px-3 py-2.5">Tanggal</th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300">
                  {events.slice(0, 6).map((ev) => (
                    <tr key={ev.id} className="hover:bg-[#F1F5F9]">
                      <td className="px-3 py-3 font-mono text-xs tabular-nums">
                        <Link to={`/sessions/${ev.id}`} className="font-medium text-[#2E6F40] hover:underline">
                          {ev.event_code}
                        </Link>
                      </td>
                      <td className="max-w-xs break-words px-3 py-3 font-medium text-[#0F172A]">
                        {ev.training_title}
                        <div className="text-xs font-normal text-[#334155]">{ev.target_section}</div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-[#334155] tabular-nums">
                        {formatDateId(ev.actual_date || ev.planned_date)}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={ev.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="space-y-4 rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
          <h2 className="text-base font-semibold text-[#0F172A]">Peringatan Kepatuhan</h2>

          {certMatrix.filter((m) => m.gap > 0).length === 0 && bondAlerts.length === 0 ? (
            <p className="text-sm text-[#334155]">Tidak ada peringatan kritis saat ini.</p>
          ) : (
            <div className="space-y-3">
              {certMatrix
                .filter((m) => m.gap > 0)
                .map((m) => (
                  <div
                    key={`${m.cert_code}-${m.section}`}
                    className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] p-3 text-sm"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#7A1C24]">{m.cert_code}</span>
                      <span className="font-mono text-xs font-semibold text-[#7A1C24] tabular-nums">
                        GAP: {m.gap}
                      </span>
                    </div>
                    <div className="mt-1 font-medium text-[#0F172A]">{m.cert_name}</div>
                    <div className="mt-0.5 text-xs text-[#334155]">
                      Seksi {m.section} &middot; Aktif {m.active_employed_holders}/{m.required_qty}
                    </div>
                  </div>
                ))}

              {bondAlerts.map((b) => (
                <div
                  key={b.id}
                  className="rounded-md border border-[#7A1C24] bg-[#FFFFFF] p-3 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#7A1C24]">OFFBOARDING_ALERT</span>
                    <span className="font-mono text-xs font-semibold text-[#7A1C24] tabular-nums">
                      {formatIdr(b.bond_amount_idr)}
                    </span>
                  </div>
                  <div className="mt-1 font-medium text-[#0F172A]">
                    {b.full_name} ({b.nik})
                  </div>
                  <div className="mt-0.5 text-xs text-[#334155]">{b.training_title}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
