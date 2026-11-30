import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { ApiError, EventRow, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function EventsListPage() {
  const { user, allowedSections } = useAuth();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'INTERNAL' | 'ATC' | 'LDP' | 'EXTERNAL'>('INTERNAL');
  const [targetSection, setTargetSection] = useState(user?.section || 'Power Boiler');
  const [painPoint, setPainPoint] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const [roomName, setRoomName] = useState('');
  const [cateringPax, setCateringPax] = useState(10);
  const [isL3Required, setIsL3Required] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const canCreate = user?.role === 'superadmin' || user?.role === 'seksi_admin';
  const isPlantWide = allowedSections.includes('*');

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (categoryFilter) params.set('category', categoryFilter);
    try {
      const res = await apiFetch<{ events: EventRow[] }>(`/api/events?${params.toString()}`);
      setEvents(res.events || []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !plannedDate) {
      setFormError('Judul pelatihan dan tanggal rencana wajib diisi');
      return;
    }
    setCreating(true);
    try {
      await apiFetch('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          training_title: title.trim(),
          category,
          target_section: targetSection.trim(),
          pain_point_tag: painPoint.trim() || null,
          planned_date: plannedDate,
          room_name: roomName.trim() || null,
          catering_pax: Number(cateringPax) || 0,
          is_l3_required: isL3Required,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setPainPoint('');
      setPlannedDate('');
      setRoomName('');
      await fetchEvents();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan event'
      );
    } finally {
      setCreating(false);
    }
  }

  const filtered = events.filter((ev) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      ev.event_code.toLowerCase().includes(q) ||
      ev.training_title.toLowerCase().includes(q) ||
      ev.target_section.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">RATT &amp; Operasional Hari-H</h1>
          <p className="text-sm text-[#334155]">
            Daftar jadwal pelatihan, absensi RFID/QR, quick swap, dan dokumen audit.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90"
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Buat Event RATT</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#334155]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode atau judul"
            className="min-h-[44px] w-full rounded-md border border-slate-300 bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm"
        >
          <option value="">Semua Kategori</option>
          <option value="INTERNAL">INTERNAL</option>
          <option value="ATC">ATC</option>
          <option value="LDP">LDP</option>
          <option value="EXTERNAL">EXTERNAL</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm"
        >
          <option value="">Semua Status</option>
          <option value="PLANNED">PLANNED</option>
          <option value="CONFIRMED">CONFIRMED</option>
          <option value="IN_PROGRESS">IN_PROGRESS</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="RESCHEDULED">RESCHEDULED</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat daftar RATT...</div>
        ) : filtered.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data pelatihan yang sesuai filter.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Judul Pelatihan</th>
                <th className="px-4 py-3">Seksi</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Peserta</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {filtered.map((ev) => (
                <tr key={ev.id} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-[#0F172A] tabular-nums">
                    {ev.event_code}
                  </td>
                  <td className="max-w-md break-words px-4 py-3 font-medium text-[#0F172A]">
                    {ev.training_title}
                    <div className="mt-0.5 text-xs font-normal text-[#334155]">
                      {ev.category} {ev.is_l3_required ? '· Wajib L3 60-Hari' : ''}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[#334155]">{ev.target_section}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#334155] tabular-nums">
                    {formatDateId(ev.actual_date || ev.planned_date)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#0F172A] tabular-nums">
                    Hadir {Number(ev.present_count || 0)} / {Number(ev.primary_count || 0)} (+{Number(ev.buffer_count || 0)} buffer)
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ev.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link
                      to={`/sessions/${ev.id}`}
                      className="inline-flex min-h-[40px] items-center rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
                    >
                      Buka Konsol
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Buat Event RATT Baru</h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-[#0F172A]">Judul pelatihan *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Kategori *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as 'INTERNAL' | 'ATC' | 'LDP' | 'EXTERNAL')}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="INTERNAL">INTERNAL</option>
                    <option value="ATC">ATC</option>
                    <option value="LDP">LDP</option>
                    <option value="EXTERNAL">EXTERNAL</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Seksi tujuan *</label>
                  <input
                    type="text"
                    required
                    disabled={!isPlantWide}
                    value={targetSection}
                    onChange={(e) => setTargetSection(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-[#F1F5F9]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Tanggal rencana *</label>
                  <input
                    type="date"
                    required
                    value={plannedDate}
                    onChange={(e) => setPlannedDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Ruang pelatihan</label>
                  <input
                    type="text"
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Tag isu operasional</label>
                  <input
                    type="text"
                    value={painPoint}
                    onChange={(e) => setPainPoint(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-[#0F172A]">Konsumsi (pax)</label>
                  <input
                    type="number"
                    min={0}
                    value={cateringPax}
                    onChange={(e) => setCateringPax(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={isL3Required}
                  onChange={(e) => setIsL3Required(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Wajib Evaluasi L3 60-Hari (sesi kunci/wajib)</span>
              </label>

              {formError && (
                <div className="rounded-md border border-[#7A1C24] p-3 text-sm text-[#7A1C24]">{formError}</div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[44px] rounded-md bg-[#2E6F40] px-5 py-2 text-sm font-medium text-[#FFFFFF] disabled:opacity-50"
                >
                  {creating ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
