import { Router } from 'express';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';
import { getNow } from '../services/qrToken';

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const vendorQuoteSchema = z
  .object({
    vendor: z.string().min(1).optional(),
    vendor_name: z.string().min(1).optional(),
    price_idr: z.number().min(0).optional(),
    quote_idr: z.number().min(0).optional(),
  })
  .refine((v) => Boolean(v.vendor || v.vendor_name), { message: 'vendor or vendor_name is required' })
  .refine((v) => v.price_idr !== undefined || v.quote_idr !== undefined, { message: 'price_idr or quote_idr is required' })
  .transform((v) => ({
    vendor: (v.vendor ?? v.vendor_name)!,
    price_idr: (v.price_idr ?? v.quote_idr)!,
  }));

const VALID_AUTHORITIES = ['KEMNAKER', 'ESDM', 'KLHK', 'BPJPH_HAS23000', 'OTHER'] as const;

const createCertSchema = z
  .object({
    cert_code: z.string().min(1).optional(),
    cert_name: z.string().min(1),
    authority: z.string().min(1).optional(),
    regulator: z.string().min(1).optional(),
    section: z.string().min(1),
    required_qty: z.number().int().min(1),
    holder_nik: z.string().min(1).optional().nullable(),
    nik: z.string().min(1).optional().nullable(),
    license_number: z.string().optional().nullable(),
    issue_date: z.string().optional().nullable(),
    expiry_date: z.string().optional().nullable(),
    vendor_quotes: z.array(vendorQuoteSchema).optional(),
  })
  .transform((v) => {
    const rawAuth = (v.authority ?? v.regulator ?? 'OTHER').toUpperCase();
    const authority = (VALID_AUTHORITIES as readonly string[]).includes(rawAuth)
      ? (rawAuth as (typeof VALID_AUTHORITIES)[number])
      : 'OTHER';
    const cert_code =
      v.cert_code ??
      `CERT-${v.cert_name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32)}`;
    return {
      cert_code,
      cert_name: v.cert_name,
      authority,
      section: v.section,
      required_qty: v.required_qty,
      holder_nik: v.holder_nik ?? v.nik ?? null,
      license_number: v.license_number ?? null,
      issue_date: v.issue_date ?? null,
      expiry_date: v.expiry_date ?? null,
      vendor_quotes: v.vendor_quotes,
    };
  });

const createRetrainingSchema = z
  .object({
    nik: z.string().min(1),
    external_training_title: z.string().min(1).optional(),
    training_title: z.string().min(1).optional(),
    provider: z.string().optional().nullable(),
    completion_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .refine(isValidCalendarDate, 'Invalid calendar date'),
    sharing_date: z.string().optional().nullable(),
    slide_url: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  })
  .refine((v) => Boolean(v.external_training_title || v.training_title), {
    message: 'external_training_title or training_title is required',
  })
  .transform((v) => ({
    nik: v.nik,
    external_training_title: (v.external_training_title ?? v.training_title)!,
    provider: v.provider ?? null,
    completion_date: v.completion_date,
    sharing_date: v.sharing_date ?? null,
    slide_url: v.slide_url ?? null,
    notes: v.notes ?? null,
  }));

