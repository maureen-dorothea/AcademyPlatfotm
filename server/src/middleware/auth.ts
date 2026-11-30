import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { DbAdapter } from '../db/adapter';
import { getNow } from '../services/qrToken';

export type UserRole = 'superadmin' | 'seksi_admin' | 'instructor' | 'ka_seksi';

export interface ActiveDelegation {
  id: number;
  delegator_nik: string;
  delegate_nik: string;
  section: string;
  valid_from: string;
  valid_until: string;
  reason: string;
}

export interface AuthenticatedUser {
  id: number;
  nik: string;
  full_name: string;
  role: UserRole;
  section: string;
  department: string;
  must_change_password: boolean;
  has_signature: boolean;
  active_delegations: ActiveDelegation[];
  allowedSections: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.includes('CHANGE_ME'))) {
    throw new Error('FATAL: JWT_SECRET must be set to a strong value in production.');
  }
  return secret || 'ikpp-td-dev-jwt-secret-change-in-prod';
}

export function signAuthToken(payload: { nik: string; role: UserRole }): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '12h' });
}

interface SystemUserRow {
  id: number;
  nik: string;
  full_name: string;
  role: UserRole;
  section: string;
  department: string;
  must_change_password: boolean | number;
  signature_data_url: string | null;
  is_active: boolean | number;
}

/**
 * Create Express authentication middleware bound to a DbAdapter.
 * Enforces:
 * - Valid Bearer JWT
 * - Active system_user
 * - Strict `must_change_password` gate (403 PASSWORD_CHANGE_REQUIRED) on all routes except
 *   POST /api/auth/change-password and GET /api/auth/me
 * - Loads active time-bound delegations and computes `allowedSections`
 */
export function createAuthMiddleware(db: DbAdapter) {
  return async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
    const authHeader = req.header('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let decoded: { nik?: string };
    try {
      decoded = jwt.verify(token, getJwtSecret()) as { nik?: string };
    } catch {
      res.status(401).json({ error: 'INVALID_TOKEN', message: 'Token expired or invalid' });
      return;
    }

    if (!decoded.nik) {
      res.status(401).json({ error: 'INVALID_TOKEN' });
      return;
    }

    try {
      const userRow = await db.get<SystemUserRow>(
        `SELECT u.id, u.nik, e.full_name, u.role, u.section, u.department,
                u.must_change_password, u.signature_data_url, u.is_active
         FROM system_users u
         JOIN master_employees e ON e.nik = u.nik
         WHERE u.nik = $1`,
        [decoded.nik]
      );

      if (!userRow || !Boolean(userRow.is_active)) {
        res.status(401).json({ error: 'ACCOUNT_INACTIVE' });
        return;
      }

      const mustChangePassword = Boolean(userRow.must_change_password);
      const nowIso = getNow(req).toISOString();

      const delResult = await db.query<ActiveDelegation>(
        `SELECT id, delegator_nik, delegate_nik, section, valid_from, valid_until, reason
         FROM delegations
         WHERE delegate_nik = $1
           AND is_revoked = FALSE
           AND valid_from <= $2
           AND valid_until >= $2`,
        [userRow.nik, nowIso]
      );

      const activeDelegations = delResult.rows;
      const allowedSections =
        userRow.role === 'superadmin'
          ? ['*']
          : Array.from(new Set([userRow.section, ...activeDelegations.map((d) => d.section)]));

      req.user = {
        id: Number(userRow.id),
        nik: userRow.nik,
        full_name: userRow.full_name,
        role: userRow.role,
        section: userRow.section,
        department: userRow.department,
        must_change_password: mustChangePassword,
        has_signature: Boolean(userRow.signature_data_url),
        active_delegations: activeDelegations,
        allowedSections,
      };

      // Enforce forced first-login password change gate
      const fullPath = `${req.baseUrl}${req.path}`;
      const isExempt =
        (req.method === 'POST' && fullPath === '/api/auth/change-password') ||
        (req.method === 'GET' && fullPath === '/api/auth/me');

      if (mustChangePassword && !isExempt) {
        res.status(403).json({
          error: 'PASSWORD_CHANGE_REQUIRED',
          message: 'You must change your initial password before accessing this resource.',
        });
        return;
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
