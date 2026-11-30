import { Router } from 'express';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';
import { getNow } from '../services/qrToken';
import { round2 } from '../services/tei';
import { buildSapAtcWorkbookBuffer, type SapAtcRow } from '../services/sapExport';

const atcItemSchema = z.object({
  nik: z.string().min(1),
  module_code: z.string().min(1),
  assessment_date: z.string().min(8),
  theory_score: z.number().min(0).max(100),
  practical_score: z.number().min(0).max(100),
  subty: z.string().min(1).optional(),
});

export function createAtcRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // GET /api/atc
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const { module_code, result_flag, nik } = req.query as Record<string, string | undefined>;
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (module_code) {
        params.push(module_code);
        conditions.push(`a.module_code = $${params.length}`);
      }
      if (result_flag) {
        params.push(result_flag.toUpperCase());
        conditions.push(`a.result_flag = $${params.length}`);
      }
      if (nik) {
        params.push(nik);
        conditions.push(`a.nik = $${params.length}`);
      }
      if (req.user!.role === 'seksi_admin') {
        const placeholders = req.user!.allowedSections
          .map((sec) => {
            params.push(sec);
            return `$${params.length}`;
          })
          .join(', ');
        conditions.push(`emp.section IN (${placeholders})`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query(
        `SELECT a.*, emp.full_name, emp.section, emp.department
         FROM atc_assessments a
         JOIN master_employees emp ON emp.nik = a.nik
         ${whereClause}
         ORDER BY a.assessment_date DESC, a.id DESC`,
        params
      );

      res.status(200).json({ records: result.rows, total: result.rows.length });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/atc/bulk
  router.post(
    '/bulk',
    requireAuth,
    requireRoles('superadmin', 'seksi_admin', 'instructor'),
    async (req, res, next) => {
      try {
        const rawList = Array.isArray(req.body)
          ? req.body
          : Array.isArray(req.body?.records)
            ? req.body.records
            : null;

        if (!rawList || rawList.length === 0) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            message: 'Provide a non-empty array of ATC assessment records.',
          });
          return;
        }

        const parsedList = z.array(atcItemSchema).safeParse(rawList);
        if (!parsedList.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsedList.error.flatten() });
          return;
        }

        // Validate every NIK against master_employees and enforce section RBAC before inserting
        const missingNiks: string[] = [];
        for (const item of parsedList.data) {
          const emp = await db.get<{ nik: string; section: string }>(
            'SELECT nik, section FROM master_employees WHERE nik = $1',
            [item.nik]
          );
          if (!emp) {
            missingNiks.push(item.nik);
          } else if (!enforceSectionAccess(req, res, emp.section)) {
            return;
          }
        }
        if (missingNiks.length > 0) {
          res.status(400).json({
            error: 'VALIDATION_ERROR',
            details: { missing_niks: Array.from(new Set(missingNiks)) },
          });
          return;
        }

        const nowIso = getNow(req).toISOString();
        const userNik = req.user!.nik;
        const inserted: Record<string, unknown>[] = [];

        await db.transaction(async (tx) => {
          for (const item of parsedList.data) {
            const finalScore = round2((item.theory_score + item.practical_score) / 2);
            const resultFlag =
              item.theory_score >= 70 && item.practical_score >= 70 ? 'COMPETENT' : 'NOT_COMPETENT';
            const row = await tx.get<Record<string, unknown>>(
              `INSERT INTO atc_assessments
                (nik, subty, module_code, assessment_date, theory_score, practical_score, final_score, result_flag, created_by_nik, acted_by_nik, created_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
               RETURNING *`,
              [
                item.nik,
                item.subty ?? '9001',
                item.module_code,
                item.assessment_date,
                item.theory_score,
                item.practical_score,
                finalScore,
                resultFlag,
                userNik,
                userNik,
                nowIso,
              ]
            );
            if (row) inserted.push(row);
          }
        });

        res.status(201).json({ count: inserted.length, records: inserted });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/atc/export/sap
  router.get('/export/sap', requireAuth, async (req, res, next) => {
    try {
      const { from, to, only_unexported, mark_exported } = req.query as Record<
        string,
        string | undefined
      >;
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (from) {
        params.push(from);
        conditions.push(`a.assessment_date >= $${params.length}`);
      }
      if (to) {
        params.push(to);
        conditions.push(`a.assessment_date <= $${params.length}`);
      }
      if (only_unexported === 'true') {
        conditions.push('a.exported_at IS NULL');
      }
      if (req.user!.role === 'seksi_admin') {
        const placeholders = req.user!.allowedSections
          .map((sec) => {
            params.push(sec);
            return `$${params.length}`;
          })
          .join(', ');
        conditions.push(`emp.section IN (${placeholders})`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query<SapAtcRow & { id: number }>(
        `SELECT a.id, a.nik, a.subty, a.module_code, a.assessment_date, a.final_score, a.result_flag
         FROM atc_assessments a
         JOIN master_employees emp ON emp.nik = a.nik
         ${whereClause}
         ORDER BY a.assessment_date ASC, a.id ASC`,
        params
      );

      const buffer = await buildSapAtcWorkbookBuffer(result.rows);

      if ((only_unexported === 'true' || mark_exported === 'true') && result.rows.length > 0) {
        const nowIso = getNow(req).toISOString();
        const ids = result.rows.map((r) => r.id);
        const idPlaceholders = ids.map((_, idx) => `$${idx + 2}`).join(', ');
        await db.query(
          `UPDATE atc_assessments SET exported_at = $1 WHERE id IN (${idPlaceholders})`,
          [nowIso, ...ids]
        );
      }

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="sap_hr_atc_export.xlsx"');
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
