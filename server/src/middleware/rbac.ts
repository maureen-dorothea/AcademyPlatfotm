import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from './auth';

/**
 * Restrict an endpoint to specific roles.
 */
export function requireRoles(...roles: UserRole[]) {
  return function roleGuard(req: Request, res: Response, next: NextFunction): void {
    if (!req.user) {
      res.status(401).json({ error: 'UNAUTHORIZED' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: `Requires one of roles: ${roles.join(', ')}`,
      });
      return;
    }
    next();
  };
}

/**
 * Check whether the authenticated user has access to a given plant section.
 * - superadmin: always allowed
 * - seksi_admin: allowed ONLY for own section or active delegated section
 * - instructor / ka_seksi: allowed for own/delegated section when section-scoped, or plant-wide read where permitted
 */
export function canAccessSection(req: Request, targetSection: string): boolean {
  const user = req.user;
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  if (user.role === 'seksi_admin') {
    return user.allowedSections.includes(targetSection);
  }
  return true;
}

/**
 * Enforce section-scoped access for seksi_admin (returns 403 FORBIDDEN_CROSS_SECTION on violation).
 * Returns true if allowed, false if 403 response was already sent.
 */
export function enforceSectionAccess(req: Request, res: Response, targetSection: string): boolean {
  if (!canAccessSection(req, targetSection)) {
    res.status(403).json({
      error: 'FORBIDDEN_CROSS_SECTION',
      message: `Access denied for section "${targetSection}".`,
    });
    return false;
  }
  return true;
}

/**
 * If user is acting on a section via active delegation (not their own home section),
 * return the delegator's NIK for audit attribution; otherwise return null.
 */
export function getDelegatorNikForSection(req: Request, targetSection: string): string | null {
  const user = req.user;
  if (!user || user.section === targetSection) return null;
  const match = user.active_delegations.find((d) => d.section === targetSection);
  return match ? match.delegator_nik : null;
}
