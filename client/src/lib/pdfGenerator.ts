import { PDFDocument, PDFPage, StandardFonts, degrees, rgb } from 'pdf-lib';

export interface VerifiedApprovalRecord {
  id?: number;
  document_type: 'DR/FM/05' | 'DR/FM/07' | 'DR/FM/08';
  document_ref_id: string;
  status: string;
  approver_nik: string;
  acted_by_nik?: string | null;
  approver_name?: string | null;
  approver_position?: string | null;
  approver_role?: string | null;
  approved_at: string | null;
  document_hash: string;
  signature_data_url?: string | null;
}

export interface PdfGenerateOptions {
  /** When true, refuses to generate/stamp if no verified approval record exists. */
  requireApproval?: boolean;
}

export class UnsignedDocumentError extends Error {
  code = 'UNSIGNED_DOCUMENT_ERROR';
  constructor(docType: string) {
    super(`Dokumen ${docType} belum disetujui. Stempel tanda tangan ditolak tanpa approval_logs terverifikasi.`);
    this.name = 'UnsignedDocumentError';
  }
}

export interface Drfm05Participant {
  nik: string;
  full_name: string;
  shift_group: string;
  role_type: string;
  attendance_status: string;
  checkin_method: string | null;
  checkin_at: string | null;
}

export interface Drfm05Data {
  event_code: string;
  training_title: string;
  target_section: string;
  category: string;
  date: string;
  room_name?: string | null;
  instructor_name?: string | null;
  instructor_nik?: string | null;
  participants: Drfm05Participant[];
}

export interface Drfm07AbsenceRow {
  nik: string;
  full_name: string;
  shift_group: string;
  role_type: string;
  attendance_status: string;
  reason?: string | null;
}

export interface Drfm07Data {
  event_code: string;
  training_title: string;
  target_section: string;
  date: string;
  absences: Drfm07AbsenceRow[];
}

export interface Drfm08Data {
  event_code: string;
  training_title: string;
  target_section: string;
  previous_date: string;
  new_date: string;
  reason: string;
  requested_by_nik?: string | null;
}

export interface AuditPackageSummary {
  total_enrolled: number;
  total_present: number;
  remedial_count: number;
  avg_l1?: number | null;
  avg_l2?: number | null;
  avg_l3?: number | null;
  avg_tei_provisional?: number | null;
  avg_tei_final?: number | null;
}

export interface AuditPackageBundle {
  drfm05: Drfm05Data;
  drfm05Approvals: VerifiedApprovalRecord[];
  drfm07?: Drfm07Data;
  drfm07Approvals?: VerifiedApprovalRecord[];
  drfm08?: Drfm08Data;
  drfm08Approvals?: VerifiedApprovalRecord[];
  summary?: AuditPackageSummary;
  generated_at?: string;
}

const COLOR_INK = rgb(0.059, 0.09, 0.165); // #0F172A
const COLOR_SLATE = rgb(0.2, 0.255, 0.333); // #334155
const COLOR_GREEN = rgb(0.18, 0.435, 0.251); // #2E6F40
const COLOR_MAROON = rgb(0.478, 0.11, 0.141); // #7A1C24
const COLOR_SURFACE = rgb(0.945, 0.961, 0.976); // #F1F5F9
const COLOR_BORDER = rgb(0.796, 0.835, 0.882); // slate-300

export function sanitizeWinAnsi(input: unknown): string {
  if (input === null || input === undefined) return '';
  let s = String(input);
  const replacements: Array<[RegExp, string]> = [
    [/\u2014/g, '--'],
    [/\u2013/g, '-'],
    [/[\u201C\u201D]/g, '"'],
    [/[\u2018\u2019]/g, "'"],
    [/\u2192/g, '->'],
    [/\u2190/g, '<-'],
    [/\u2265/g, '>='],
    [/\u2264/g, '<='],
    [/\u00D7/g, 'x'],
    [/\u2022/g, '-'],
    [/\u00A0/g, ' '],
    [/[\r\n\t]+/g, ' '],
  ];
  for (const [pattern, rep] of replacements) {
    s = s.replace(pattern, rep);
  }
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += s[i];
    } else {
      out += '?';
    }
  }
  return out;
}

