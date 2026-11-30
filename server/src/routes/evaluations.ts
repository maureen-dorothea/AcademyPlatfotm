import { Router } from 'express';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';
import { getNow } from '../services/qrToken';
import { computeL3Evaluation, round2 } from '../services/tei';

const l3EvalSchema = z.object({
  enrollment_id: z.coerce.number().int().positive(),
  scores: z.array(z.number().min(1).max(5)).length(4),
  notes: z.string().optional().nullable(),
});

export function createEvaluationsRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // GET /api/evaluations (list all enrollments with evaluation metrics, section-scoped for seksi_admin)
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      const params: unknown[] = [];
      let where = '';
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((s) => {
          params.push(s);
          return `$${params.length}`;
        });
        where = `WHERE ev.target_section IN (${placeholders.join(', ')})`;
      }

      const result = await db.query(
        `SELECT en.*, emp.full_name, emp.section, emp.shift_group, emp.superior_nik,
                ev.event_code, ev.training_title, ev.target_section, ev.is_l3_required, ev.completed_at, ev.status as event_status
         FROM event_enrollments en
         JOIN master_employees emp ON emp.nik = en.nik
         JOIN ratt_events ev ON ev.id = en.event_id
         ${where}
         ORDER BY en.updated_at DESC, en.id DESC`,
        params
      );

      res.status(200).json({
        evaluations: result.rows.map((r) => ({
          ...r,
          is_l3_required: Boolean(r.is_l3_required),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/evaluations/remedial
  router.get('/remedial', requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      const params: unknown[] = [];
      let extraWhere = '';
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((s) => {
          params.push(s);
          return `$${params.length}`;
        });
        extraWhere = `AND ev.target_section IN (${placeholders.join(', ')})`;
      }

      const result = await db.query(
        `SELECT en.*, emp.full_name, emp.section, emp.shift_group,
                ev.event_code, ev.training_title, ev.target_section
         FROM event_enrollments en
         JOIN master_employees emp ON emp.nik = en.nik
         JOIN ratt_events ev ON ev.id = en.event_id
         WHERE en.l2_result = 'REMEDIAL' ${extraWhere}
         ORDER BY en.exit_eval_at DESC, en.id DESC`,
        params
      );

      res.status(200).json({ remedial_queue: result.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/evaluations/event/:eventId
  router.get('/event/:eventId', requireAuth, async (req, res, next) => {
    try {
      const eventId = Number(req.params.eventId);
      const event = await db.get<Record<string, unknown>>('SELECT * FROM ratt_events WHERE id = $1', [eventId]);
      if (!event) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        return;
      }
      if (!enforceSectionAccess(req, res, String(event.target_section))) {
        return;
      }

      const rowsRes = await db.query<Record<string, unknown>>(
        `SELECT en.*, emp.full_name, emp.section, emp.shift_group, emp.superior_nik
         FROM event_enrollments en
         JOIN master_employees emp ON emp.nik = en.nik
         WHERE en.event_id = $1
         ORDER BY en.id ASC`,
        [eventId]
      );

      const rows = rowsRes.rows;
      const withL1 = rows.filter((r) => r.score_l1_reaction != null);
      const withL2 = rows.filter((r) => r.l2_post_score != null);
      const withL3 = rows.filter((r) => r.score_l3_behavior != null);
      const withProv = rows.filter((r) => r.tei_provisional != null);
      const withFinal = rows.filter((r) => r.tei_final != null);

      const avg = (list: Record<string, unknown>[], key: string) =>
        list.length > 0
          ? round2(list.reduce((acc, r) => acc + Number(r[key]), 0) / list.length)
          : null;

      res.status(200).json({
        event: {
          ...event,
          is_l3_required: Boolean(event.is_l3_required),
        },
        summary: {
          total_enrolled: rows.length,
          total_present: rows.filter((r) => r.attendance_status === 'PRESENT').length,
          remedial_count: rows.filter((r) => r.l2_result === 'REMEDIAL').length,
          avg_l1: avg(withL1, 'score_l1_reaction'),
          avg_l2: avg(withL2, 'l2_post_score'),
          avg_l3: avg(withL3, 'score_l3_behavior'),
          avg_tei_provisional: avg(withProv, 'tei_provisional'),
          avg_tei_final: avg(withFinal, 'tei_final'),
        },
        participants: rows,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/evaluations/l3 (60-Day Supervisor L3 evaluation for is_l3_required=true events)
  router.post(
    '/l3',
    requireAuth,
    requireRoles('superadmin', 'ka_seksi', 'seksi_admin'),
    async (req, res, next) => {
      try {
        const parsed = l3EvalSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const { enrollment_id, scores, notes } = parsed.data;
        const row = await db.get<{
          id: number;
          event_id: number;
          score_l1_reaction: number | null;
          l2_post_score: number | null;
          is_l3_required: boolean | number;
          target_section: string;
        }>(
          `SELECT en.id, en.event_id, en.score_l1_reaction, en.l2_post_score,
                  ev.is_l3_required, ev.target_section
           FROM event_enrollments en
           JOIN ratt_events ev ON ev.id = en.event_id
           WHERE en.id = $1`,
          [enrollment_id]
        );

        if (!row) {
          res.status(404).json({ error: 'ENROLLMENT_NOT_FOUND' });
          return;
        }

        if (!enforceSectionAccess(req, res, row.target_section)) {
          return;
        }

        if (!Boolean(row.is_l3_required)) {
          res.status(400).json({
            error: 'L3_NOT_REQUIRED_FOR_EVENT',
            message: '60-day L3 evaluation is only enabled for events with is_l3_required=true.',
          });
          return;
        }

        if (row.score_l1_reaction === null || row.l2_post_score === null) {
          res.status(400).json({
            error: 'EXIT_EVAL_REQUIRED',
            message: 'Learner must complete Exit Evaluation (L1 + L2) before L3 can be recorded.',
          });
          return;
        }

        const l3Result = computeL3Evaluation(
          Number(row.score_l1_reaction),
          Number(row.l2_post_score),
          scores
        );
        const nowIso = getNow(req).toISOString();

        await db.query(
          `UPDATE event_enrollments
           SET l3_scores_json = $1,
               score_l3_behavior = $2,
               l3_notes = $3,
               l3_evaluated_by_nik = $4,
               l3_evaluated_at = $5,
               tei_final = $6,
               tei_rating = $7,
               updated_at = $8
           WHERE id = $9`,
          [
            JSON.stringify(scores),
            l3Result.score_l3_behavior,
            notes ?? null,
            req.user!.nik,
            nowIso,
            l3Result.tei_final,
            l3Result.tei_rating,
            nowIso,
            enrollment_id,
          ]
        );

        res.status(200).json({
          ok: true,
          enrollment_id,
          score_l3_behavior: l3Result.score_l3_behavior,
          tei_final: l3Result.tei_final,
          tei_rating: l3Result.tei_rating,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