const verifyRetrainingSchema = z.object({
  sharing_date: z.string().optional().nullable(),
  slide_url: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const createBondSchema = z
  .object({
    nik: z.string().min(1),
    training_title: z.string().min(1),
    bond_start: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .refine(isValidCalendarDate, 'Invalid bond_start calendar date'),
    bond_end: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .refine(isValidCalendarDate, 'Invalid bond_end calendar date'),
    bond_amount_idr: z.number().int().min(0),
    status: z.enum(['ACTIVE', 'COMPLETED', 'BREACHED', 'WAIVED']).optional(),
    notes: z.string().optional().nullable(),
  })
  .refine((v) => v.bond_end >= v.bond_start, {
    message: 'bond_end must be on or after bond_start',
    path: ['bond_end'],
  });

export type CertAlertTier = 'EXPIRED' | 'H-30' | 'H-60' | 'H-90' | 'OK';

export function computeDaysUntil(dateStr: string | null | undefined, now: Date): number | null {
  if (!dateStr) return null;
  const targetMs = Date.parse(`${dateStr.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(targetMs)) return null;
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.floor((targetMs - todayUtcMs) / (24 * 60 * 60 * 1000));
}

export function classifyCertAlertTier(daysUntilExpiry: number | null): CertAlertTier {
  if (daysUntilExpiry === null) return 'OK';
  if (daysUntilExpiry < 0) return 'EXPIRED';
  if (daysUntilExpiry <= 30) return 'H-30';
  if (daysUntilExpiry <= 60) return 'H-60';
  if (daysUntilExpiry <= 90) return 'H-90';
  return 'OK';
}

export function calculateRetrainingDeadline(completionDate: string): {
  deadline_date: string;
  is_q4_rollover: boolean;
} {
  const [yearStr, monthStr] = completionDate.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  if (month >= 10) {
    return { deadline_date: `${year + 1}-03-31`, is_q4_rollover: true };
  }
  return { deadline_date: `${year}-12-31`, is_q4_rollover: false };
}

export function createComplianceRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // GET /api/compliance/certifications (JML-aware matrix)
  router.get('/certifications', requireAuth, async (req, res, next) => {
    try {
      const now = getNow(req);
      const user = req.user!;
      let result: { rows: Record<string, unknown>[] };
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((_, idx) => `$${idx + 1}`).join(', ');
        result = await db.query<Record<string, unknown>>(
          `SELECT c.*,
                  e.full_name as holder_name,
                  e.employment_status as holder_employment_status,
                  e.shift_group as holder_shift_group
           FROM cert_compliance c
           LEFT JOIN master_employees e ON e.nik = c.holder_nik
           WHERE c.section IN (${placeholders})
           ORDER BY c.cert_code ASC, c.section ASC, c.id ASC`,
          user.allowedSections
        );
      } else {
        result = await db.query<Record<string, unknown>>(
          `SELECT c.*,
                  e.full_name as holder_name,
                  e.employment_status as holder_employment_status,
                  e.shift_group as holder_shift_group
           FROM cert_compliance c
           LEFT JOIN master_employees e ON e.nik = c.holder_nik
           ORDER BY c.cert_code ASC, c.section ASC, c.id ASC`
        );
      }

      const matrixMap = new Map<
        string,
        {
          cert_code: string;
          cert_name: string;
          authority: string;
          section: string;
          required_qty: number;
          active_employed_holders: number;
          resigned_or_transferred_holders: number;
          expired_holders: number;
          gap: number;
          lowest_vendor_quote: { vendor: string; price_idr: number } | null;
        }
      >();

      const certifications = result.rows.map((r) => {
        const isActiveEmployee = r.holder_employment_status === 'ACTIVE';
        const daysUntilExpiry = computeDaysUntil(r.expiry_date as string | null, now);
        const alertTier = classifyCertAlertTier(daysUntilExpiry);

        let vendorQuotes: Array<{ vendor: string; price_idr: number }> = [];
        if (typeof r.vendor_quotes_json === 'string' && r.vendor_quotes_json) {
          try {
            vendorQuotes = JSON.parse(r.vendor_quotes_json);
          } catch {
            vendorQuotes = [];
          }
        }

        let lowestVendorQuote: { vendor: string; price_idr: number } | null = null;
        if (vendorQuotes.length > 0) {
          lowestVendorQuote = vendorQuotes.reduce((min, cur) =>
            cur.price_idr < min.price_idr ? cur : min
          );
        } else if (r.lowest_vendor_name && r.lowest_vendor_price_idr != null) {
          lowestVendorQuote = {
            vendor: String(r.lowest_vendor_name),
            price_idr: Number(r.lowest_vendor_price_idr),
          };
        }

        const key = `${r.cert_code}::${r.section}`;
        if (!matrixMap.has(key)) {
          matrixMap.set(key, {
            cert_code: String(r.cert_code),
            cert_name: String(r.cert_name),
            authority: String(r.authority),
            section: String(r.section),
            required_qty: Number(r.required_qty),
            active_employed_holders: 0,
            resigned_or_transferred_holders: 0,
            expired_holders: 0,
            gap: 0,
            lowest_vendor_quote: lowestVendorQuote,
          });
        }

        const bucket = matrixMap.get(key)!;
        bucket.required_qty = Math.max(bucket.required_qty, Number(r.required_qty));
        if (!bucket.lowest_vendor_quote && lowestVendorQuote) {
          bucket.lowest_vendor_quote = lowestVendorQuote;
        }

        if (r.holder_nik) {
          if (!isActiveEmployee) {
            bucket.resigned_or_transferred_holders += 1;
          } else if (daysUntilExpiry !== null && daysUntilExpiry < 0) {
            bucket.expired_holders += 1;
          } else {
            bucket.active_employed_holders += 1;
          }
        }

        return {
          ...r,
          is_active_employee: isActiveEmployee,
          days_until_expiry: daysUntilExpiry,
          alert_tier: alertTier,
          vendor_quotes: vendorQuotes,
          lowest_vendor_quote: lowestVendorQuote,
        };
      });

      const matrix = Array.from(matrixMap.values()).map((m) => ({
        ...m,
        gap: Math.max(0, m.required_qty - m.active_employed_holders),
      }));

      const matrixByKey = new Map(matrix.map((m) => [`${m.cert_code}::${m.section}`, m]));
      const enrichedCertifications = certifications.map((c) => {
        const key = `${String((c as Record<string, unknown>).cert_code)}::${String((c as Record<string, unknown>).section)}`;
        const m = matrixByKey.get(key);
        return {
          ...c,
          active_employed_holders: m ? m.active_employed_holders : 0,
          gap: m ? m.gap : 0,
        };
      });

      res.status(200).json({ certifications: enrichedCertifications, matrix });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/compliance/certifications
  router.post(
    '/certifications',
    requireAuth,
    requireRoles('superadmin', 'seksi_admin'),
    async (req, res, next) => {
      try {
        const parsed = createCertSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const data = parsed.data;
        if (!enforceSectionAccess(req, res, data.section)) {
          return;
        }
        if (data.holder_nik) {
          const emp = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [data.holder_nik]);
          if (!emp) {
            res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
            return;
          }
        }

        const quotes = data.vendor_quotes ?? [];
        const lowest =
          quotes.length > 0
            ? quotes.reduce((min, cur) => (cur.price_idr < min.price_idr ? cur : min))
            : null;
        const nowIso = getNow(req).toISOString();

        const created = await db.get(
          `INSERT INTO cert_compliance
            (cert_code, cert_name, authority, section, required_qty, holder_nik, license_number,
             issue_date, expiry_date, vendor_quotes_json, lowest_vendor_name, lowest_vendor_price_idr,
             created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           RETURNING *`,
          [
            data.cert_code,
            data.cert_name,
            data.authority,
            data.section,
            data.required_qty,
            data.holder_nik ?? null,
            data.license_number ?? null,
            data.issue_date ?? null,
            data.expiry_date ?? null,
            quotes.length > 0 ? JSON.stringify(quotes) : null,
            lowest?.vendor ?? null,
            lowest?.price_idr ?? null,
            nowIso,
            nowIso,
          ]
        );

        res.status(201).json({
          ...created,
          vendor_quotes: quotes,
          lowest_vendor_quote: lowest,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/compliance/retraining
  router.get('/retraining', requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      let result: { rows: Record<string, unknown>[] };
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((_, idx) => `$${idx + 1}`).join(', ');
        result = await db.query<Record<string, unknown>>(
          `SELECT r.*, e.full_name, e.section, e.department,
                  v.full_name as verified_by_name
           FROM retraining_records r
           JOIN master_employees e ON e.nik = r.nik
           LEFT JOIN master_employees v ON v.nik = r.verified_by_nik
           WHERE e.section IN (${placeholders})
           ORDER BY r.deadline_date ASC, r.id DESC`,
          user.allowedSections
        );
      } else {
        result = await db.query<Record<string, unknown>>(
          `SELECT r.*, e.full_name, e.section, e.department,
                  v.full_name as verified_by_name
           FROM retraining_records r
           JOIN master_employees e ON e.nik = r.nik
           LEFT JOIN master_employees v ON v.nik = r.verified_by_nik
           ORDER BY r.deadline_date ASC, r.id DESC`
        );
      }

      res.status(200).json({
        retraining_records: result.rows.map((r) => ({
          ...r,
          is_q4_rollover: Boolean(r.is_q4_rollover),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/compliance/retraining
  router.post(
    '/retraining',
    requireAuth,
    requireRoles('superadmin', 'seksi_admin'),
    async (req, res, next) => {
      try {
        const parsed = createRetrainingSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const data = parsed.data;
        const emp = await db.get<{ nik: string; section: string }>(
          'SELECT nik, section FROM master_employees WHERE nik = $1',
          [data.nik]
        );
        if (!emp) {
          res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
          return;
        }
        if (!enforceSectionAccess(req, res, emp.section)) {
          return;
        }

        const { deadline_date, is_q4_rollover } = calculateRetrainingDeadline(data.completion_date);
        const nowIso = getNow(req).toISOString();

        const created = await db.get<Record<string, unknown>>(
          `INSERT INTO retraining_records
            (nik, external_training_title, provider, completion_date, deadline_date, is_q4_rollover,
             sharing_date, slide_url, status, notes, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'PENDING',$9,$10,$11)
           RETURNING *`,
          [
            data.nik,
            data.external_training_title,
            data.provider ?? null,
            data.completion_date,
            deadline_date,
            is_q4_rollover,
            data.sharing_date ?? null,
            data.slide_url ?? null,
            data.notes ?? null,
            nowIso,
            nowIso,
          ]
        );

        res.status(201).json({
          ...created,
          is_q4_rollover: Boolean(created?.is_q4_rollover),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // PATCH /api/compliance/retraining/:id/verify
  router.patch(
    '/retraining/:id/verify',
    requireAuth,
    requireRoles('superadmin', 'ka_seksi', 'seksi_admin'),
    async (req, res, next) => {
      try {
        const id = Number(req.params.id);
        const existing = await db.get<Record<string, unknown>>(
          `SELECT r.*, e.section as employee_section
           FROM retraining_records r
           JOIN master_employees e ON e.nik = r.nik
           WHERE r.id = $1`,
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'RETRAINING_RECORD_NOT_FOUND' });
          return;
        }
        if (!enforceSectionAccess(req, res, String(existing.employee_section))) {
          return;
        }

        const parsed = verifyRetrainingSchema.safeParse(req.body ?? {});
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const nowIso = getNow(req).toISOString();
        const updated = await db.get<Record<string, unknown>>(
          `UPDATE retraining_records
           SET status = 'VERIFIED',
               sharing_date = COALESCE($1, sharing_date, $2),
               slide_url = COALESCE($3, slide_url),
               notes = COALESCE($4, notes),
               verified_by_nik = $5,
               verified_at = $6,
               updated_at = $7
           WHERE id = $8
           RETURNING *`,
          [
            parsed.data.sharing_date ?? null,
            nowIso.slice(0, 10),
            parsed.data.slide_url ?? null,
            parsed.data.notes ?? null,
            req.user!.nik,
            nowIso,
            nowIso,
            id,
          ]
        );

        res.status(200).json({
          ...updated,
          is_q4_rollover: Boolean(updated?.is_q4_rollover),
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/compliance/service-bonds
  router.get('/service-bonds', requireAuth, async (req, res, next) => {
    try {
      const todayStr = getNow(req).toISOString().slice(0, 10);
      const user = req.user!;
      let result: { rows: Record<string, unknown>[] };
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((_, idx) => `$${idx + 1}`).join(', ');
        result = await db.query<Record<string, unknown>>(
          `SELECT b.*, e.full_name, e.section, e.department, e.employment_status
           FROM service_bonds b
           JOIN master_employees e ON e.nik = b.nik
           WHERE e.section IN (${placeholders})
           ORDER BY b.bond_end ASC, b.id DESC`,
          user.allowedSections
        );
      } else {
        result = await db.query<Record<string, unknown>>(
          `SELECT b.*, e.full_name, e.section, e.department, e.employment_status
           FROM service_bonds b
           JOIN master_employees e ON e.nik = b.nik
           ORDER BY b.bond_end ASC, b.id DESC`
        );
      }

      const serviceBonds = result.rows.map((r) => {
        const isOffboardingAlert =
          r.employment_status !== 'ACTIVE' &&
          r.status === 'ACTIVE' &&
          todayStr <= String(r.bond_end);

        return {
          ...r,
          status: isOffboardingAlert ? 'OFFBOARDING_ALERT' : r.status,
          alert_flag: isOffboardingAlert ? 'OFFBOARDING_ALERT' : null,
        };
      });

      res.status(200).json({ service_bonds: serviceBonds });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/compliance/service-bonds
  router.post(
    '/service-bonds',
    requireAuth,
    requireRoles('superadmin', 'seksi_admin'),
    async (req, res, next) => {
      try {
        const parsed = createBondSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const data = parsed.data;
        const emp = await db.get<{ nik: string; section: string; employment_status: string }>(
          'SELECT nik, section, employment_status FROM master_employees WHERE nik = $1',
          [data.nik]
        );
        if (!emp) {
          res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
          return;
        }
        if (!enforceSectionAccess(req, res, emp.section)) {
          return;
        }

        const nowIso = getNow(req).toISOString();
        const todayStr = nowIso.slice(0, 10);
        const status = data.status ?? 'ACTIVE';

        const created = await db.get<Record<string, unknown>>(
          `INSERT INTO service_bonds
            (nik, training_title, bond_start, bond_end, bond_amount_idr, status, notes, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           RETURNING *`,
          [
            data.nik,
            data.training_title,
            data.bond_start,
            data.bond_end,
            data.bond_amount_idr,
            status,
            data.notes ?? null,
            nowIso,
            nowIso,
          ]
        );

        const alertFlag =
          emp.employment_status !== 'ACTIVE' && status === 'ACTIVE' && todayStr <= data.bond_end
            ? 'OFFBOARDING_ALERT'
            : null;

        res.status(201).json({
          ...created,
          employment_status: emp.employment_status,
          alert_flag: alertFlag,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
