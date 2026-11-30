import { Router } from 'express';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';
import { evaluateCheckinQrGate, getNow, verifyQrToken } from '../services/qrToken';
import { computeExitEvaluation } from '../services/tei';

const rfidCheckinSchema = z.object({
  rfid_uid: z.string().min(1),
});

const publicCheckinSchema = z.object({
  event_id: z.coerce.number().int().positive(),
  token: z.string().min(1),
  nik: z.string().min(1),
});

const publicExitEvalSchema = z.object({
  event_id: z.coerce.number().int().positive(),
  token: z.string().min(1),
  nik: z.string().min(1),
  l1_scores: z.array(z.number().min(1).max(5)).length(5),
  l2_post_score: z.number().min(0).max(100),
  l2_pre_score: z.number().min(0).max(100).optional(),
});

export function createAttendanceRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // POST /api/events/:id/checkin/rfid (Coordinator auth, section-scoped)
  router.post(
    '/events/:id/checkin/rfid',
    requireAuth,
    requireRoles('superadmin', 'seksi_admin', 'instructor'),
    async (req, res, next) => {
      try {
        const eventId = Number(req.params.id);
        const event = await db.get<Record<string, unknown>>('SELECT * FROM ratt_events WHERE id = $1', [eventId]);
        if (!event) {
          res.status(404).json({ error: 'EVENT_NOT_FOUND' });
          return;
        }
        if (!enforceSectionAccess(req, res, String(event.target_section))) {
          return;
        }

        const parsed = rfidCheckinSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const employee = await db.get<{
          nik: string;
          full_name: string;
          section: string;
          shift_group: string;
          rfid_uid: string;
        }>(
          'SELECT nik, full_name, section, shift_group, rfid_uid FROM master_employees WHERE rfid_uid = $1',
          [parsed.data.rfid_uid]
        );

        if (!employee) {
          res.status(404).json({ error: 'UNKNOWN_RFID_CARD', message: 'RFID UID not registered in Master Employee' });
          return;
        }

        const existing = await db.get<{ id: number; attendance_status: string }>(
          'SELECT id, attendance_status FROM event_enrollments WHERE event_id = $1 AND nik = $2',
          [eventId, employee.nik]
        );

        if (existing && existing.attendance_status === 'PRESENT') {
          res.status(409).json({ error: 'ALREADY_CHECKED_IN', message: 'Employee already checked in for this event' });
          return;
        }

        const nowIso = getNow(req).toISOString();
        let enrollment: Record<string, unknown> | null;

        if (existing) {
          enrollment = await db.get(
            `UPDATE event_enrollments
             SET attendance_status = 'PRESENT', checkin_method = 'RFID_TAP', checkin_at = $1, updated_at = $2
             WHERE id = $3
             RETURNING *`,
            [nowIso, nowIso, existing.id]
          );
        } else {
          enrollment = await db.get(
            `INSERT INTO event_enrollments
              (event_id, nik, role_type, attendance_status, checkin_method, checkin_at, remedial_status, created_at, updated_at)
             VALUES ($1, $2, 'PRIMARY', 'PRESENT', 'RFID_TAP', $3, 'NONE', $4, $5)
             RETURNING *`,
            [eventId, employee.nik, nowIso, nowIso, nowIso]
          );
        }

        res.status(200).json({
          ok: true,
          enrollment,
          employee: {
            nik: employee.nik,
            full_name: employee.full_name,
            section: employee.section,
            shift_group: employee.shift_group,
          },
        });
      } catch (err) {
        next(err);
      }
    }
  );

  // GET /api/public/event-info/:id (NO LOGIN — read-only metadata for mobile QR check-in/exit pages)
  router.get('/public/event-info/:id', async (req, res, next) => {
    try {
      const eventId = Number(req.params.id);
      if (Number.isNaN(eventId)) {
        res.status(400).json({ error: 'INVALID_EVENT_ID' });
        return;
      }
      const event = await db.get<{
        id: number;
        event_code: string;
        training_title: string;
        target_section: string;
        room_name: string | null;
        status: string;
        started_at: string | null;
      }>(
        'SELECT id, event_code, training_title, target_section, room_name, status, started_at FROM ratt_events WHERE id = $1',
        [eventId]
      );
      if (!event) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        return;
      }
      const now = getNow(req);
      const gate = event.started_at ? evaluateCheckinQrGate(event.started_at, now) : null;
      res.status(200).json({
        ...event,
        checkin_qr_active: gate?.allowed ?? false,
        checkin_qr_unlock_at: gate?.unlocksAt ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/public/checkin (NO LOGIN — Min-10 Attendance-Only QR)
  router.post('/public/checkin', async (req, res, next) => {
    try {
      const parsed = publicCheckinSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { event_id, token, nik } = parsed.data;
      if (!verifyQrToken(token, event_id, 'CHECKIN')) {
        res.status(401).json({ error: 'INVALID_QR_TOKEN' });
        return;
      }

      const event = await db.get<{ id: number; status: string; started_at: string | null }>(
        'SELECT id, status, started_at FROM ratt_events WHERE id = $1',
        [event_id]
      );
      if (!event) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        return;
      }
      if (!event.started_at) {
        res.status(400).json({ error: 'EVENT_NOT_STARTED' });
        return;
      }
      if (event.status !== 'IN_PROGRESS') {
        res.status(409).json({
          error: 'EVENT_NOT_IN_PROGRESS',
          message: `Check-in is only allowed while event is IN_PROGRESS (current status: ${event.status}).`,
        });
        return;
      }

      const now = getNow(req);
      const gate = evaluateCheckinQrGate(event.started_at, now);
      if (!gate.allowed) {
        res.status(403).json({
          error: 'QR_NOT_YET_ACTIVE',
          unlocks_at: gate.unlocksAt,
        });
        return;
      }

      const employee = await db.get<{ nik: string; full_name: string; employment_status: string }>(
        'SELECT nik, full_name, employment_status FROM master_employees WHERE nik = $1',
        [nik]
      );
      if (!employee) {
        res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND' });
        return;
      }
      if (employee.employment_status !== 'ACTIVE') {
        res.status(403).json({
          error: 'EMPLOYEE_NOT_ACTIVE',
          message: `Check-in denied for non-active employee (status: ${employee.employment_status}).`,
        });
        return;
      }

      const existing = await db.get<{ id: number; attendance_status: string }>(
        'SELECT id, attendance_status FROM event_enrollments WHERE event_id = $1 AND nik = $2',
        [event_id, nik]
      );
      if (existing && existing.attendance_status === 'PRESENT') {
        res.status(409).json({ error: 'ALREADY_CHECKED_IN' });
        return;
      }

      const nowIso = now.toISOString();
      if (existing) {
        await db.query(
          `UPDATE event_enrollments
           SET attendance_status = 'PRESENT', checkin_method = 'QR_SCAN', checkin_at = $1, updated_at = $2
           WHERE id = $3`,
          [nowIso, nowIso, existing.id]
        );
      } else {
        await db.query(
          `INSERT INTO event_enrollments
            (event_id, nik, role_type, attendance_status, checkin_method, checkin_at, remedial_status, created_at, updated_at)
           VALUES ($1, $2, 'PRIMARY', 'PRESENT', 'QR_SCAN', $3, 'NONE', $4, $5)`,
          [event_id, nik, nowIso, nowIso, nowIso]
        );
      }

      // Attendance-only: does NOT collect or store L1/L2
      res.status(200).json({
        ok: true,
        nik: employee.nik,
        full_name: employee.full_name,
        attendance_status: 'PRESENT',
        checkin_method: 'QR_SCAN',
        checkin_at: nowIso,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/public/exit-eval (NO LOGIN — Split Exit QR for L1 Reaction + L2 Post-Test)
  router.post('/public/exit-eval', async (req, res, next) => {
    try {
      const parsed = publicExitEvalSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { event_id, token, nik, l1_scores, l2_post_score, l2_pre_score } = parsed.data;
      if (!verifyQrToken(token, event_id, 'EXIT')) {
        res.status(401).json({ error: 'INVALID_QR_TOKEN' });
        return;
      }

      const enrollment = await db.get<{
        id: number;
        attendance_status: string;
        exit_eval_at: string | null;
      }>(
        'SELECT id, attendance_status, exit_eval_at FROM event_enrollments WHERE event_id = $1 AND nik = $2',
        [event_id, nik]
      );

      if (!enrollment || enrollment.attendance_status !== 'PRESENT') {
        res.status(403).json({
          error: 'ATTENDANCE_REQUIRED',
          message: 'Learner must be checked in as PRESENT (via RFID or Start QR) before submitting Exit Evaluation.',
        });
        return;
      }

      if (enrollment.exit_eval_at) {
        res.status(409).json({
          error: 'EXIT_EVAL_ALREADY_SUBMITTED',
          message: 'Exit evaluation has already been submitted for this learner.',
        });
        return;
      }

      const evalResult = computeExitEvaluation(l1_scores, l2_post_score);
      const nowIso = getNow(req).toISOString();

      await db.query(
        `UPDATE event_enrollments
         SET l1_scores_json = $1,
             score_l1_reaction = $2,
             l2_pre_score = $3,
             l2_post_score = $4,
             l2_result = $5,
             remedial_status = $6,
             tei_provisional = $7,
             exit_eval_at = $8,
             updated_at = $9
         WHERE id = $10`,
        [
          JSON.stringify(l1_scores),
          evalResult.score_l1_reaction,
          l2_pre_score ?? null,
          evalResult.l2_post_score,
          evalResult.l2_result,
          evalResult.remedial_status,
          evalResult.tei_provisional,
          nowIso,
          nowIso,
          enrollment.id,
        ]
      );

      res.status(200).json({
        ok: true,
        score_l1_reaction: evalResult.score_l1_reaction,
        l2_post_score: evalResult.l2_post_score,
        l2_result: evalResult.l2_result,
        remedial_status: evalResult.remedial_status,
        tei_provisional: evalResult.tei_provisional,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
