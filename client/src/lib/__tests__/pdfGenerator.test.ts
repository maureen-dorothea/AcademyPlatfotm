import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  UnsignedDocumentError,
  VerifiedApprovalRecord,
  assertApprovedForStamping,
  filterVerifiedApprovals,
  generateDRFM05,
  generateDRFM07,
  generateDRFM08,
  generateMergedAuditPackage,
  sanitizeWinAnsi,
} from '../pdfGenerator';

// Minimal valid 1x1 PNG (base64)
const VALID_1X1_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

const SAMPLE_SVG_DATA_URL =
  'data:image/svg+xml;base64,' +
  Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><path d="M5 30 Q 60 5 115 30" stroke="#0F172A" fill="none"/></svg>').toString('base64');

function hasPdfHeader(bytes: Uint8Array): boolean {
  const head = new TextDecoder().decode(bytes.slice(0, 5));
  return head === '%PDF-';
}

const sampleDrfm05 = {
  event_code: 'RATT-2026-001',
  training_title: 'Pengoperasian & Pemeliharaan Boiler Tekanan Tinggi — SOP DR/OP/02 (Nilai ≥ 70)',
  target_section: 'Power Boiler',
  category: 'INTERNAL',
  date: '2026-11-30',
  room_name: 'Ruang Training Meranti Lt. 2',
  instructor_name: 'Ir. Bambang Hermawan',
  instructor_nik: 'IKPP-2001',
  participants: [
    {
      nik: 'IKPP-4001',
      full_name: 'Dedi Kurniawan',
      shift_group: 'Shift A',
      role_type: 'PRIMARY',
      attendance_status: 'PRESENT',
      checkin_method: 'RFID_TAP',
      checkin_at: '2026-11-30T08:05:00.000Z',
    },
    {
      nik: 'IKPP-4002',
      full_name: 'Ahmad Fauzi',
      shift_group: 'Shift B',
      role_type: 'PRIMARY',
      attendance_status: 'ABSENT',
      checkin_method: null,
      checkin_at: null,
    },
  ],
};

const sampleDrfm07 = {
  event_code: 'RATT-2026-001',
  training_title: 'Pengoperasian & Pemeliharaan Boiler Tekanan Tinggi',
  target_section: 'Power Boiler',
  date: '2026-11-30',
  absences: [
    {
      nik: 'IKPP-4002',
      full_name: 'Ahmad Fauzi',
      shift_group: 'Shift B',
      role_type: 'PRIMARY',
      attendance_status: 'ABSENT',
      reason: 'Gangguan operasional unit',
    },
  ],
};

const sampleDrfm08 = {
  event_code: 'RATT-2026-001',
  training_title: 'Pengoperasian & Pemeliharaan Boiler Tekanan Tinggi',
  target_section: 'Power Boiler',
  previous_date: '2026-11-30',
  new_date: '2026-12-05',
  reason: 'Shutdown pemeliharaan boiler — penyesuaian jadwal shift',
  requested_by_nik: 'IKPP-1001',
};

const verifiedApprovalPng: VerifiedApprovalRecord = {
  id: 1,
  document_type: 'DR/FM/05',
  document_ref_id: '1',
  status: 'APPROVED',
  approver_nik: 'IKPP-3001',
  acted_by_nik: 'IKPP-3001',
  approver_name: 'Drs. Eko Prasetyo',
  approver_role: 'ka_seksi',
  approved_at: '2026-11-30T09:00:00.000Z',
  document_hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0',
  signature_data_url: VALID_1X1_PNG_DATA_URL,
};

describe('pdfGenerator (F18 Client-Side Audit PDF Engine)', () => {
  it('sanitizes WinAnsi characters safely without throwing', () => {
    const out = sanitizeWinAnsi('Boiler — “Tinggi” → Nilai ≥ 70 & ≤ 100 • OK');
    expect(out).toBe('Boiler -- "Tinggi" -> Nilai >= 70 & <= 100 - OK');
  });

  it('refuses stamping unsigned documents when requireApproval is true', async () => {
    expect(() => assertApprovedForStamping([], 'DR/FM/05')).toThrow(UnsignedDocumentError);

    const pendingWithFakeSig: VerifiedApprovalRecord = {
      ...verifiedApprovalPng,
      status: 'PENDING',
      approved_at: null,
    };
    expect(filterVerifiedApprovals([pendingWithFakeSig], 'DR/FM/05')).toEqual([]);

    await expect(
      generateDRFM05(sampleDrfm05, [pendingWithFakeSig], { requireApproval: true })
    ).rejects.toThrow(UnsignedDocumentError);
  });

  it('generates valid unsigned draft PDFs for DR/FM/05, DR/FM/07, DR/FM/08 with %PDF- header', async () => {
    const b05 = await generateDRFM05(sampleDrfm05, []);
    const b07 = await generateDRFM07(sampleDrfm07, []);
    const b08 = await generateDRFM08(sampleDrfm08, []);

    for (const bytes of [b05, b07, b08]) {
      expect(bytes.byteLength).toBeGreaterThan(500);
      expect(hasPdfHeader(bytes)).toBe(true);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    }
  });

  it('embeds PNG signature cleanly when verified approval_logs record is provided', async () => {
    const unsignedBytes = await generateDRFM05(sampleDrfm05, []);
    const signedBytes = await generateDRFM05(sampleDrfm05, [verifiedApprovalPng], {
      requireApproval: true,
    });

    expect(hasPdfHeader(signedBytes)).toBe(true);
    expect(signedBytes.byteLength).toBeGreaterThan(unsignedBytes.byteLength);
    const doc = await PDFDocument.load(signedBytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it('handles seeded SVG signature data URLs gracefully in Node without throwing', async () => {
    const svgApproval: VerifiedApprovalRecord = {
      ...verifiedApprovalPng,
      document_type: 'DR/FM/08',
      signature_data_url: SAMPLE_SVG_DATA_URL,
    };
    const bytes = await generateDRFM08(sampleDrfm08, [svgApproval], { requireApproval: true });
    expect(hasPdfHeader(bytes)).toBe(true);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it('generates One-Click Merged Audit Package combining Cover, Summary, DR/FM/05, DR/FM/07, DR/FM/08', async () => {
    const mergedBytes = await generateMergedAuditPackage({
      drfm05: sampleDrfm05,
      drfm05Approvals: [verifiedApprovalPng],
      drfm07: sampleDrfm07,
      drfm07Approvals: [],
      drfm08: sampleDrfm08,
      drfm08Approvals: [],
      summary: {
        total_enrolled: 2,
        total_present: 1,
        remedial_count: 0,
        avg_l1: 90,
        avg_l2: 85,
        avg_l3: null,
        avg_tei_provisional: 86.5,
        avg_tei_final: null,
      },
    });

    expect(hasPdfHeader(mergedBytes)).toBe(true);
    const doc = await PDFDocument.load(mergedBytes);
    // Cover + Summary + DR/FM/05 + DR/FM/07 + DR/FM/08 = 5 pages
    expect(doc.getPageCount()).toBe(5);
  });
});
