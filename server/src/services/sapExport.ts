import ExcelJS from 'exceljs';

export interface SapAtcRow {
  nik: string;
  subty: string;
  assessment_date: string;
  module_code: string;
  final_score: number;
  result_flag: string;
}

export const SAP_EXPORT_COLUMNS = [
  'Pernr',
  'Subty',
  'Begda',
  'Endda',
  'Module_ID',
  'Score',
  'Result_Flag',
] as const;

/**
 * Format YYYY-MM-DD (or ISO string) into SAP YYYYMMDD date string.
 */
export function formatSapDate(dateStr: string): string {
  const cleaned = dateStr.slice(0, 10).replace(/-/g, '');
  if (/^\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    return dateStr;
  }
  const yyyy = d.getUTCFullYear().toString().padStart(4, '0');
  const mm = (d.getUTCMonth() + 1).toString().padStart(2, '0');
  const dd = d.getUTCDate().toString().padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

/**
 * Neutralize Excel formula injection (CSV/XLSX DDE/formula payloads) by prefixing
 * leading '=', '+', '-', '@', '\t', or '\r' with a single apostrophe.
 */
export function sanitizeExcelCell(val: string): string {
  if (typeof val !== 'string') return '';
  return /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
}

/**
 * Build a validated SAP HR `.xlsx` batch upload workbook using exceljs.
 * Exact columns: Pernr | Subty | Begda | Endda | Module_ID | Score | Result_Flag
 */
export async function buildSapAtcWorkbookBuffer(records: SapAtcRow[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PT. IKPP T&D Digital Automation Platform';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('SAP_HR_ATC');
  sheet.columns = [
    { header: 'Pernr', key: 'Pernr', width: 16 },
    { header: 'Subty', key: 'Subty', width: 10 },
    { header: 'Begda', key: 'Begda', width: 12 },
    { header: 'Endda', key: 'Endda', width: 12 },
    { header: 'Module_ID', key: 'Module_ID', width: 18 },
    { header: 'Score', key: 'Score', width: 10 },
    { header: 'Result_Flag', key: 'Result_Flag', width: 16 },
  ];

  // Style header row cleanly
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };

  for (const rec of records) {
    const sapDate = formatSapDate(rec.assessment_date);
    sheet.addRow({
      Pernr: sanitizeExcelCell(String(rec.nik ?? '')),
      Subty: sanitizeExcelCell(String(rec.subty || '9001')),
      Begda: sanitizeExcelCell(sapDate),
      Endda: sanitizeExcelCell(sapDate),
      Module_ID: sanitizeExcelCell(String(rec.module_code ?? '')),
      Score: Number(rec.final_score),
      Result_Flag: sanitizeExcelCell(String(rec.result_flag ?? '')),
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
