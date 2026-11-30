import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

export const SAP_HR_COLUMNS = [
  'Pernr',
  'Subty',
  'Begda',
  'Endda',
  'Module_ID',
  'Score',
  'Result_Flag',
];

export const EMPLOYEE_CSV_COLUMNS = [
  'nik',
  'full_name',
  'department',
  'section',
  'position',
  'shift_group',
  'superior_nik',
  'email',
  'rfid_uid',
  'employment_status',
];

/**
 * Parses a binary .xlsx workbook and returns sheets, header row, raw rows, and keyed objects.
 */
export function parseSapWorkbook(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  assert.ok(buf.length > 0, 'SAP .xlsx buffer must not be empty');

  const workbook = XLSX.read(buf, { type: 'buffer' });
  assert.ok(
    Array.isArray(workbook.SheetNames) && workbook.SheetNames.length >= 1,
    'SAP .xlsx workbook must contain at least one worksheet'
  );

  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const headerRow = (matrix[0] || []).map((cell) => String(cell).trim());
  const dataRows = matrix.slice(1).filter((row) => row.some((c) => String(c).trim() !== ''));
  const objects = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  return {
    sheetNames: workbook.SheetNames,
    firstSheetName,
    headerRow,
    dataRows,
    objects,
  };
}

/**
 * Strictly validates that the .xlsx workbook matches the exact 7 SAP HR columns.
 */
export function assertValidSapWorkbook(input) {
  const parsed = parseSapWorkbook(input);
  assert.deepEqual(
    parsed.headerRow,
    SAP_HR_COLUMNS,
    `SAP HR .xlsx header mismatch: got ${JSON.stringify(parsed.headerRow)}, expected ${JSON.stringify(SAP_HR_COLUMNS)}`
  );
  return parsed;
}

function escapeCsvCell(val) {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Builds a valid CSV string for POST /api/employees/import.
 */
export function buildEmployeesCsv(employees) {
  const lines = [EMPLOYEE_CSV_COLUMNS.join(',')];
  for (const emp of employees) {
    const row = EMPLOYEE_CSV_COLUMNS.map((col) => escapeCsvCell(emp[col] ?? ''));
    lines.push(row.join(','));
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Builds a valid .xlsx Buffer for POST /api/employees/import or SAP test fixtures.
 */
export function buildEmployeesXlsxBuffer(employees) {
  const normalized = employees.map((emp) => {
    const row = {};
    for (const col of EMPLOYEE_CSV_COLUMNS) {
      row[col] = emp[col] ?? '';
    }
    return row;
  });
  const ws = XLSX.utils.json_to_sheet(normalized, { header: EMPLOYEE_CSV_COLUMNS });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

/**
 * Builds a valid SAP HR .xlsx Buffer (useful for smoke/helper self-verification).
 */
export function buildSapWorkbookBuffer(records) {
  const normalized = records.map((rec) => {
    const row = {};
    for (const col of SAP_HR_COLUMNS) {
      row[col] = rec[col] ?? '';
    }
    return row;
  });
  const ws = XLSX.utils.json_to_sheet(normalized, { header: SAP_HR_COLUMNS });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SAP_HR_ATC');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
