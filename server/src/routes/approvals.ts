import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import type { DbAdapter } from '../db/adapter';
import { createAuthMiddleware } from '../middleware/auth';
import { enforceSectionAccess, requireRoles } from '../middleware/rbac';
import { getNow } from '../services/qrToken';

const ALLOWED_DOC_TYPES = ['DR/FM/05', 'DR/FM/07', 'DR/FM/08'] as const;

const signatureSchema = z.object({
  signature_data_url: z
    .string()
    .min(20)
    .refine(
      (v) => v.startsWith('data:image/png;base64,') || v.startsWith('data:image/svg+xml'),
      'Signature must be a PNG or SVG data URL'
    ),
});

const createApprovalSchema = z.object({
  document_type: z.enum(ALLOWED_DOC_TYPES),
  document_ref_id: z.union([z.string().min(1), z.number()]).transform((v) => String(v)),
  payload_snapshot: z.unknown(),
  notes: z.string().optional().nullable(),
});

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalize).join(',') + ']';
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(',') + '}';
}

export function createApprovalsRouter(db: DbAdapter): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  async function resolveDocumentSection(docRefId: string): Promise<string | null> {
    if (!/^\d+$/.test(docRefId)) return null;
    const ev = await db.get<{ target_section: string }>(
      'SELECT target_section FROM ratt_events WHERE id = $1',
      [Number(docRefId)]
    );
    return ev ? String(ev.target_section) : null;
  }

  // PUT /api/approvals/signature
  router.put('/signature', requireAuth, async (req, res, next) => {
    try {
      const parsed = signatureSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
        return;
      }

      const nowIso = getNow(req).toISOString();
      await db.query(
        'UPDATE system_users SET signature_data_url = $1, updated_at = $2 WHERE nik = $3',
        [parsed.data.signature_data_url, nowIso, req.user!.nik]
      );

      res.status(200).json({ ok: true, has_signature: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/approvals (overview list for Approvals UI — never leaks signatures on PENDING rows)
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const user = req.user!;
      if (user.role === 'seksi_admin') {
        const placeholders = user.allowedSections.map((_, idx) => `$${idx + 1}`).join(', ');
        const result = await db.query<Record<string, unknown>>(
          `SELECT a.id, a.document_type, a.document_ref_id, a.status, a.approver_nik, a.acted_by_nik,
                  a.approved_at, a.document_hash, a.notes, a.created_at,
                  emp.full_name as approver_name, u.role as approver_role
           FROM approval_logs a
           LEFT JOIN master_employees emp ON emp.nik = a.approver_nik
           LEFT JOIN system_users u ON u.nik = a.approver_nik
           LEFT JOIN ratt_events ev ON CAST(ev.id AS TEXT) = a.document_ref_id
           WHERE ev.target_section IN (${placeholders})
           ORDER BY a.created_at DESC, a.id DESC`,
          user.allowedSections
        );
        res.status(200).json({ approvals: result.rows });
        return;
      }

      const result = await db.query<Record<string, unknown>>(
        `SELECT a.id, a.document_type, a.document_ref_id, a.status, a.approver_nik, a.acted_by_nik,
                a.approved_at, a.document_hash, a.notes, a.created_at,
                emp.full_name as approver_name, u.role as approver_role
         FROM approval_logs a
         LEFT JOIN master_employees emp ON emp.nik = a.approver_nik
         LEFT JOIN system_users u ON u.nik = a.approver_nik
         ORDER BY a.created_at DESC, a.id DESC`
      );
      res.status(200).json({ approvals: result.rows });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/approvals (creates immutable APPROVED log with SHA-256 document_hash)
  router.post(
    '/',
    requireAuth,
    requireRoles('superadmin', 'ka_seksi', 'seksi_admin', 'instructor'),
    async (req, res, next) => {
      try {
        const parsed = createApprovalSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
          return;
        }

        const { document_type, document_ref_id, payload_snapshot, notes } = parsed.data;
        const user = req.user!;

        // Instructors may sign off DR/FM/05 (Attendance) and DR/FM/07 (Absence Report), but not DR/FM/08 (Reschedule Memo)
        if (user.role === 'instructor' && document_type === 'DR/FM/08') {
          res.status(403).json({
            error: 'FORBIDDEN_ROLE',
            message: 'Instructors are not authorized to approve DR/FM/08 reschedule memos.',
          });
          return;
        }

        const targetSection = await resolveDocumentSection(document_ref_id);
        if (targetSection && !enforceSectionAccess(req, res, targetSection)) {
          return;
        }

        const canonicalPayload = canonicalize(payload_snapshot ?? {});
        const documentHash = crypto.createHash('sha256').update(canonicalPayload).digest('hex');
        const nowIso = getNow(req).toISOString();

        const created = await db.get<Record<string, unknown>>(
          `INSERT INTO approval_logs
            (document_type, document_ref_id, status, approver_nik, acted_by_nik, approved_at, document_hash, payload_snapshot, notes, created_at)
           VALUES ($1, $2, 'APPROVED', $3, $4, $5, $6, $7, $8, $9)
           RETURNING *`,
          [
            document_type,
            document_ref_id,
            user.nik,
            user.nik,
            nowIso,
            documentHash,
            canonicalPayload,
            notes ?? null,
            nowIso,
          ]
        );

        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    }
  );

  async function handleGetDocumentApprovals(
    docType: string,
    docRefId: string,
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      if (!(ALLOWED_DOC_TYPES as readonly string[]).includes(docType)) {
        res.status(400).json({ error: 'INVALID_DOCUMENT_TYPE' });
        return;
      }

      const targetSection = await resolveDocumentSection(docRefId);
      if (targetSection && !enforceSectionAccess(req, res, targetSection)) {
        return;
      }

      const result = await db.query<Record<string, unknown>>(
        `SELECT a.id, a.document_type, a.document_ref_id, a.status, a.approver_nik, a.acted_by_nik,
                a.approved_at, a.document_hash, a.payload_snapshot, a.notes, a.created_at,
                emp.full_name as approver_name, emp.position as approver_position,
                u.role as approver_role, u.signature_data_url
         FROM approval_logs a
         LEFT JOIN master_employees emp ON emp.nik = a.approver_nik
         LEFT JOIN system_users u ON u.nik = a.approver_nik
         WHERE a.document_type = $1 AND a.document_ref_id = $2
         ORDER BY a.created_at ASC, a.id ASC`,
        [docType, docRefId]
      );

      // Security invariant: return signature_data_url ONLY when status === 'APPROVED'
      const verifiedApprovals = result.rows
        .filter((r) => r.status === 'APPROVED')
        .map((r) => ({
          ...r,
          signature_data_url: r.signature_data_url ?? null,
        }));

      const pendingApprovals = result.rows
        .filter((r) => r.status !== 'APPROVED')
        .map((r) => ({
          ...r,
          signature_data_url: null,
        }));

      res.status(200).json({
        document_type: docType,
        document_ref_id: docRefId,
        is_approved: verifiedApprovals.length > 0,
        approvals: verifiedApprovals,
        pending_approvals: pendingApprovals,
      });
    } catch (err) {
      next(err);
    }
  }

  // Dual-route support:
  // 1) Unencoded slashes: GET /api/approvals/DR/FM/05/123
  router.get('/:p1/:p2/:p3/:document_ref_id', requireAuth, (req, res, next) => {
    const docType = `${req.params.p1}/${req.params.p2}/${req.params.p3}`;
    void handleGetDocumentApprovals(docType, req.params.document_ref_id, req, res, next);
  });

  // 2) URL-encoded slashes: GET /api/approvals/DR%2FFM%2F05/123
  router.get('/:document_type/:document_ref_id', requireAuth, (req, res, next) => {
    const docType = decodeURIComponent(req.params.document_type);
    void handleGetDocumentApprovals(docType, req.params.document_ref_id, req, res, next);
  });

  return router;
}
