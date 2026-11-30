import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import ExcelJS from 'exceljs';
import type { Express } from 'express';
import { createDbAdapter, type DbAdapter } from '../src/db/adapter';
import { seedDatabase } from '../src/db/seed';
import { createApp } from '../src/app';
import { sanitizeExcelCell, buildSapAtcWorkbookBuffer } from '../src/services/sapExport';

describe('M4 Phase 2 — Tier 5 Security & Business-Logic Hardening', () => {
  let db: DbAdapter;
  let app: Express;
  let superadminToken: string;
  let seksiPowerBoilerToken: string;
  let seksiPM2Token: string;
  let instructorToken: string;

  async function login(nik: string, password: string): Promise<string> {
    const res = await request(app).post('/api/auth/login').send({ nik, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.N8N_API_KEY = 'test-n8n-secret';
    db = await createDbAdapter({ client: 'sqlite', databaseUrl: ':memory:' });
    await db.initSchema();
    await seedDatabase(db);
    app = createApp(db);

    superadminToken = await login('IKPP-0001', 'Admin123!');
    seksiPowerBoilerToken = await login('IKPP-1001', 'Seksi123!');
    seksiPM2Token = await login('IKPP-1002', 'Seksi123!');
    instructorToken = await login('IKPP-2001', 'Instr123!');
  });

  afterAll(async () => {
    await db.close();
  });

  describe('C1 — Approvals Role & Section-Scoped RBAC', () => {
    it('rejects instructor from POST /api/approvals on DR/FM/08 (403 FORBIDDEN_ROLE)', async () => {
      const ev = await db.get<{ id: number }>(
        "SELECT id FROM ratt_events WHERE target_section = 'Power Boiler' LIMIT 1"
      );
      expect(ev).toBeTruthy();

      const res = await request(app)
        .post('/api/approvals')
        .set('Authorization', `Bearer ${instructorToken}`)
        .send({
          document_type: 'DR/FM/08',
          document_ref_id: String(ev!.id),
          payload_snapshot: { test: true },
        });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('FORBIDDEN_ROLE');
    });

    it('rejects cross-section seksi_admin from POST and GET /api/approvals/:type/:ref (403)', async () => {
      const ev = await db.get<{ id: number }>(
        "SELECT id FROM ratt_events WHERE target_section = 'Power Boiler' LIMIT 1"
      );
      expect(ev).toBeTruthy();

      const postRes = await request(app)
        .post('/api/approvals')
        .set('Authorization', `Bearer ${seksiPM2Token}`)
        .send({
          document_type: 'DR/FM/05',
          document_ref_id: String(ev!.id),
          payload_snapshot: { forged: true },
        });
      expect(postRes.status).toBe(403);
      expect(postRes.body.error).toBe('FORBIDDEN_CROSS_SECTION');

      const getRes = await request(app)
        .get(`/api/approvals/DR/FM/05/${ev!.id}`)
        .set('Authorization', `Bearer ${seksiPM2Token}`);
      expect(getRes.status).toBe(403);
      expect(getRes.body.error).toBe('FORBIDDEN_CROSS_SECTION');
    });
  });

  describe('C2 — Compliance & ATC Section-Scoped RBAC', () => {
    it('blocks cross-section seksi_admin from creating certification or retraining', async () => {
      const certRes = await request(app)
        .post('/api/compliance/certifications')
        .set('Authorization', `Bearer ${seksiPM2Token}`)
        .send({
          cert_name: 'K3 Boiler Cross-Section',
          authority: 'KEMNAKER',
          section: 'Power Boiler',
          required_qty: 2,
        });
      expect(certRes.status).toBe(403);
      expect(certRes.body.error).toBe('FORBIDDEN_CROSS_SECTION');

      const pbEmp = await db.get<{ nik: string }>(
        "SELECT nik FROM master_employees WHERE section = 'Power Boiler' LIMIT 1"
      );
      expect(pbEmp).toBeTruthy();

      const retRes = await request(app)
        .post('/api/compliance/retraining')
        .set('Authorization', `Bearer ${seksiPM2Token}`)
        .send({
          nik: pbEmp!.nik,
          external_training_title: 'Cross Section Retraining',
          completion_date: '2026-06-15',
        });
      expect(retRes.status).toBe(403);
      expect(retRes.body.error).toBe('FORBIDDEN_CROSS_SECTION');
    });

    it('filters GET /api/compliance/service-bonds and GET /api/atc to seksi_admin allowed sections', async () => {
      const bondsRes = await request(app)
        .get('/api/compliance/service-bonds')
        .set('Authorization', `Bearer ${seksiPM2Token}`);
      expect(bondsRes.status).toBe(200);
      for (const b of bondsRes.body.service_bonds as Array<{ section: string }>) {
        expect(b.section).toBe('Paper Machine 2');
      }

      const atcRes = await request(app)
        .get('/api/atc')
        .set('Authorization', `Bearer ${seksiPM2Token}`);
      expect(atcRes.status).toBe(200);
      for (const r of atcRes.body.records as Array<{ section: string }>) {
        expect(r.section).toBe('Paper Machine 2');
      }
    });
  });

  describe('H1 — Delegation Audit Spoofing Prevention', () => {
    it('rejects seksi_admin attempting to spoof another delegator_nik (403)', async () => {
      const res = await request(app)
        .post('/api/auth/delegations')
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({
          delegator_nik: 'IKPP-0001',
          delegate_nik: 'IKPP-1002',
          section: 'Power Boiler',
          valid_from: '2026-12-01T00:00:00.000Z',
          valid_until: '2026-12-10T00:00:00.000Z',
          reason: 'Spoof attempt',
        });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('FORBIDDEN_DELEGATOR_SPOOFING');
    });
  });

  describe('H4 / HIGH-1 — Exit Eval Idempotency & Check-In Guards', () => {
    it('rejects duplicate POST /api/public/exit-eval with 409 EXIT_EVAL_ALREADY_SUBMITTED', async () => {
      // Create and start an event
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          training_title: 'Hardening Exit Eval Test',
          category: 'INTERNAL',
          target_section: 'Power Boiler',
          planned_date: '2026-11-30',
          room_name: 'Room A',
        });
      expect(createRes.status).toBe(201);
      const eventId = createRes.body.id as number;

      const startTime = '2026-11-30T08:00:00.000Z';
      const startRes = await request(app)
        .post(`/api/events/${eventId}/start`)
        .set('Authorization', `Bearer ${superadminToken}`)
        .set('X-Test-Clock', startTime);
      expect(startRes.status).toBe(200);
      const checkinToken = startRes.body.checkin_token as string;
      const exitToken = startRes.body.exit_token as string;

      const emp = await db.get<{ nik: string }>(
        "SELECT nik FROM master_employees WHERE section = 'Power Boiler' AND employment_status = 'ACTIVE' LIMIT 1"
      );
      expect(emp).toBeTruthy();

      // Check in after 11 minutes
      const checkinRes = await request(app)
        .post('/api/public/checkin')
        .set('X-Test-Clock', '2026-11-30T08:11:00.000Z')
        .send({ event_id: eventId, token: checkinToken, nik: emp!.nik });
      expect(checkinRes.status).toBe(200);

      // First exit-eval (REMEDIAL: 60)
      const firstEval = await request(app)
        .post('/api/public/exit-eval')
        .send({
          event_id: eventId,
          token: exitToken,
          nik: emp!.nik,
          l1_scores: [4, 4, 4, 4, 4],
          l2_post_score: 60,
        });
      expect(firstEval.status).toBe(200);
      expect(firstEval.body.l2_result).toBe('REMEDIAL');

      // Second exit-eval attempt (trying to overwrite to PASS: 95) -> 409
      const secondEval = await request(app)
        .post('/api/public/exit-eval')
        .send({
          event_id: eventId,
          token: exitToken,
          nik: emp!.nik,
          l1_scores: [5, 5, 5, 5, 5],
          l2_post_score: 95,
        });
      expect(secondEval.status).toBe(409);
      expect(secondEval.body.error).toBe('EXIT_EVAL_ALREADY_SUBMITTED');

      // Complete event -> then POST /start must return 409 INVALID_EVENT_STATE (H5)
      const completeRes = await request(app)
        .post(`/api/events/${eventId}/complete`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(completeRes.status).toBe(200);

      const restartRes = await request(app)
        .post(`/api/events/${eventId}/start`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(restartRes.status).toBe(409);
      expect(restartRes.body.error).toBe('INVALID_EVENT_STATE');
    });
  });

  describe('HIGH-2 — SAP XLSX Formula Injection Neutralization', () => {
    it('prefixes leading formula characters with an apostrophe', async () => {
      expect(sanitizeExcelCell('=1+1')).toBe("'=1+1");
      expect(sanitizeExcelCell('+CMD|calc')).toBe("'+CMD|calc");
      expect(sanitizeExcelCell('-2+3')).toBe("'-2+3");
      expect(sanitizeExcelCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
      expect(sanitizeExcelCell('MOD-BOILER-01')).toBe('MOD-BOILER-01');

      const buf = await buildSapAtcWorkbookBuffer([
        {
          nik: 'IKPP-5001',
          subty: '9001',
          assessment_date: '2026-11-30',
          module_code: '=HYPERLINK("http://evil","Click")',
          final_score: 85,
          result_flag: 'COMPETENT',
        },
      ]);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const sheet = wb.getWorksheet('SAP_HR_ATC')!;
      expect(sheet.getRow(2).getCell(5).value).toBe('\'=HYPERLINK("http://evil","Click")');
    });
  });

  describe('HIGH-3 — Malformed CSV Upload Returns 400', () => {
    it('returns 400 INVALID_IMPORT_FILE on unclosed CSV quote instead of 500', async () => {
      const badCsv = Buffer.from('nik,full_name\n"1001,Budi', 'utf8');
      const res = await request(app)
        .post('/api/employees/import')
        .set('Authorization', `Bearer ${superadminToken}`)
        .attach('file', badCsv, { filename: 'bad.csv', contentType: 'text/csv' });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('INVALID_IMPORT_FILE');
    });
  });

  describe('MEDIUM-2 — Compliance Date Validation', () => {
    it('rejects bond_end < bond_start and invalid calendar dates with 400', async () => {
      const emp = await db.get<{ nik: string }>('SELECT nik FROM master_employees LIMIT 1');
      const bondRes = await request(app)
        .post('/api/compliance/service-bonds')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          nik: emp!.nik,
          training_title: 'Invalid Bond Window',
          bond_start: '2026-12-01',
          bond_end: '2026-01-01',
          bond_amount_idr: 5000000,
        });
      expect(bondRes.status).toBe(400);

      const retRes = await request(app)
        .post('/api/compliance/retraining')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          nik: emp!.nik,
          external_training_title: 'Invalid Calendar Date',
          completion_date: '2026-13-45',
        });
      expect(retRes.status).toBe(400);
    });
  });
});
