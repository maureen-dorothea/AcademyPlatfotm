import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, getDelegatorNikForSection, requireRoles } from '../middleware/rbac';
import { getNow, QR_CHECKIN_DELAY_MS, signQrToken } from '../services/qrToken';

const createEventSchema = z.object({
  event_code: z.string().min(1).optional(),
  training_title: z.string().min(1),
  category: z.enum(['INTERNAL', 'ATC', 'LDP', 'EXTERNAL']),
  target_section: z.string().min(1),
  pain_point_tag: z.string().optional().nullable(),
  planned_date: z.string().min(8),
  actual_date: z.string().optional().nullable(),
  instructor_nik: z.string().optional().nullable(),
  room_name: z.string().optional().nullable(),
  catering_pax: z.number().int().min(0).optional(),
  catering_locked: z.boolean().optional(),
  is_l3_required: z.boolean().optional(),
  status: z.enum(['PLANNED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'RESCHEDULED', 'CANCELLED']).optional(),
});

const patchEventSchema = createEventSchema.partial();

const enrollSingleSchema = z.object({
  nik: z.string().min(1),
  role_type: z
    .preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(['PRIMARY', 'BUFFER']))
    .optional(),
});

const enrollBatchSchema = z.object({
  participants: z.array(enrollSingleSchema).min(1),
});

const quickSwapSchema = z.object({
  primary_enrollment_id: z.coerce.number().int().positive(),
  buffer_enrollment_id: z.coerce.number().int().positive(),
  reason: z.string().min(1),
});

const switchInstructorSchema = z.object({
  new_instructor_nik: z.string().min(1),
  reason: z.string().min(1),
});

const rescheduleSchema = z.object({
  new_date: z.string().min(8),
  reason: z.string().min(1),
});

function formatEventRow(row: Record<string, unknown>) {
  return {
    ...row,
    catering_locked: Boolean(row.catering_locked),
    is_l3_required: Boolean(row.is_l3_required),
  };
}

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(val as Record<string, unknown>).sort();
  return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((val as Record<string, unknown>)[k])}`).join(',') + '}';
}

export function createEventsRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // GET /api/events
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const { section, category, status, from, to } = req.query as Record<string, string | undefined>;
      const user = req.user!;

      if (section && !enforceSectionAccess(req, res, section)) {
        return;
      }

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (section) {
        params.push(section);
        conditions.push(`e.target_section = $${params.length}`);
      } else if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((s) => {
          params.push(s);
          return `$${params.length}`;
        });
        conditions.push(`e.target_section IN (${placeholders.join(', ')})`);
      }

      if (category) {
        params.push(category.toUpperCase());
        conditions.push(`e.category = $${params.length}`);
      }
      if (status) {
        params.push(status.toUpperCase());
        conditions.push(`e.status = $${params.length}`);
      }
      if (from) {
        params.push(from);
        conditions.push(`e.planned_date >= $${params.length}`);
      }
      if (to) {
        params.push(to);
        conditions.push(`e.planned_date <= $${params.length}`);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query(
        `SELECT e.*,
                inst.full_name as instructor_name,
                (SELECT COUNT(*) FROM event_enrollments en WHERE en.event_id = e.id AND en.role_type = 'PRIMARY') as primary_count,
                (SELECT COUNT(*) FROM event_enrollments en WHERE en.event_id = e.id AND en.role_type = 'BUFFER') as buffer_count,
                (SELECT COUNT(*) FROM event_enrollments en WHERE en.event_id = e.id AND en.attendance_status = 'PRESENT') as present_count
         FROM ratt_events e
         LEFT JOIN master_employees inst ON inst.nik = e.instructor_nik
         ${whereClause}
         ORDER BY e.planned_date DESC, e.id DESC`,
        params
      );

      res.status(200).json({
        events: result.rows.map(formatEventRow),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events
  router.post('/', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
    try {
      const parsed = createEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const data = parsed.data;
      if (!enforceSectionAccess(req, res, data.target_section)) {
        return;
      }

      if (data.instructor_nik) {
        const inst = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [data.instructor_nik]);
        if (!inst) {
          res.status(404).json({ error: 'INSTRUCTOR_NOT_FOUND' });
          return;
        }
      }

      const year = data.planned_date.slice(0, 4) || new Date().getUTCFullYear().toString();
      const rand = Math.floor(100 + Math.random() * 900);
      const eventCode = data.event_code || `RATT-${year}-${Date.now().toString().slice(-4)}${rand}`;
      const nowIso = getNow(req).toISOString();
      const user = req.user!;
      const delegatorNik = getDelegatorNikForSection(req, data.target_section);

      const created = await db.get(
        `INSERT INTO ratt_events
          (event_code, training_title, category, target_section, pain_point_tag, planned_date, actual_date,
           instructor_nik, room_name, catering_pax, catering_locked, is_l3_required, status,
           created_by_nik, acted_by_nik, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        [
          eventCode,
          data.training_title,
          data.category,
          data.target_section,
          data.pain_point_tag ?? null,
          data.planned_date,
          data.actual_date ?? null,
          data.instructor_nik ?? null,
          data.room_name ?? null,
          data.catering_pax ?? 0,
          data.catering_locked ?? false,
          data.is_l3_required ?? false,
          data.status ?? 'PLANNED',
          delegatorNik ?? user.nik,
          user.nik,
          nowIso,
          nowIso,
        ]
      );

      res.status(201).json(formatEventRow(created!));
    } catch (err) {
      next(err);
    }
  });

  // GET /api/events/:id
  router.get('/:id', requireAuth, async (req, res, next) => {
    try {
      const eventId = Number(req.params.id);
      if (Number.isNaN(eventId)) {
        res.status(400).json({ error: 'INVALID_EVENT_ID' });
        return;
      }

      const event = await db.get<Record<string, unknown>>(
        `SELECT e.*, inst.full_name as instructor_name
         FROM ratt_events e
         LEFT JOIN master_employees inst ON inst.nik = e.instructor_nik
         WHERE e.id = $1`,
        [eventId]
      );

      if (!event) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        return;
      }

      if (!enforceSectionAccess(req, res, String(event.target_section))) {
        return;
      }

      const [enrollments, auditLogs, approvals] = await Promise.all([
        db.query(
          `SELECT en.*, emp.full_name, emp.section, emp.department, emp.position, emp.shift_group, emp.rfid_uid, emp.superior_nik, emp.employment_status
           FROM event_enrollments en
           JOIN master_employees emp ON emp.nik = en.nik
           WHERE en.event_id = $1
           ORDER BY en.role_type ASC, en.id ASC`,
          [eventId]
        ),
        db.query(
          `SELECT * FROM event_audit_logs WHERE event_id = $1 ORDER BY created_at DESC, id DESC`,
          [eventId]
        ),
        db.query(
          `SELECT a.id, a.document_type, a.document_ref_id, a.status, a.approver_nik, a.acted_by_nik, a.approved_at, a.document_hash, a.notes, a.created_at,
                  emp.full_name as approver_name
           FROM approval_logs a
           LEFT JOIN master_employees emp ON emp.nik = a.approver_nik
           WHERE a.document_ref_id = $1
           ORDER BY a.created_at DESC`,
          [String(eventId)]
        ),
      ]);

      const formatted = formatEventRow(event);
      let checkin_token: string | null = null;
      let exit_token: string | null = null;
      let checkin_qr_unlock_at: string | null = null;
      if (event.started_at) {
        checkin_token = signQrToken(eventId, 'CHECKIN');
        exit_token = signQrToken(eventId, 'EXIT');
        checkin_qr_unlock_at = new Date(Date.parse(String(event.started_at)) + QR_CHECKIN_DELAY_MS).toISOString();
      }

      res.status(200).json({
        ...formatted,
        checkin_token,
        exit_token,
        checkin_qr_unlock_at,
        enrollments: enrollments.rows,
        audit_logs: auditLogs.rows,
        approvals: approvals.rows,
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/events/:id
  router.patch('/:id', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
    try {
      const eventId = Number(req.params.id);
      const existing = await db.get<Record<string, unknown>>('SELECT * FROM ratt_events WHERE id = $1', [eventId]);
      if (!existing) {
        res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        return;
      }

      if (!enforceSectionAccess(req, res, String(existing.target_section))) {
        return;
      }

      const parsed = patchEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const data = parsed.data;
      if (data.target_section && !enforceSectionAccess(req, res, data.target_section)) {
        return;
      }

      const allowedFields = [
        'training_title',
        'category',
        'target_section',
        'pain_point_tag',
        'planned_date',
        'actual_date',
        'instructor_nik',
        'room_name',
        'catering_pax',
        'catering_locked',
        'is_l3_required',
        'status',
      ] as const;

      const sets: string[] = [];
      const params: unknown[] = [];

      for (const field of allowedFields) {
        if (data[field] !== undefined) {
          params.push(data[field]);
          sets.push(`${field} = $${params.length}`);
        }
      }

      if (sets.length === 0) {
        res.status(200).json(formatEventRow(existing));
        return;
      }

      params.push(req.user!.nik);
      sets.push(`acted_by_nik = $${params.length}`);
      params.push(getNow(req).toISOString());
      sets.push(`updated_at = $${params.length}`);
      params.push(eventId);

      const updated = await db.get<Record<string, unknown>>(
        `UPDATE ratt_events SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
        params
      );

      res.status(200).json(formatEventRow(updated!));
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/enrollments
  router.post('/:id/enrollments', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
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

      let participants: Array<{ nik: string; role_type?: 'PRIMARY' | 'BUFFER' }> = [];
      if (Array.isArray(req.body?.participants)) {
        const parsed = enrollBatchSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }
        participants = parsed.data.participants;
      } else {
        const parsed = enrollSingleSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }
        participants = [parsed.data];
      }

      const nowIso = getNow(req).toISOString();
      const createdRows: Record<string, unknown>[] = [];

      for (const p of participants) {
        const emp = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [p.nik]);
        if (!emp) {
          res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND', message: `NIK ${p.nik} not found` });
          return;
        }
        const dup = await db.get(
          'SELECT id FROM event_enrollments WHERE event_id = $1 AND nik = $2',
          [eventId, p.nik]
        );
        if (dup) {
          res.status(409).json({ error: 'ALREADY_ENROLLED', message: `NIK ${p.nik} is already enrolled` });
          return;
        }
      }

      await db.transaction(async (tx) => {
        for (const p of participants) {
          const row = await tx.get<Record<string, unknown>>(
            `INSERT INTO event_enrollments (event_id, nik, role_type, attendance_status, remedial_status, created_at, updated_at)
             VALUES ($1, $2, $3, 'REGISTERED', 'NONE', $4, $5)
             RETURNING *`,
            [eventId, p.nik, p.role_type ?? 'PRIMARY', nowIso, nowIso]
          );
          if (row) createdRows.push(row);
        }
      });

      res.status(201).json(
        createdRows.length === 1 && !Array.isArray(req.body?.participants)
          ? createdRows[0]
          : { enrollments: createdRows, count: createdRows.length }
      );
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/quick-swap
  router.post('/:id/quick-swap', requireAuth, requireRoles('superadmin', 'seksi_admin', 'instructor'), async (req, res, next) => {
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
      if (
        req.user!.role === 'instructor' &&
        req.user!.section !== 'T&D Corporate' &&
        event.instructor_nik !== req.user!.nik &&
        event.created_by_nik !== req.user!.nik &&
        !req.user!.allowedSections.includes(String(event.target_section))
      ) {
        res.status(403).json({
          error: 'FORBIDDEN_CROSS_SECTION',
          message: 'Instructors can only mutate events in their allowed section or assigned to them.',
        });
        return;
      }

      const parsed = quickSwapSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { primary_enrollment_id, buffer_enrollment_id, reason } = parsed.data;
      const primary = await db.get<{ id: number; nik: string; role_type: string }>(
        'SELECT id, nik, role_type FROM event_enrollments WHERE id = $1 AND event_id = $2',
        [primary_enrollment_id, eventId]
      );
      const buffer = await db.get<{ id: number; nik: string; role_type: string }>(
        'SELECT id, nik, role_type FROM event_enrollments WHERE id = $1 AND event_id = $2',
        [buffer_enrollment_id, eventId]
      );

      if (!primary || !buffer) {
        res.status(404).json({ error: 'ENROLLMENT_NOT_FOUND' });
        return;
      }

      const nowIso = getNow(req).toISOString();
      const delegatorNik = getDelegatorNikForSection(req, String(event.target_section));

      await db.transaction(async (tx) => {
        await tx.query(
          `UPDATE event_enrollments
           SET role_type = 'BUFFER', attendance_status = 'SWAPPED_OUT', updated_at = $1
           WHERE id = $2`,
          [nowIso, primary_enrollment_id]
        );
        await tx.query(
          `UPDATE event_enrollments
           SET role_type = 'PRIMARY', attendance_status = 'REGISTERED', updated_at = $1
           WHERE id = $2`,
          [nowIso, buffer_enrollment_id]
        );
        await tx.query(
          `INSERT INTO event_audit_logs (event_id, action_type, actor_nik, acted_by_nik, reason, details_json, created_at)
           VALUES ($1, 'QUICK_SWAP', $2, $3, $4, $5, $6)`,
          [
            eventId,
            delegatorNik ?? req.user!.nik,
            req.user!.nik,
            reason,
            JSON.stringify({
              swapped_out_enrollment_id: primary_enrollment_id,
              swapped_out_nik: primary.nik,
              promoted_enrollment_id: buffer_enrollment_id,
              promoted_nik: buffer.nik,
              delegator_nik: delegatorNik,
            }),
            nowIso,
          ]
        );
      });

      res.status(200).json({
        ok: true,
        swapped: { primary_enrollment_id, buffer_enrollment_id },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/start
  router.post('/:id/start', requireAuth, requireRoles('superadmin', 'seksi_admin', 'instructor'), async (req, res, next) => {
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
      if (
        req.user!.role === 'instructor' &&
        req.user!.section !== 'T&D Corporate' &&
        event.instructor_nik !== req.user!.nik &&
        event.created_by_nik !== req.user!.nik &&
        !req.user!.allowedSections.includes(String(event.target_section))
      ) {
        res.status(403).json({
          error: 'FORBIDDEN_CROSS_SECTION',
          message: 'Instructors can only start events in their allowed section or assigned to them.',
        });
        return;
      }
      if (event.status === 'COMPLETED' || event.status === 'CANCELLED') {
        res.status(409).json({
          error: 'INVALID_EVENT_STATE',
          message: `Cannot start an event that is already ${String(event.status)}.`,
        });
        return;
      }

      const now = getNow(req);
      const nowIso = now.toISOString();
      const actualDate = event.actual_date ? String(event.actual_date) : nowIso.slice(0, 10);
      const checkinQrUnlockAt = new Date(now.getTime() + QR_CHECKIN_DELAY_MS).toISOString();

      const updated = await db.get<Record<string, unknown>>(
        `UPDATE ratt_events
         SET status = 'IN_PROGRESS', started_at = $1, actual_date = $2, acted_by_nik = $3, updated_at = $4
         WHERE id = $5
         RETURNING *`,
        [nowIso, actualDate, req.user!.nik, nowIso, eventId]
      );

      await db.query(
        `INSERT INTO event_audit_logs (event_id, action_type, actor_nik, acted_by_nik, reason, details_json, created_at)
         VALUES ($1, 'STATUS_CHANGE', $2, $3, 'Mulai Training', $4, $5)`,
        [
          eventId,
          getDelegatorNikForSection(req, String(event.target_section)) ?? req.user!.nik,
          req.user!.nik,
          JSON.stringify({ status: 'IN_PROGRESS', started_at: nowIso, checkin_qr_unlock_at: checkinQrUnlockAt }),
          nowIso,
        ]
      );

      const checkin_token = signQrToken(eventId, 'CHECKIN');
      const exit_token = signQrToken(eventId, 'EXIT');

      res.status(200).json({
        event: {
          ...formatEventRow(updated!),
          checkin_qr_unlock_at: checkinQrUnlockAt,
          checkin_token,
          exit_token,
        },
        started_at: nowIso,
        checkin_qr_unlock_at: checkinQrUnlockAt,
        checkin_token,
        exit_token,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/switch-instructor
  router.post('/:id/switch-instructor', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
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

      const parsed = switchInstructorSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { new_instructor_nik, reason } = parsed.data;
      const newInst = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [new_instructor_nik]);
      if (!newInst) {
        res.status(404).json({ error: 'INSTRUCTOR_NOT_FOUND' });
        return;
      }

      const nowIso = getNow(req).toISOString();
      const delegatorNik = getDelegatorNikForSection(req, String(event.target_section));

      const updated = await db.transaction(async (tx) => {
        const ev = await tx.get<Record<string, unknown>>(
          `UPDATE ratt_events SET instructor_nik = $1, acted_by_nik = $2, updated_at = $3 WHERE id = $4 RETURNING *`,
          [new_instructor_nik, req.user!.nik, nowIso, eventId]
        );
        await tx.query(
          `INSERT INTO event_audit_logs (event_id, action_type, actor_nik, acted_by_nik, reason, details_json, created_at)
           VALUES ($1, 'INSTRUCTOR_SWITCH', $2, $3, $4, $5, $6)`,
          [
            eventId,
            delegatorNik ?? req.user!.nik,
            req.user!.nik,
            reason,
            JSON.stringify({
              previous_instructor_nik: event.instructor_nik ?? null,
              new_instructor_nik,
              delegator_nik: delegatorNik,
            }),
            nowIso,
          ]
        );
        return ev;
      });

      res.status(200).json({ ok: true, event: formatEventRow(updated!) });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/reschedule
  router.post('/:id/reschedule', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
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

      const parsed = rescheduleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { new_date, reason } = parsed.data;
      const nowIso = getNow(req).toISOString();
      const delegatorNik = getDelegatorNikForSection(req, String(event.target_section));

      const payloadObj = {
        document_type: 'DR/FM/08',
        event_id: eventId,
        event_code: event.event_code,
        training_title: event.training_title,
        previous_date: event.actual_date || event.planned_date,
        new_date,
        reason,
      };
      const payloadCanonical = canonicalJson(payloadObj);
      const docHash = crypto.createHash('sha256').update(payloadCanonical).digest('hex');

      const result = await db.transaction(async (tx) => {
        const updatedEvent = await tx.get<Record<string, unknown>>(
          `UPDATE ratt_events
           SET actual_date = $1, status = 'RESCHEDULED', acted_by_nik = $2, updated_at = $3
           WHERE id = $4
           RETURNING *`,
          [new_date, req.user!.nik, nowIso, eventId]
        );

        await tx.query(
          `INSERT INTO event_audit_logs (event_id, action_type, actor_nik, acted_by_nik, reason, details_json, created_at)
           VALUES ($1, 'RESCHEDULE', $2, $3, $4, $5, $6)`,
          [
            eventId,
            delegatorNik ?? req.user!.nik,
            req.user!.nik,
            reason,
            JSON.stringify({ previous_date: event.actual_date || event.planned_date, new_date }),
            nowIso,
          ]
        );

        const pendingApproval = await tx.get<Record<string, unknown>>(
          `INSERT INTO approval_logs
            (document_type, document_ref_id, status, approver_nik, acted_by_nik, approved_at, document_hash, payload_snapshot, notes, created_at)
           VALUES ('DR/FM/08', $1, 'PENDING', $2, $3, NULL, $4, $5, $6, $7)
           RETURNING *`,
          [String(eventId), delegatorNik ?? req.user!.nik, req.user!.nik, docHash, payloadCanonical, reason, nowIso]
        );

        return { updatedEvent, pendingApproval };
      });

      res.status(200).json({
        ok: true,
        event: formatEventRow(result.updatedEvent!),
        pending_approval: result.pendingApproval,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/events/:id/complete
  router.post('/:id/complete', requireAuth, requireRoles('superadmin', 'seksi_admin', 'instructor'), async (req, res, next) => {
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
      if (
        req.user!.role === 'instructor' &&
        req.user!.section !== 'T&D Corporate' &&
        event.instructor_nik !== req.user!.nik &&
        event.created_by_nik !== req.user!.nik &&
        !req.user!.allowedSections.includes(String(event.target_section))
      ) {
        res.status(403).json({
          error: 'FORBIDDEN_CROSS_SECTION',
          message: 'Instructors can only complete events in their allowed section or assigned to them.',
        });
        return;
      }

      const nowIso = getNow(req).toISOString();
      const updated = await db.get<Record<string, unknown>>(
        `UPDATE ratt_events
         SET status = 'COMPLETED', completed_at = $1, acted_by_nik = $2, updated_at = $3
         WHERE id = $4
         RETURNING *`,
        [nowIso, req.user!.nik, nowIso, eventId]
      );

      res.status(200).json({
        ok: true,
        event: formatEventRow(updated!),
        exit_token: signQrToken(eventId, 'EXIT'),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