export function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizeWinAnsi(text).trim();
  if (!clean) return ['-'];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function filterVerifiedApprovals(
  approvals: VerifiedApprovalRecord[] | undefined | null,
  expectedDocType?: 'DR/FM/05' | 'DR/FM/07' | 'DR/FM/08'
): VerifiedApprovalRecord[] {
  return (approvals || []).filter(
    (a) =>
      a &&
      a.status === 'APPROVED' &&
      Boolean(a.approved_at) &&
      Boolean(a.approver_nik) &&
      Boolean(a.document_hash) &&
      (!expectedDocType || a.document_type === expectedDocType)
  );
}

export function assertApprovedForStamping(
  approvals: VerifiedApprovalRecord[] | undefined | null,
  expectedDocType: 'DR/FM/05' | 'DR/FM/07' | 'DR/FM/08'
): VerifiedApprovalRecord[] {
  const verified = filterVerifiedApprovals(approvals, expectedDocType);
  if (verified.length === 0) {
    throw new UnsignedDocumentError(expectedDocType);
  }
  return verified;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

async function rasterizeSvgDataUrlToPngBytes(svgDataUrl: string): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  try {
    return await new Promise<Uint8Array | null>((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), 1500);
      img.onload = () => {
        clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 280;
          canvas.height = 84;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const pngUrl = canvas.toDataURL('image/png');
          const parts = pngUrl.split(',');
          resolve(parts[1] ? decodeBase64ToBytes(parts[1]) : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      img.src = svgDataUrl;
    });
  } catch {
    return null;
  }
}

