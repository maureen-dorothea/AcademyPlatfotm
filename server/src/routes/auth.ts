import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware, signAuthToken, type UserRole } from '../middleware/auth';
import { requireRoles } from '../middleware/rbac';

const loginSchema = z.object({
  nik: z.string().min(1),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(6),
});

const createDelegationSchema = z.object({
  delegator_nik: z.string().min(1),
  delegate_nik: z.string().min(1),
  section: z.string().min(1),
  valid_from: z.string().min(1),
  valid_until: z.string().min(1),
  reason: z.string().min(1),
});

const createUserSchema = z.object({
  nik: z.string().min(1),
  full_name: z.string().min(1).optional(),
  password: z.string().min(6),
  role: z.enum(['superadmin', 'seksi_admin', 'instructor', 'ka_seksi']),
  section: z.string().min(1).optional(),
  department: z.string().min(1).optional(),
  must_change_password: z.boolean().optional(),
});

export function createAuthRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // POST /api/auth/login
  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { nik, password } = parsed.data;
      const row = await db.get<{
        id: number;
        nik: string;
        full_name: string;
        password_hash: string;
        role: UserRole;
        section: string;
        department: string;
        must_change_password: boolean | number;
        signature_data_url: string | null;
        is_active: boolean | number;
      }>(
        `SELECT u.id, u.nik, e.full_name, u.password_hash, u.role, u.section, u.department,
                u.must_change_password, u.signature_data_url, u.is_active
         FROM system_users u
         JOIN master_employees e ON e.nik = u.nik
         WHERE u.nik = $1`,
        [nik]
      );

      if (!row || !Boolean(row.is_active)) {
        res.status(401).json({ error: 'INVALID_CREDENTIALS' });
        return;
      }

      const valid = await bcrypt.compare(password, row.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'INVALID_CREDENTIALS' });
        return;
      }

      const token = signAuthToken({ nik: row.nik, role: row.role });
      res.status(200).json({
        token,
        user: {
          nik: row.nik,
          full_name: row.full_name,
          role: row.role,
          section: row.section,
          department: row.department,
          must_change_password: Boolean(row.must_change_password),
          has_signature: Boolean(row.signature_data_url),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/change-password (exempt from must_change_password gate)
  router.post('/change-password', requireAuth, async (req, res, next) => {
    try {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { current_password, new_password } = parsed.data;
      const userNik = req.user!.nik;
      const row = await db.get<{ password_hash: string }>(
        'SELECT password_hash FROM system_users WHERE nik = $1',
        [userNik]
      );

      if (!row) {
        res.status(404).json({ error: 'USER_NOT_FOUND' });
        return;
      }

      const matches = await bcrypt.compare(current_password, row.password_hash);
      if (!matches) {
        res.status(400).json({ error: 'INVALID_CURRENT_PASSWORD' });
        return;
      }

      const newHash = await bcrypt.hash(new_password, 8);
      await db.query(
        `UPDATE system_users
         SET password_hash = $1, must_change_password = FALSE, updated_at = $2
         WHERE nik = $3`,
        [newHash, new Date().toISOString(), userNik]
      );

      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/auth/me (exempt from must_change_password gate)
  router.get('/me', requireAuth, async (req, res) => {
    const u = req.user!;
    res.status(200).json({
      user: {
        nik: u.nik,
        full_name: u.full_name,
        role: u.role,
        section: u.section,
        department: u.department,
        must_change_password: u.must_change_password,
        has_signature: u.has_signature,
      },
      active_delegations: u.active_delegations,
      allowed_sections: u.allowedSections,
    });
  });

  // GET /api/auth/delegations
  router.get('/delegations', requireAuth, requireRoles('superadmin', 'seksi_admin', 'ka_seksi'), async (req, res, next) => {
    try {
      const u = req.user!;
      let result;
      if (u.role === 'superadmin') {
        result = await db.query(
          `SELECT d.*, e1.full_name as delegator_name, e2.full_name as delegate_name
           FROM delegations d
           JOIN master_employees e1 ON e1.nik = d.delegator_nik
           JOIN master_employees e2 ON e2.nik = d.delegate_nik
           ORDER BY d.created_at DESC`
        );
      } else {
        result = await db.query(
          `SELECT d.*, e1.full_name as delegator_name, e2.full_name as delegate_name
           FROM delegations d
           JOIN master_employees e1 ON e1.nik = d.delegator_nik
           JOIN master_employees e2 ON e2.nik = d.delegate_nik
           WHERE d.section = $1 OR d.delegator_nik = $2 OR d.delegate_nik = $2
           ORDER BY d.created_at DESC`,
          [u.section, u.nik]
        );
      }
      res.status(200).json({
        delegations: result.rows.map((r) => ({ ...r, is_revoked: Boolean(r.is_revoked) })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/delegations (Superadmin or Seksi Admin)
  router.post('/delegations', requireAuth, requireRoles('superadmin', 'seksi_admin'), async (req, res, next) => {
    try {
      const parsed = createDelegationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { delegator_nik, delegate_nik, section, valid_from, valid_until, reason } = parsed.data;
      const u = req.user!;

      if (u.role === 'seksi_admin' && section !== u.section) {
        res.status(403).json({
          error: 'FORBIDDEN_CROSS_SECTION',
          message: 'Seksi Admin can only delegate their own section.',
        });
        return;
      }
      if (u.role === 'seksi_admin' && delegator_nik !== u.nik) {
        res.status(403).json({
          error: 'FORBIDDEN_DELEGATOR_SPOOFING',
          message: 'Seksi Admin can only create delegations with their own NIK as delegator.',
        });
        return;
      }

      const fromMs = Date.parse(valid_from);
      const untilMs = Date.parse(valid_until);
      if (Number.isNaN(fromMs) || Number.isNaN(untilMs) || untilMs <= fromMs) {
        res.status(400).json({ error: 'INVALID_DELEGATION_WINDOW', message: 'valid_until must be after valid_from' });
        return;
      }

      const delegator = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [delegator_nik]);
      const delegate = await db.get('SELECT nik FROM master_employees WHERE nik = $1', [delegate_nik]);
      if (!delegator || !delegate) {
        res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND', message: 'Delegator or delegate NIK not found' });
        return;
      }

      const nowIso = new Date().toISOString();
      const created = await db.get(
        `INSERT INTO delegations (delegator_nik, delegate_nik, section, valid_from, valid_until, reason, is_revoked, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7)
         RETURNING *`,
        [
          delegator_nik,
          delegate_nik,
          section,
          new Date(fromMs).toISOString(),
          new Date(untilMs).toISOString(),
          reason,
          nowIso,
        ]
      );

      res.status(201).json({
        ...created,
        is_revoked: Boolean(created?.is_revoked),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/auth/users (Superadmin only)
  router.get('/users', requireAuth, requireRoles('superadmin'), async (_req, res, next) => {
    try {
      const result = await db.query(
        `SELECT u.id, u.nik, e.full_name, u.role, u.section, u.department,
                u.must_change_password, (u.signature_data_url IS NOT NULL) as has_signature,
                u.is_active, u.created_at, u.updated_at
         FROM system_users u
         JOIN master_employees e ON e.nik = u.nik
         ORDER BY u.id ASC`
      );
      res.status(200).json({
        users: result.rows.map((r) => ({
          ...r,
          must_change_password: Boolean(r.must_change_password),
          has_signature: Boolean(r.has_signature),
          is_active: Boolean(r.is_active),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/users (Superadmin only)
  router.post('/users', requireAuth, requireRoles('superadmin'), async (req, res, next) => {
    try {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const { nik, full_name, password, role, section, department, must_change_password } = parsed.data;
      let emp = await db.get<{ nik: string; full_name: string; section: string; department: string }>(
        'SELECT nik, full_name, section, department FROM master_employees WHERE nik = $1',
        [nik]
      );
      if (!emp) {
        if (!full_name) {
          res.status(404).json({ error: 'EMPLOYEE_NOT_FOUND', message: `NIK ${nik} not found in master_employees` });
          return;
        }
        const nowIsoEmp = new Date().toISOString();
        const empDept = department ?? 'Operations';
        const empSec = section ?? 'General';
        await db.query(
          `INSERT INTO master_employees
            (nik, full_name, department, section, position, shift_group, superior_nik, email, rfid_uid, employment_status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'Non-Shift', NULL, NULL, NULL, 'ACTIVE', $6, $7)
           ON CONFLICT (nik) DO NOTHING`,
          [nik, full_name, empDept, empSec, role, nowIsoEmp, nowIsoEmp]
        );
        emp = { nik, full_name, section: empSec, department: empDept };
      }

      const existing = await db.get('SELECT id FROM system_users WHERE nik = $1', [nik]);
      if (existing) {
        res.status(409).json({ error: 'USER_ALREADY_EXISTS' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, 8);
      const nowIso = new Date().toISOString();
      const created = await db.get(
        `INSERT INTO system_users
          (nik, password_hash, role, section, department, must_change_password, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, $8)
         RETURNING id, nik, role, section, department, must_change_password, is_active, created_at, updated_at`,
        [
          nik,
          passwordHash,
          role,
          section ?? emp.section,
          department ?? emp.department,
          must_change_password ?? true,
          nowIso,
          nowIso,
        ]
      );

      res.status(201).json({
        ...created,
        full_name: emp.full_name,
        must_change_password: Boolean(created?.must_change_password),
        has_signature: false,
        is_active: Boolean(created?.is_active),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
