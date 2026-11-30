import { Router } from 'express';
import multer from 'multer';
import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
});

interface RawEmployeeRecord {
  nik: string;
  full_name: string;
  department: string;
  section: string;
  position: string;
  shift_group: string;
  superior_nik?: string | null;
  email?: string | null;
  rfid_uid?: string | null;
  employment_status?: string;
}

function normalizeKey(key: string): string {
  return key.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function normalizeRecord(raw: Record<string, unknown>): RawEmployeeRecord | null {
  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v !== undefined && v !== null) {
      norm[normalizeKey(k)] = String(v).trim();
    }
  }

  const nik = norm.nik || norm.pernr;
  const full_name = norm.full_name || norm.name || norm.nama;
  if (!nik || !full_name) return null;

  const statusRaw = (norm.employment_status || norm.status || 'ACTIVE').toUpperCase();
  const employment_status = ['ACTIVE', 'RESIGNED', 'TRANSFERRED'].includes(statusRaw)
    ? statusRaw
    : 'ACTIVE';

  return {
    nik,
    full_name,
    department: norm.department || 'Operations',
    section: norm.section || 'General',
    position: norm.position || 'Operator',
    shift_group: norm.shift_group || norm.shift || 'Non-Shift',
    superior_nik: norm.superior_nik || null,
    email: norm.email || null,
    rfid_uid: norm.rfid_uid || null,
    employment_status,
  };
}

async function parseXlsxEmployees(buffer: Buffer): Promise<RawEmployeeRecord[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  const headerRow = sheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    headers[colNumber] = String(cell.value ?? '').trim();
  });

  const records: RawEmployeeRecord[] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, unknown> = {};
    row.eachCell((cell, colNumber) => {
      const header = headers[colNumber];
      if (header) {
        const val = cell.value;
        obj[header] =
          val && typeof val === 'object' && 'text' in val
            ? (val as { text: string }).text
            : val;
      }
    });
    const rec = normalizeRecord(obj);
    if (rec) records.push(rec);
  });
  return records;
}

export function createEmployeesRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // GET /api/employees?section=&shift=&status=&search=
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const { section, shift, status, search } = req.query as Record<string, string | undefined>;
      const user = req.user!;

      if (section && !enforceSectionAccess(req, res, section)) {
        return;
      }

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (section) {
        params.push(section);
        conditions.push(`section = $${params.length}`);
      } else if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((s) => {
          params.push(s);
          return `$${params.length}`;
        });
        conditions.push(`section IN (${placeholders.join(', ')})`);
      }

      if (shift) {
        params.push(shift);
        conditions.push(`shift_group = $${params.length}`);
      }

      if (status) {
        params.push(status.toUpperCase());
        conditions.push(`employment_status = $${params.length}`);
      }

      if (search && search.trim()) {
        const pattern = `%${search.trim().toLowerCase()}%`;
        params.push(pattern);
        const idx = params.length;
        conditions.push(
          `(LOWER(nik) LIKE $${idx} OR LOWER(full_name) LIKE $${idx} OR LOWER(position) LIKE $${idx} OR LOWER(COALESCE(rfid_uid, '')) LIKE $${idx})`
        );
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query(
        `SELECT * FROM master_employees ${whereClause} ORDER BY nik ASC`,
        params
      );

      res.status(200).json({
        employees: result.rows,
        total: result.rows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/employees/import (Superadmin only; CSV, XLSX, or JSON array)
  router.post(
    '/import',
    requireAuth,
    requireRoles('superadmin'),
    upload.single('file'),
    async (req, res, next) => {
      try {
        let records: RawEmployeeRecord[] = [];

        if (req.file) {
          const filename = (req.file.originalname || '').toLowerCase();
          const mime = (req.file.mimetype || '').toLowerCase();

          try {
            if (
              filename.endsWith('.xlsx') ||
              mime.includes('spreadsheetml') ||
              mime.includes('excel')
            ) {
              records = await parseXlsxEmployees(req.file.buffer);
            } else {
              const csvText = req.file.buffer.toString('utf8');
              const rows = parseCsv(csvText, {
                columns: true,
                skip_empty_lines: true,
                trim: true,
                bom: true,
              }) as Record<string, unknown>[];
              records = rows
                .map(normalizeRecord)
                .filter((r): r is RawEmployeeRecord => r !== null);
            }
          } catch (parseErr) {
            res.status(400).json({
              error: 'INVALID_IMPORT_FILE',
              message:
                parseErr instanceof Error
                  ? `Failed to parse import file: ${parseErr.message}`
                  : 'Failed to parse import file.',
            });
            return;
          }
        } else {
          const rawList = Array.isArray(req.body)
            ? req.body
            : Array.isArray(req.body?.employees)
              ? req.body.employees
              : null;

          if (!rawList) {
            res.status(400).json({
              error: 'INVALID_IMPORT_PAYLOAD',
              message: 'Provide a multipart CSV/XLSX file or JSON array of employees.',
            });
            return;
          }

          records = (rawList as Record<string, unknown>[])
            .map(normalizeRecord)
            .filter((r): r is RawEmployeeRecord => r !== null);
        }

        if (records.length === 0) {
          res.status(400).json({ error: 'EMPTY_IMPORT', message: 'No valid employee rows found.' });
          return;
        }

        let imported = 0;
        let updated = 0;
        let deactivated = 0;
        const nowIso = new Date().toISOString();

        try {
          await db.transaction(async (tx) => {
            for (const rec of records) {
              const existing = await tx.get<{ nik: string; employment_status: string }>(
                'SELECT nik, employment_status FROM master_employees WHERE nik = $1',
                [rec.nik]
              );

            const isInactive = rec.employment_status !== 'ACTIVE';

            if (!existing) {
              await tx.query(
                `INSERT INTO master_employees
                  (nik, full_name, department, section, position, shift_group, superior_nik, email, rfid_uid, employment_status, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
                [
                  rec.nik,
                  rec.full_name,
                  rec.department,
                  rec.section,
                  rec.position,
                  rec.shift_group,
                  rec.superior_nik ?? null,
                  rec.email ?? null,
                  rec.rfid_uid ?? null,
                  rec.employment_status ?? 'ACTIVE',
                  nowIso,
                  nowIso,
                ]
              );
              imported += 1;
              if (isInactive) deactivated += 1;
            } else {
              await tx.query(
                `UPDATE master_employees
                 SET full_name = $1, department = $2, section = $3, position = $4,
                     shift_group = $5, superior_nik = $6, email = $7, rfid_uid = $8,
                     employment_status = $9, updated_at = $10
                 WHERE nik = $11`,
                [
                  rec.full_name,
                  rec.department,
                  rec.section,
                  rec.position,
                  rec.shift_group,
                  rec.superior_nik ?? null,
                  rec.email ?? null,
                  rec.rfid_uid ?? null,
                  rec.employment_status ?? 'ACTIVE',
                  nowIso,
                  rec.nik,
                ]
              );
              updated += 1;
              if (existing.employment_status === 'ACTIVE' && isInactive) {
                deactivated += 1;
              }
            }
          }
        });
        } catch (txErr) {
          const msg = txErr instanceof Error ? txErr.message : String(txErr);
          if (/unique|duplicate key/i.test(msg)) {
            res.status(409).json({
              error: 'DUPLICATE_RFID_UID',
              message: 'Duplicate RFID UID or unique constraint violation detected during import.',
            });
            return;
          }
          throw txErr;
        }

        res.status(200).json({ imported, updated, deactivated });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