async function drawSignatureBlock(
  pdfDoc: PDFDocument,
  page: PDFPage,
  verified: VerifiedApprovalRecord[],
  yTop: number
): Promise<void> {
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  page.drawLine({
    start: { x: 40, y: yTop },
    end: { x: 555, y: yTop },
    thickness: 1,
    color: COLOR_BORDER,
  });

  if (verified.length === 0) {
    // Unsigned draft: NEVER embed any signature image
    page.drawRectangle({
      x: 40,
      y: yTop - 68,
      width: 515,
      height: 56,
      borderColor: COLOR_MAROON,
      borderWidth: 1,
      color: COLOR_SURFACE,
    });
    page.drawText(sanitizeWinAnsi('STATUS: UNAPPROVED / PENDING DIGITAL APPROVAL'), {
      x: 52,
      y: yTop - 32,
      size: 10,
      font: fontBold,
      color: COLOR_MAROON,
    });
    page.drawText(
      sanitizeWinAnsi(
        'Tanda tangan digital hanya dicetak setelah approval_logs terverifikasi di sistem.'
      ),
      {
        x: 52,
        y: yTop - 50,
        size: 8.5,
        font,
        color: COLOR_SLATE,
      }
    );

    // Diagonal watermark across page
    page.drawText(sanitizeWinAnsi('PENDING APPROVAL - UNSIGNED DRAFT'), {
      x: 95,
      y: 360,
      size: 24,
      font: fontBold,
      color: COLOR_MAROON,
      opacity: 0.16,
      rotate: degrees(32),
    });
    return;
  }

  const cols = verified.slice(0, 2);
  for (let idx = 0; idx < cols.length; idx++) {
    const rec = cols[idx];
    const xBase = idx === 0 ? 40 : 305;
    const boxWidth = 245;

    page.drawRectangle({
      x: xBase,
      y: yTop - 108,
      width: boxWidth,
      height: 98,
      borderColor: COLOR_GREEN,
      borderWidth: 1,
      color: rgb(1, 1, 1),
    });

    page.drawText(sanitizeWinAnsi(`Disetujui Secara Digital (${rec.document_type})`), {
      x: xBase + 8,
      y: yTop - 22,
      size: 8,
      font: fontBold,
      color: COLOR_GREEN,
    });

    let imageEmbedded = false;
    const sigUrl = rec.signature_data_url || '';
    if (sigUrl.startsWith('data:image/png;base64,')) {
      try {
        const b64 = sigUrl.slice('data:image/png;base64,'.length);
        const bytes = decodeBase64ToBytes(b64);
        const pngImage = await pdfDoc.embedPng(bytes);
        const dims = pngImage.scaleToFit(130, 34);
        page.drawImage(pngImage, {
          x: xBase + 8,
          y: yTop - 60,
          width: dims.width,
          height: dims.height,
        });
        imageEmbedded = true;
      } catch {
        imageEmbedded = false;
      }
    } else if (sigUrl.startsWith('data:image/jpeg;base64,')) {
      try {
        const b64 = sigUrl.slice('data:image/jpeg;base64,'.length);
        const bytes = decodeBase64ToBytes(b64);
        const jpgImage = await pdfDoc.embedJpg(bytes);
        const dims = jpgImage.scaleToFit(130, 34);
        page.drawImage(jpgImage, {
          x: xBase + 8,
          y: yTop - 60,
          width: dims.width,
          height: dims.height,
        });
        imageEmbedded = true;
      } catch {
        imageEmbedded = false;
      }
    } else if (sigUrl.startsWith('data:image/svg+xml')) {
      const pngBytes = await rasterizeSvgDataUrlToPngBytes(sigUrl);
      if (pngBytes) {
        try {
          const pngImage = await pdfDoc.embedPng(pngBytes);
          const dims = pngImage.scaleToFit(130, 34);
          page.drawImage(pngImage, {
            x: xBase + 8,
            y: yTop - 60,
            width: dims.width,
            height: dims.height,
          });
          imageEmbedded = true;
        } catch {
          imageEmbedded = false;
        }
      }
    }

    if (!imageEmbedded) {
      page.drawRectangle({
        x: xBase + 8,
        y: yTop - 58,
        width: 140,
        height: 28,
        borderColor: COLOR_GREEN,
        borderWidth: 0.75,
        color: COLOR_SURFACE,
      });
      page.drawText(sanitizeWinAnsi('[DIGITALLY SIGNED]'), {
        x: xBase + 16,
        y: yTop - 48,
        size: 8.5,
        font: fontBold,
        color: COLOR_GREEN,
      });
    }

    const nameLine = rec.approver_name
      ? `${rec.approver_name} (${rec.approver_role || 'Approver'})`
      : rec.approver_nik;
    page.drawText(sanitizeWinAnsi(nameLine), {
      x: xBase + 8,
      y: yTop - 72,
      size: 8,
      font: fontBold,
      color: COLOR_INK,
    });
    const nikLine =
      rec.acted_by_nik && rec.acted_by_nik !== rec.approver_nik
        ? `NIK: ${rec.approver_nik} (Acted by: ${rec.acted_by_nik})`
        : `Approver NIK: ${rec.approver_nik}`;
    page.drawText(sanitizeWinAnsi(nikLine), {
      x: xBase + 8,
      y: yTop - 83,
      size: 7.5,
      font: fontMono,
      color: COLOR_SLATE,
    });
    page.drawText(sanitizeWinAnsi(`UTC: ${rec.approved_at || '-'}`), {
      x: xBase + 8,
      y: yTop - 93,
      size: 7,
      font: fontMono,
      color: COLOR_SLATE,
    });
    page.drawText(sanitizeWinAnsi(`SHA-256: ${(rec.document_hash || '').slice(0, 24)}...`), {
      x: xBase + 8,
      y: yTop - 103,
      size: 7,
      font: fontMono,
      color: COLOR_SLATE,
    });
  }
}

