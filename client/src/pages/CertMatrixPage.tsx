import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { ApiError, CertMatrixRow, CertificationRow, apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { formatDateId, formatIdr, mapApiErrorToIndonesian } from '../lib/helpers';
import { StatusBadge } from '../components/StatusBadge';

export function CertMatrixPage() {
  const { user } = useAuth();
  const [matrix, setMatrix] = useState<CertMatrixRow[]>([]);
  const [certs, setCerts] = useState<CertificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [certCode, setCertCode] = useState('');
  const [certName, setCertName] = useState('');
  const [authority, setAuthority] = useState<'KEMNAKER' | 'ESDM' | 'KLHK' | 'BPJPH_HAS23000' | 'OTHER'>('KEMNAKER');
  const [section, setSection] = useState(user?.section || 'Power Boiler');
  const [requiredQty, setRequiredQty] = useState(1);
  const [holderNik, setHolderNik] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorPrice, setVendorPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canAdd = user?.role === 'superadmin' || user?.role === 'seksi_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ certifications: CertificationRow[]; matrix: CertMatrixRow[] }>(
        '/api/compliance/certifications'
      );
      setMatrix(res.matrix || []);
      setCerts(res.certifications || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const quotes =
        vendorName.trim() && vendorPrice
          ? [{ vendor: vendorName.trim(), price_idr: Number(vendorPrice) }]
          : [];
      await apiFetch('/api/compliance/certifications', {
        method: 'POST',
        body: JSON.stringify({
          cert_code: certCode.trim(),
          cert_name: certName.trim(),
          authority,
          section: section.trim(),
          required_qty: Number(requiredQty) || 1,
          holder_nik: holderNik.trim() || null,
          expiry_date: expiryDate || null,
          vendor_quotes: quotes,
        }),
      });
      setShowAdd(false);
      setCertCode('');
      setCertName('');
      setHolderNik('');
      setExpiryDate('');
      setVendorName('');
      setVendorPrice('');
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError ? mapApiErrorToIndonesian(err.code, err.message) : 'Gagal menyimpan sertifikasi'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Matriks Kepatuhan Sertifikasi (JML)</h1>
          <p className="text-sm text-[#334155]">
            Gap lisensi regulasi dihitung otomatis terhadap karyawan berstatus ACTIVE beserta penawaran vendor terendah.
          </p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]"
          >
            <Plus size={16} strokeWidth={1.5} />
            <span>Tambah Sertifikasi</span>
          </button>
        )}
      </div>

      {/* Gap Matrix */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">Ringkasan Gap Sertifikasi</h2>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-[#334155]">Memuat matriks sertifikasi...</div>
        ) : matrix.length === 0 ? (
          <div className="p-6 text-sm text-[#334155]">Belum ada data matriks sertifikasi.</div>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
                <th className="px-4 py-3">Kode</th>
                <th className="px-4 py-3">Nama Lisensi</th>
                <th className="px-4 py-3">Seksi</th>
                <th className="px-4 py-3 text-right">Wajib</th>
                <th className="px-4 py-3 text-right">Aktif</th>
                <th className="px-4 py-3 text-right">Resign/Mutasi</th>
                <th className="px-4 py-3 text-right">GAP</th>
                <th className="px-4 py-3">Vendor Terendah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {matrix.map((m) => (
                <tr key={`${m.cert_code}-${m.section}`} className="hover:bg-[#F1F5F9]">
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium">{m.cert_code}</td>
                  <td className="max-w-xs break-words px-4 py-3 font-medium text-[#0F172A]">
                    {m.cert_name}
                    <div className="text-xs font-normal text-[#334155]">{m.authority}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[#334155]">{m.section}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{m.required_qty}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{m.active_employed_holders}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                    {m.resigned_or_transferred_holders}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono text-sm font-semibold tabular-nums ${
                      m.gap > 0 ? 'text-[#7A1C24]' : 'text-[#2E6F40]'
                    }`}
                  >
                    {m.gap}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {m.lowest_vendor_quote ? (
                      <div>
                        <div className="font-medium text-[#0F172A]">{m.lowest_vendor_quote.vendor}</div>
                        <div className="font-mono text-[#334155] tabular-nums">
                          {formatIdr(m.lowest_vendor_quote.price_idr)}
                        </div>
                      </div>
                    ) : (
                      '-'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Detailed Holders */}
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-[#FFFFFF]">
        <div className="border-b border-slate-300 px-5 py-3.5">
          <h2 className="text-base font-semibold text-[#0F172A]">Detail Pemegang Lisensi</h2>
        </div>
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-300 bg-[#F1F5F9] text-xs font-medium text-[#334155]">
              <th className="px-4 py-3">Kode</th>
              <th className="px-4 py-3">Pemegang</th>
              <th className="px-4 py-3">Status Karyawan</th>
              <th className="px-4 py-3">Berlaku s/d</th>
              <th className="px-4 py-3">Alert</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            {certs.map((c) => (
              <tr key={c.id} className="hover:bg-[#F1F5F9]">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{c.cert_code}</td>
                <td className="px-4 py-3">
                  <div className="font-medium text-[#0F172A]">{c.holder_name || '-'}</div>
                  <div className="font-mono text-xs text-[#334155] tabular-nums">{c.holder_nik || '-'}</div>
                </td>
                <td className="px-4 py-3">
                  {c.holder_employment_status ? <StatusBadge status={c.holder_employment_status} /> : '-'}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs tabular-nums">
                  {formatDateId(c.expiry_date)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={c.alert_tier} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
            <h2 className="mb-4 text-lg font-semibold text-[#0F172A]">Tambah Data Sertifikasi</h2>
            <form onSubmit={handleAdd} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Kode Sertifikasi *</label>
                  <input type="text" required value={certCode} onChange={(e) => setCertCode(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm font-mono" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Otoritas *</label>
                  <select value={authority} onChange={(e) => setAuthority(e.target.value as 'KEMNAKER' | 'ESDM' | 'KLHK' | 'BPJPH_HAS23000' | 'OTHER')} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm">
                    <option value="KEMNAKER">KEMNAKER</option>
                    <option value="ESDM">ESDM</option>
                    <option value="KLHK">KLHK</option>
                    <option value="BPJPH_HAS23000">BPJPH_HAS23000</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Nama Lisensi *</label>
                <input type="text" required value={certName} onChange={(e) => setCertName(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Seksi *</label>
                  <input type="text" required value={section} onChange={(e) => setSection(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Jumlah Wajib *</label>
                  <input type="number" min={1} required value={requiredQty} onChange={(e) => setRequiredQty(Number(e.target.value))} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">NIK Pemegang</label>
                  <input type="text" value={holderNik} onChange={(e) => setHolderNik(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Tanggal Kedaluwarsa</label>
                  <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Nama Vendor (opsional)</label>
                  <input type="text" value={vendorName} onChange={(e) => setVendorName(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Harga Vendor (IDR)</label>
                  <input type="number" min={0} value={vendorPrice} onChange={(e) => setVendorPrice(e.target.value)} className="min-h-[44px] w-full rounded border border-slate-300 px-3 font-mono text-sm" />
                </div>
              </div>
              {error && <div className="rounded border border-[#7A1C24] p-2 text-xs text-[#7A1C24]">{error}</div>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="min-h-[44px] rounded border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm">Batal</button>
                <button type="submit" disabled={saving} className="min-h-[44px] rounded bg-[#2E6F40] px-4 py-2 text-sm font-medium text-[#FFFFFF]">
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
