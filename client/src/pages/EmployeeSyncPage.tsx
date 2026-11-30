import React, { useCallback, useEffect, useState } from 'react';
import { Upload, Search } from 'lucide-react';
import { ApiError, EmployeeRow, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function EmployeeSyncPage() {
  const { user } = useAuth();
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [uploading, setUploading] = useState(false);
  const [syncResult, setSyncResult] = useState<{ imported: number; updated: number; deactivated: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isSuperadmin = user?.role === 'superadmin';

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());
    try {
      const res = await apiFetch<{ employees: EmployeeRow[] }>(`/api/employees?${params.toString()}`);
      setEmployees(res.employees || []);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadEmployees();
  }, [loadEmployees]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setSyncResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ imported: number; updated: number; deactivated: number }>(
        '/api/employees/import',
        { method: 'POST', body: formData }
      );
      setSyncResult(res);
      await loadEmployees();
    } catch (err) {
      setError(
        err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal mengimpor data SAP'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#0F172A]">Master Karyawan &amp; Sinkronisasi SAP HR</h1>
        <p className="text-sm text-[#334155]">
          Data master karyawan terhubung ke absensi RFID/QR, matriks sertifikasi JML, dan ikatan dinas.
        </p>
      </div>

      {isSuperadmin && (
        <div className="rounded-lg border border-slate-300 bg-[#FFFFFF] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">Impor CSV / XLSX dari SAP HR</h2>
              <p className="text-xs text-[#334155]">
                Kolom didukung: nik/pernr, full_name, department, section, position, shift_group, superior_nik, rfid_uid, employment_status.
              </p>
            </div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90">
              <Upload size={16} strokeWidth={1.5} />
              <span>{uploading ? 'Mengunggah...' : 'Pilih File CSV / XLSX'}</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                disabled={uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {syncResult && (
            <div className="mt-3 rounded-md border border-[#2E6F40] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#2E6F40] tabular-nums">
              Sinkronisasi selesai: {syncResult.imported} ditambah, {syncResult.updated} diperbarui, {syncResult.deactivated} dinonaktifkan.
            </div>
          )}

          {error && (
            <div className="mt-3 rounded-md border border-[#7A1C24] bg-[#FFFFFF] px-4 py-2.5 text-sm text-[#7A1C24]">
              {error}
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-3 rounded-lg border border-slate-300 bg-[#FFFFFF] p-4">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} strokeWidth={1.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#334155]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari NIK, nama, jabatan, atau RFID"
            className="min-h-[44px] w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-3 py-2 text-sm"
        >
          <option value="">Semua Status</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="RESIGNED">RESIGNED</option>
          <option value="TRANSFERRED">TRANSFERRED</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat data karyawan...</div>
        ) : employees.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data karyawan.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">NIK</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Seksi / Departemen</th>
                <th className="px-4 py-3">Shift</th>
                <th className="px-4 py-3">RFID UID</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {employees.map((emp) => (
                <tr key={emp.nik} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium tabular-nums">
                    {emp.nik}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-[#0F172A]">{emp.full_name}</div>
                    <div className="text-xs text-[#334155]">{emp.position}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium text-[#0F172A]">{emp.section}</div>
                    <div className="text-[#334155]">{emp.department}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[#334155]">{emp.shift_group}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-[#334155] tabular-nums">
                    {emp.rfid_uid || '-'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={emp.employment_status} />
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