async function drawFormHeader(
  pdfDoc: PDFDocument,
  page: PDFPage,
  formCode: string,
  formTitle: string
): Promise<number> {
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawRectangle({
    x: 40,
    y: 750,
    width: 515,
    height: 52,
    color: COLOR_SLATE,
  });
  page.drawText(sanitizeWinAnsi('PT. INDAH KIAT PULP & PAPER Tbk.'), {
    x: 52,
    y: 782,
    size: 11,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizeWinAnsi(formTitle), {
    x: 52,
    y: 764,
    size: 9.5,
    font,
    color: COLOR_SURFACE,
  });
  page.drawText(sanitizeWinAnsi(formCode), {
    x: 470,
    y: 774,
    size: 12,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  return 734;
}

export async function generateDRFM05(
  data: Drfm05Data,
  approvals: VerifiedApprovalRecord[],
  options: PdfGenerateOptions = {}
): Promise<Uint8Array> {
  const verified = options.requireApproval
    ? assertApprovedForStamping(approvals, 'DR/FM/05')
    : filterVerifiedApprovals(approvals, 'DR/FM/05');

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  let page = pdfDoc.addPage([595, 842]);
  let y = await drawFormHeader(pdfDoc, page, 'DR/FM/05', 'DAFTAR HADIR PELATIHAN (SOP DR/OP/02)');

  const titleLines = wrapText(data.training_title, 72);
  page.drawText(sanitizeWinAnsi(`Kode Event: ${data.event_code}  |  Kategori: ${data.category}`), {
    x: 40,
    y,
    size: 9,
    font: fontBold,
    color: COLOR_INK,
  });
  y -= 14;
  for (const line of titleLines) {
    page.drawText(sanitizeWinAnsi(line), { x: 40, y, size: 9.5, font: fontBold, color: COLOR_INK });
    y -= 13;
  }
  page.drawText(
    sanitizeWinAnsi(
      `Seksi: ${data.target_section}  |  Tanggal: ${data.date}  |  Ruang: ${data.room_name || '-'}`
    ),
    { x: 40, y, size: 8.5, font, color: COLOR_SLATE }
  );
  y -= 13;
  const presentCount = data.participants.filter((p) => p.attendance_status === 'PRESENT').length;
  page.drawText(
    sanitizeWinAnsi(
      `Instruktur: ${data.instructor_name || data.instructor_nik || '-'}  |  Hadir: ${presentCount} / ${data.participants.length}`
    ),
    { x: 40, y, size: 8.5, font, color: COLOR_SLATE }
  );
  y -= 20;

  // Table header
  const drawTableHeader = (p: PDFPage, yPos: number) => {
    p.drawRectangle({ x: 40, y: yPos - 4, width: 515, height: 18, color: COLOR_SURFACE });
    p.drawText('No', { x: 44, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('NIK', { x: 68, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Nama Lengkap', { x: 136, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Shift', { x: 295, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Peran', { x: 342, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Status', { x: 396, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Metode', { x: 454, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    p.drawText('Waktu', { x: 506, y: yPos, size: 8, font: fontBold, color: COLOR_INK });
    return yPos - 18;
  };

  y = drawTableHeader(page, y);

  for (let i = 0; i < data.participants.length; i++) {
    if (y < 160) {
      page = pdfDoc.addPage([595, 842]);
      y = await drawFormHeader(pdfDoc, page, 'DR/FM/05', 'DAFTAR HADIR PELATIHAN (LANJUTAN)');
      y = drawTableHeader(page, y);
    }
    const row = data.participants[i];
    page.drawText(String(i + 1), { x: 44, y, size: 8, font: fontMono, color: COLOR_INK });
    page.drawText(sanitizeWinAnsi(row.nik), { x: 68, y, size: 8, font: fontMono, color: COLOR_INK });
    page.drawText(sanitizeWinAnsi(row.full_name).slice(0, 28), {
      x: 136,
      y,
      size: 8,
      font,
      color: COLOR_INK,
    });
    page.drawText(sanitizeWinAnsi(row.shift_group), {
      x: 295,
      y,
      size: 8,
      font,
      color: COLOR_SLATE,
    });
    page.drawText(sanitizeWinAnsi(row.role_type), {
      x: 342,
      y,
      size: 8,
      font,
      color: COLOR_SLATE,
    });
    page.drawText(sanitizeWinAnsi(row.attendance_status), {
      x: 396,
      y,
      size: 8,
      font: fontBold,
      color: row.attendance_status === 'PRESENT' ? COLOR_GREEN : COLOR_MAROON,
    });
    page.drawText(sanitizeWinAnsi(row.checkin_method || '-'), {
      x: 454,
      y,
      size: 7.5,
      font: fontMono,
      color: COLOR_SLATE,
    });
    const timeShort = row.checkin_at ? row.checkin_at.slice(11, 16) : '-';
    page.drawText(sanitizeWinAnsi(timeShort), {
      x: 506,
      y,
      size: 7.5,
      font: fontMono,
      color: COLOR_SLATE,
    });
    page.drawLine({
      start: { x: 40, y: y - 4 },
      end: { x: 555, y: y - 4 },
      thickness: 0.4,
      color: COLOR_BORDER,
    });
    y -= 16;
  }

  await drawSignatureBlock(pdfDoc, page, verified, 145);
  return pdfDoc.save();
}

export async function generateDRFM07(
  data: Drfm07Data,
  approvals: VerifiedApprovalRecord[],
  options: PdfGenerateOptions = {}
): Promise<Uint8Array> {
  const verified = options.requireApproval
    ? assertApprovedForStamping(approvals, 'DR/FM/07')
    : filterVerifiedApprovals(approvals, 'DR/FM/07');

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const page = pdfDoc.addPage([595, 842]);
  let y = await drawFormHeader(
    pdfDoc,
    page,
    'DR/FM/07',
    'LAPORAN KETIDAKHADIRAN PESERTA PELATIHAN'
  );

  page.drawText(sanitizeWinAnsi(`Kode Event: ${data.event_code}  |  Seksi: ${data.target_section}  |  Tanggal: ${data.date}`), {
    x: 40,
    y,
    size: 9,
    font: fontBold,
    color: COLOR_INK,
  });
  y -= 14;
  for (const line of wrapText(data.training_title, 72)) {
    page.drawText(sanitizeWinAnsi(line), { x: 40, y, size: 9.5, font: fontBold, color: COLOR_INK });
    y -= 13;
  }
  y -= 14;

  if (data.absences.length === 0) {
    page.drawText(sanitizeWinAnsi('Nihil -- Seluruh peserta hadir sesuai daftar rencana.'), {
      x: 40,
      y,
      size: 10,
      font: fontBold,
      color: COLOR_GREEN,
    });
  } else {
    const drawTableHeader = (targetPage: typeof page, startY: number): number => {
      targetPage.drawRectangle({ x: 40, y: startY - 4, width: 515, height: 18, color: COLOR_SURFACE });
      targetPage.drawText('No', { x: 44, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      targetPage.drawText('NIK', { x: 68, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      targetPage.drawText('Nama Lengkap', { x: 138, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      targetPage.drawText('Shift', { x: 290, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      targetPage.drawText('Status', { x: 345, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      targetPage.drawText('Keterangan', { x: 420, y: startY, size: 8, font: fontBold, color: COLOR_INK });
      return startY - 18;
    };

    let currentPage = page;
    y = drawTableHeader(currentPage, y);

    for (let i = 0; i < data.absences.length; i++) {
      if (y < 170) {
        currentPage = pdfDoc.addPage([595, 842]);
        y = await drawFormHeader(
          pdfDoc,
          currentPage,
          'DR/FM/07',
          'LAPORAN KETIDAKHADIRAN PESERTA TRAINING (LANJUTAN)'
        );
        y = drawTableHeader(currentPage, y);
      }
      const a = data.absences[i];
      currentPage.drawText(String(i + 1), { x: 44, y, size: 8, font: fontMono, color: COLOR_INK });
      currentPage.drawText(sanitizeWinAnsi(a.nik), { x: 68, y, size: 8, font: fontMono, color: COLOR_INK });
      currentPage.drawText(sanitizeWinAnsi(a.full_name).slice(0, 26), { x: 138, y, size: 8, font, color: COLOR_INK });
      currentPage.drawText(sanitizeWinAnsi(a.shift_group), { x: 290, y, size: 8, font, color: COLOR_SLATE });
      currentPage.drawText(sanitizeWinAnsi(a.attendance_status), { x: 345, y, size: 8, font: fontBold, color: COLOR_MAROON });
      currentPage.drawText(sanitizeWinAnsi(a.reason || '-').slice(0, 24), { x: 420, y, size: 8, font, color: COLOR_SLATE });
      y -= 16;
    }

    await drawSignatureBlock(pdfDoc, currentPage, verified, 145);
    return pdfDoc.save();
  }

  await drawSignatureBlock(pdfDoc, page, verified, 145);
  return pdfDoc.save();
}

export async function generateDRFM08(
  data: Drfm08Data,
  approvals: VerifiedApprovalRecord[],
  options: PdfGenerateOptions = {}
): Promise<Uint8Array> {
  const verified = options.requireApproval
    ? assertApprovedForStamping(approvals, 'DR/FM/08')
    : filterVerifiedApprovals(approvals, 'DR/FM/08');

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const page = pdfDoc.addPage([595, 842]);
  let y = await drawFormHeader(
    pdfDoc,
    page,
    'DR/FM/08',
    'MEMO INTERNAL PERUBAHAN / PENUNDAAN JADWAL TRAINING'
  );

  const rows: Array<[string, string]> = [
    ['Kode Event', data.event_code],
    ['Judul Pelatihan', data.training_title],
    ['Seksi Tujuan', data.target_section],
    ['Tanggal Rencana Awal', data.previous_date],
    ['Tanggal Jadwal Baru', data.new_date],
    ['Diajukan Oleh (NIK)', data.requested_by_nik || '-'],
    ['Alasan Perubahan', data.reason],
  ];

  for (const [label, value] of rows) {
    page.drawText(sanitizeWinAnsi(label), { x: 40, y, size: 9, font: fontBold, color: COLOR_SLATE });
    const wrapped = wrapText(value, 60);
    for (const line of wrapped) {
      page.drawText(sanitizeWinAnsi(line), { x: 185, y, size: 9.5, font, color: COLOR_INK });
      y -= 14;
    }
    page.drawLine({
      start: { x: 40, y: y + 4 },
      end: { x: 555, y: y + 4 },
      thickness: 0.4,
      color: COLOR_BORDER,
    });
    y -= 8;
  }

  await drawSignatureBlock(pdfDoc, page, verified, 145);
  return pdfDoc.save();
}

export async function generateMergedAuditPackage(bundle: AuditPackageBundle): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  const font = await merged.embedFont(StandardFonts.Helvetica);
  const fontBold = await merged.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await merged.embedFont(StandardFonts.Courier);

  // 1. Cover Page
  const cover = merged.addPage([595, 842]);
  cover.drawRectangle({ x: 40, y: 690, width: 515, height: 100, color: COLOR_SLATE });
  cover.drawText(sanitizeWinAnsi('PT. INDAH KIAT PULP & PAPER Tbk.'), {
    x: 56,
    y: 756,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  cover.drawText(sanitizeWinAnsi('PAKET AUDIT PELATIHAN TERPADU (SOP DR/OP/02)'), {
    x: 56,
    y: 730,
    size: 11,
    font,
    color: COLOR_SURFACE,
  });
  cover.drawText(sanitizeWinAnsi('ISO 9001 / 14001 / 45001 / 50001 & HAS 23000'), {
    x: 56,
    y: 710,
    size: 9,
    font: fontMono,
    color: COLOR_SURFACE,
  });

  let y = 650;
  cover.drawText(sanitizeWinAnsi(`Kode Event: ${bundle.drfm05.event_code}`), {
    x: 40,
    y,
    size: 12,
    font: fontBold,
    color: COLOR_INK,
  });
  y -= 20;
  for (const line of wrapText(bundle.drfm05.training_title, 62)) {
    cover.drawText(sanitizeWinAnsi(line), { x: 40, y, size: 12, font: fontBold, color: COLOR_GREEN });
    y -= 16;
  }
  y -= 12;
  cover.drawText(sanitizeWinAnsi(`Seksi: ${bundle.drfm05.target_section}`), {
    x: 40,
    y,
    size: 10,
    font,
    color: COLOR_SLATE,
  });
  y -= 16;
  cover.drawText(
    sanitizeWinAnsi(`Dibuat (UTC): ${bundle.generated_at || new Date().toISOString()}`),
    { x: 40, y, size: 9, font: fontMono, color: COLOR_SLATE }
  );

  y -= 36;
  cover.drawText(sanitizeWinAnsi('Daftar Isi Dokumen:'), {
    x: 40,
    y,
    size: 10.5,
    font: fontBold,
    color: COLOR_INK,
  });
  y -= 18;
  const tocItems = [
    '1. Ringkasan Evaluasi & TEI (Kirkpatrick L1-L3)',
    '2. DR/FM/05 -- Daftar Hadir Pelatihan',
    ...(bundle.drfm07 ? ['3. DR/FM/07 -- Laporan Ketidakhadiran'] : []),
    ...(bundle.drfm08 ? ['4. DR/FM/08 -- Memo Perubahan Jadwal'] : []),
  ];
  for (const item of tocItems) {
    cover.drawText(sanitizeWinAnsi(item), { x: 52, y, size: 9.5, font, color: COLOR_INK });
    y -= 16;
  }

  // 2. Evaluation Summary Page
  const summaryPage = merged.addPage([595, 842]);
  let sy = await drawFormHeader(
    merged,
    summaryPage,
    'SUMMARY',
    'RINGKASAN RATT, KEHADIRAN & EVALUASI TEI'
  );
  const s = bundle.summary;
  const metrics: Array<[string, string]> = [
    ['Total Terdaftar', String(s?.total_enrolled ?? bundle.drfm05.participants.length)],
    [
      'Total Hadir',
      String(
        s?.total_present ??
          bundle.drfm05.participants.filter((p) => p.attendance_status === 'PRESENT').length
      ),
    ],
    ['Jumlah Remedial (L2 < 70)', String(s?.remedial_count ?? 0)],
    ['Rata-rata L1 (Reaksi)', s?.avg_l1 != null ? s.avg_l1.toFixed(1) : '-'],
    ['Rata-rata L2 (Post-Test)', s?.avg_l2 != null ? s.avg_l2.toFixed(1) : '-'],
    ['Rata-rata L3 (Perilaku 60-Hari)', s?.avg_l3 != null ? s.avg_l3.toFixed(1) : '-'],
    ['TEI Provisional', s?.avg_tei_provisional != null ? s.avg_tei_provisional.toFixed(1) : '-'],
    ['TEI Final', s?.avg_tei_final != null ? s.avg_tei_final.toFixed(1) : '-'],
  ];

  for (const [label, val] of metrics) {
    summaryPage.drawText(sanitizeWinAnsi(label), {
      x: 40,
      y: sy,
      size: 9.5,
      font: fontBold,
      color: COLOR_SLATE,
    });
    summaryPage.drawText(sanitizeWinAnsi(val), {
      x: 260,
      y: sy,
      size: 10,
      font: fontMono,
      color: COLOR_INK,
    });
    summaryPage.drawLine({
      start: { x: 40, y: sy - 5 },
      end: { x: 555, y: sy - 5 },
      thickness: 0.4,
      color: COLOR_BORDER,
    });
    sy -= 22;
  }

  // 3. Append DR/FM/05
  const dr05Bytes = await generateDRFM05(bundle.drfm05, bundle.drfm05Approvals);
  const dr05Doc = await PDFDocument.load(dr05Bytes);
  const dr05Pages = await merged.copyPages(dr05Doc, dr05Doc.getPageIndices());
  for (const p of dr05Pages) merged.addPage(p);

  // 4. Optional DR/FM/07
  if (bundle.drfm07) {
    const dr07Bytes = await generateDRFM07(bundle.drfm07, bundle.drfm07Approvals || []);
    const dr07Doc = await PDFDocument.load(dr07Bytes);
    const dr07Pages = await merged.copyPages(dr07Doc, dr07Doc.getPageIndices());
    for (const p of dr07Pages) merged.addPage(p);
  }

  // 5. Optional DR/FM/08
  if (bundle.drfm08) {
    const dr08Bytes = await generateDRFM08(bundle.drfm08, bundle.drfm08Approvals || []);
    const dr08Doc = await PDFDocument.load(dr08Bytes);
    const dr08Pages = await merged.copyPages(dr08Doc, dr08Doc.getPageIndices());
    for (const p of dr08Pages) merged.addPage(p);
  }

  // Stamp footer page numbers
  const allPages = merged.getPages();
  const total = allPages.length;
  for (let i = 0; i < total; i++) {
    allPages[i].drawText(
      sanitizeWinAnsi(`Halaman ${i + 1} dari ${total} | PT. IKPP T&D Audit Package (SOP DR/OP/02)`),
      {
        x: 40,
        y: 20,
        size: 7.5,
        font: fontMono,
        color: COLOR_SLATE,
      }
    );
  }

  return merged.save();
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
