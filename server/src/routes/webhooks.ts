import { Router } from 'express';
import crypto from 'crypto';
import type { DbAdapter } from '../db/adapter';
import { getNow } from '../services/qrToken';
import { classifyCertAlertTier, computeDaysUntil } from './compliance';

function getExpectedN8nApiKey(): string {
  const key = process.env.N8N_API_KEY || process.env.N8N_WEBHOOK_SECRET;
  if (process.env.NODE_ENV === 'production' && (!key || key.includes('CHANGE_ME'))) {
    throw new Error('FATAL: N8N_API_KEY must be set in production.');
  }
  return key || 'ikpp-n8n-dev-key';
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createWebhooksRouter(db: DbAdapter): Router {
  const router = Router();

  // GET /api/webhooks/n8n/digests (protected by X-N8N-API-Key)
  router.get('/n8n/digests', async (req, res, next) => {
    try {
      const providedKey = req.header('X-N8N-API-Key');
      const expectedKey = getExpectedN8nApiKey();

      if (!providedKey || !timingSafeEquals(providedKey, expectedKey)) {
        res.status(401).json({ error: 'INVALID_N8N_API_KEY' });
        return;
      }

      const now = getNow(req);
      const nowIso = now.toISOString();
      const todayStr = nowIso.slice(0, 10);

      // 1. RATT tiered reminders (H-14, H-3, H-2 catering lock, H-1)
      const eventsRes = await db.query<Record<string, unknown>>(
        `SELECT id, event_code, training_title, category, target_section, planned_date,
                room_name, catering_pax, catering_locked, status
         FROM ratt_events
         WHERE status IN ('PLANNED', 'CONFIRMED')
         ORDER BY planned_date ASC`
      );

      const rattReminders = {
        h14: [] as Record<string, unknown>[],
        h3: [] as Record<string, unknown>[],
        h2_catering_lock: [] as Record<string, unknown>[],
        h1: [] as Record<string, unknown>[],
      };

      for (const ev of eventsRes.rows) {
        const days = computeDaysUntil(String(ev.planned_date), now);
        if (days === null || days < 0) continue;
        const item = { ...ev, catering_locked: Boolean(ev.catering_locked), days_until: days };
        if (days === 14) rattReminders.h14.push(item);
        else if (days === 3) rattReminders.h3.push(item);
        else if (days === 2) rattReminders.h2_catering_lock.push(item);
        else if (days === 1) rattReminders.h1.push(item);
      }

      // 2. H+60 L3 Supervisor Evaluations due (only is_l3_required=true, completed >= 60 days ago, L3 not yet filled)
      const l3Res = await db.query<Record<string, unknown>>(
        `SELECT en.id as enrollment_id, en.event_id, en.nik, emp.full_name, emp.superior_nik,
                sup.full_name as superior_name, sup.email as superior_email,
                ev.event_code, ev.training_title, ev.completed_at
         FROM event_enrollments en
         JOIN ratt_events ev ON ev.id = en.event_id
         JOIN master_employees emp ON emp.nik = en.nik
         LEFT JOIN master_employees sup ON sup.nik = emp.superior_nik
         WHERE ev.is_l3_required = TRUE
           AND ev.status = 'COMPLETED'
           AND ev.completed_at IS NOT NULL
           AND en.attendance_status = 'PRESENT'
           AND en.score_l1_reaction IS NOT NULL
           AND en.l2_post_score IS NOT NULL
           AND en.score_l3_behavior IS NULL`
      );

      const sixtyDaysMs = 60 * 24 * 60 * 60 * 1000;
      const l3Due = l3Res.rows.filter((r) => {
        const completedMs = Date.parse(String(r.completed_at));
        return !Number.isNaN(completedMs) && now.getTime() - completedMs >= sixtyDaysMs;
      });

      // 3. Retraining 21-day reminders (unverified, created or last reminded >= 21 days ago OR pending before deadline)
      const retrainingRes = await db.query<Record<string, unknown>>(
        `SELECT r.*, emp.full_name, emp.email, emp.section
         FROM retraining_records r
         JOIN master_employees emp ON emp.nik = r.nik
         WHERE r.status IN ('PENDING', 'SCHEDULED', 'OVERDUE')`
      );

      const twentyOneDaysMs = 21 * 24 * 60 * 60 * 1000;
      const retraining21d = retrainingRes.rows
        .map((r): Record<string, unknown> => ({ ...r, is_q4_rollover: Boolean(r.is_q4_rollover) }))
        .filter((r) => {
          const lastSent = r.reminder_21d_sent_at ? Date.parse(String(r.reminder_21d_sent_at)) : null;
          if (!lastSent) return true;
          return now.getTime() - lastSent >= twentyOneDaysMs;
        });

      // 4. Statutory cert expiry (H-90, H-60, H-30, EXPIRED)
      const certsRes = await db.query<Record<string, unknown>>(
        `SELECT c.*, e.full_name as holder_name, e.email as holder_email, e.employment_status
         FROM cert_compliance c
         LEFT JOIN master_employees e ON e.nik = c.holder_nik`
      );

      const certExpiry = certsRes.rows
        .map((c) => {
          const days = computeDaysUntil(c.expiry_date as string | null, now);
          const tier = classifyCertAlertTier(days);
          return { ...c, days_until_expiry: days, alert_tier: tier };
        })
        .filter((c) => c.alert_tier !== 'OK');

      // 5. Service bond (Ikatan Dinas) offboarding alerts
      const bondsRes = await db.query<Record<string, unknown>>(
        `SELECT b.*, e.full_name, e.section, e.employment_status
         FROM service_bonds b
         JOIN master_employees e ON e.nik = b.nik
         WHERE b.status = 'ACTIVE'`
      );

      const serviceBondAlerts = bondsRes.rows
        .filter((b) => b.employment_status !== 'ACTIVE' && todayStr <= String(b.bond_end))
        .map((b) => ({ ...b, alert_flag: 'OFFBOARDING_ALERT' }));

      res.status(200).json({
        generated_at: nowIso,
        ratt_reminders: rattReminders,
        l3_due: l3Due,
        retraining_21d: retraining21d,
        cert_expiry: certExpiry,
        service_bond_alerts: serviceBondAlerts,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
