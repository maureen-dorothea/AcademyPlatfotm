import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import ExcelJS from 'exceljs';
import type { Express } from 'express';
import { createDbAdapter, type DbAdapter } from '../src/db/adapter';
import { seedDatabase } from '../src/db/seed';
import { createApp } from '../src/app';

describe('IKPP T&D Platform — Full Backend API Integration (F5–F16)', () => {
  let db: DbAdapter;
  let app: Express;
  let superadminToken: string;
  let seksiPowerBoilerToken: string;
  let seksiPM2Token: string;
  let instructorToken: string;
  let kaSeksiToken: string;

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
    const seeded = await seedDatabase(db);
    expect(seeded.seeded).toBe(true);
    // Verify idempotency
    const secondSeed = await seedDatabase(db);
    expect(secondSeed.seeded).toBe(false);

    app = createApp(db);

    superadminToken = await login('IKPP-0001', 'Admin123!');
    seksiPowerBoilerToken = await login('IKPP-1001', 'Seksi123!');
    seksiPM2Token = await login('IKPP-1002', 'Seksi123!');
    instructorToken = await login('IKPP-2001', 'Instr123!');
    kaSeksiToken = await login('IKPP-3001', 'Kaseksi123!');
  });

  afterAll(async () => {
    await db.close();
  });

  describe('1. Health Endpoint', () => {
    it('GET /api/health returns ok with sqlite db type', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.db).toBe('sqlite');
      expect(res.body.timestamp).toBeTruthy();
    });
  });

  describe('2. Auth, Forced Password Change, RBAC & Delegation (F5)', () => {
    it('enforces must_change_password gate (403 PASSWORD_CHANGE_REQUIRED) until password is changed', async () => {
      const loginRes = await request(app)
        .post('/api/auth/login')
        .send({ nik: 'IKPP-1003', password: 'FirstLogin123!' });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.user.must_change_password).toBe(true);
      const token = loginRes.body.token as string;

      // Blocked on protected endpoint
      const blocked = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${token}`);
      expect(blocked.status).toBe(403);
      expect(blocked.body.error).toBe('PASSWORD_CHANGE_REQUIRED');

      // Allowed on /api/auth/me
      const me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(me.status).toBe(200);

      // Change password
      const changeRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ current_password: 'FirstLogin123!', new_password: 'NewSecurePassword99!' });
      expect(changeRes.status).toBe(200);
      expect(changeRes.body.ok).toBe(true);

      // Now unlocked
      const unlocked = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${token}`);
      expect(unlocked.status).toBe(200);
    });

    it('enforces section-scoped RBAC for seksi_admin and grants temporary access via delegation', async () => {
      // IKPP-1001 (Power Boiler) cannot access Paper Machine 2
      const forbidden = await request(app)
        .get('/api/employees?section=Paper%20Machine%202')
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`);
      expect(forbidden.status).toBe(403);
      expect(forbidden.body.error).toBe('FORBIDDEN_CROSS_SECTION');

      // IKPP-1002 (Paper Machine 2) delegates Paper Machine 2 to IKPP-1001
      const now = Date.now();
      const delRes = await request(app)
        .post('/api/auth/delegations')
        .set('Authorization', `Bearer ${seksiPM2Token}`)
        .send({
          delegator_nik: 'IKPP-1002',
          delegate_nik: 'IKPP-1001',
          section: 'Paper Machine 2',
          valid_from: new Date(now - 60_000).toISOString(),
          valid_until: new Date(now + 3_600_000).toISOString(),
          reason: 'Cuti tahunan admin seksi PM-2',
        });
      expect(delRes.status).toBe(201);

      // Now IKPP-1001 can read Paper Machine 2 employees
      const allowed = await request(app)
        .get('/api/employees?section=Paper%20Machine%202')
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`);
      expect(allowed.status).toBe(200);
      expect(allowed.body.employees.length).toBeGreaterThan(0);

      // And /api/auth/me exposes active_delegations
      const me = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`);
      expect(me.status).toBe(200);
      expect(me.body.active_delegations.length).toBeGreaterThanOrEqual(1);
    });

    it('allows superadmin to list and create system_users, blocks non-superadmin', async () => {
      const denied = await request(app)
        .get('/api/auth/users')
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`);
      expect(denied.status).toBe(403);

      const list = await request(app)
        .get('/api/auth/users')
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(list.status).toBe(200);
      expect(list.body.users.length).toBeGreaterThanOrEqual(6);

      const create = await request(app)
        .post('/api/auth/users')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ nik: 'IKPP-2002', password: 'NewUser123!', role: 'instructor' });
      expect(create.status).toBe(201);
      expect(create.body.nik).toBe('IKPP-2002');
      expect(create.body.must_change_password).toBe(true);
    });
  });

  describe('3. Master Employee Sync — JSON, CSV & XLSX (F6)', () => {
    it('filters employees by section, shift, status, and search', async () => {
      const res = await request(app)
        .get('/api/employees?section=Power%20Boiler&shift=Shift%20A&status=ACTIVE&search=Dedi')
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.employees.length).toBe(1);
      expect(res.body.employees[0].nik).toBe('IKPP-4001');
    });

    it('imports employees via JSON array, multipart CSV, and multipart XLSX with accurate counts', async () => {
      // 1. JSON array import (1 new + 1 update to RESIGNED)
      const jsonRes = await request(app)
        .post('/api/employees/import')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send([
          {
            nik: 'IKPP-5001',
            full_name: 'Bagas Saputra',
            department: 'Energy & Utilities',
            section: 'Power Boiler',
            position: 'Operator Boiler Junior',
            shift_group: 'Shift A',
            rfid_uid: 'RFID-PB-501',
            employment_status: 'ACTIVE',
          },
          {
            nik: 'IKPP-4005',
            full_name: 'Rina Kartika',
            department: 'Energy & Utilities',
            section: 'Power Boiler',
            position: 'Operator Water Treatment',
            shift_group: 'Shift B',
            rfid_uid: 'RFID-PB-005',
            employment_status: 'TRANSFERRED',
          },
        ]);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.body).toEqual({ imported: 1, updated: 1, deactivated: 1 });

      // 2. Multipart CSV import
      const csvContent =
        'nik,full_name,department,section,position,shift_group,rfid_uid,employment_status\n' +
        'IKPP-5002,Nadia Putri,Paper Production,Paper Machine 2,QA Inspector,Shift B,RFID-PM2-502,ACTIVE\n';
      const csvRes = await request(app)
        .post('/api/employees/import')
        .set('Authorization', `Bearer ${superadminToken}`)
        .attach('file', Buffer.from(csvContent, 'utf8'), {
          filename: 'sap_employees.csv',
          contentType: 'text/csv',
        });
      expect(csvRes.status).toBe(200);
      expect(csvRes.body).toEqual({ imported: 1, updated: 0, deactivated: 0 });

      // 3. Multipart XLSX import
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('SAP');
      ws.addRow(['nik', 'full_name', 'department', 'section', 'position', 'shift_group', 'rfid_uid', 'employment_status']);
      ws.addRow(['IKPP-5003', 'Dimas Pratama', 'Chemical & Pulp', 'Chemical Recovery', 'Operator Causticizing', 'Shift C', 'RFID-CR-503', 'ACTIVE']);
      const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

      const xlsxRes = await request(app)
        .post('/api/employees/import')
        .set('Authorization', `Bearer ${superadminToken}`)
        .attach('file', xlsxBuf, {
          filename: 'sap_employees.xlsx',
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      expect(xlsxRes.status).toBe(200);
      expect(xlsxRes.body).toEqual({ imported: 1, updated: 0, deactivated: 0 });
    });
  });

  describe('4. RATT Events, Day-of-Training, Split RFID/QR Check-In, Exit Eval & L3 (F7–F11)', () => {
    let eventId: number;
    let nonL3EventId: number;
    let checkinToken: string;
    let exitToken: string;
    let primaryEnrollmentId: number;
    let bufferEnrollmentId: number;

    it('creates RATT event, enrolls primary/buffer, performs Quick Swap & Instructor Switch', async () => {
      const createRes = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          event_code: 'RATT-2026-TEST-01',
          training_title: 'Operasi Emergency Shutdown Boiler & Turbin',
          category: 'INTERNAL',
          target_section: 'Power Boiler',
          pain_point_tag: 'Emergency Trip Recovery',
          planned_date: '2026-12-05',
          instructor_nik: 'IKPP-2001',
          room_name: 'Ruang Meranti',
          catering_pax: 10,
          is_l3_required: true,
        });
      expect(createRes.status).toBe(201);
      eventId = createRes.body.id;

      // Also create a non-L3 event to verify L3 rejection
      const nonL3Res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          event_code: 'RATT-2026-TEST-NOL3',
          training_title: 'Sosialisasi 5R Area Gudang',
          category: 'INTERNAL',
          target_section: 'Power Boiler',
          planned_date: '2026-12-06',
          is_l3_required: false,
        });
      expect(nonL3Res.status).toBe(201);
      nonL3EventId = nonL3Res.body.id;

      // Enroll participants
      const e1 = await request(app)
        .post(`/api/events/${eventId}/enrollments`)
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ nik: 'IKPP-4001', role_type: 'PRIMARY' });
      expect(e1.status).toBe(201);
      primaryEnrollmentId = e1.body.id;

      // Duplicate enrollment rejected
      const dup = await request(app)
        .post(`/api/events/${eventId}/enrollments`)
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ nik: 'IKPP-4001', role_type: 'PRIMARY' });
      expect(dup.status).toBe(409);

      const e2 = await request(app)
        .post(`/api/events/${eventId}/enrollments`)
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ nik: 'IKPP-4002', role_type: 'BUFFER' });
      expect(e2.status).toBe(201);
      bufferEnrollmentId = e2.body.id;

      // Quick Swap
      const swapRes = await request(app)
        .post(`/api/events/${eventId}/quick-swap`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({
          primary_enrollment_id: primaryEnrollmentId,
          buffer_enrollment_id: bufferEnrollmentId,
          reason: 'Operator Shift A dibutuhkan untuk perbaikan darurat pipa uap',
        });
      expect(swapRes.status).toBe(200);
      expect(swapRes.body.ok).toBe(true);

      // Switch Instructor
      const swInst = await request(app)
        .post(`/api/events/${eventId}/switch-instructor`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({
          new_instructor_nik: 'IKPP-2002',
          reason: 'Instruktur utama menghadiri audit eksternal Kemnaker',
        });
      expect(swInst.status).toBe(200);
      expect(swInst.body.event.instructor_nik).toBe('IKPP-2002');
    });

    it('starts event, enforces RFID tap + strict min-10 QR gate, then completes Exit QR & L3 TEI', async () => {
      const startTime = '2026-12-05T08:00:00.000Z';
      const startRes = await request(app)
        .post(`/api/events/${eventId}/start`)
        .set('Authorization', `Bearer ${instructorToken}`)
        .set('X-Test-Clock', startTime);
      expect(startRes.status).toBe(200);
      expect(startRes.body.started_at).toBe(startTime);
      expect(startRes.body.checkin_qr_unlock_at).toBe('2026-12-05T08:10:00.000Z');
      checkinToken = startRes.body.checkin_token;
      exitToken = startRes.body.exit_token;

      // 1. RFID Check-In (unknown card -> 404, valid card -> 200, duplicate -> 409)
      const unknownRfid = await request(app)
        .post(`/api/events/${eventId}/checkin/rfid`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({ rfid_uid: 'RFID-UNKNOWN-999' });
      expect(unknownRfid.status).toBe(404);

      const rfidOk = await request(app)
        .post(`/api/events/${eventId}/checkin/rfid`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({ rfid_uid: 'RFID-PB-002' }); // IKPP-4002
      expect(rfidOk.status).toBe(200);
      expect(rfidOk.body.enrollment.checkin_method).toBe('RFID_TAP');

      const rfidDup = await request(app)
        .post(`/api/events/${eventId}/checkin/rfid`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({ rfid_uid: 'RFID-PB-002' });
      expect(rfidDup.status).toBe(409);

      // 2. Public Min-10 Attendance-Only QR (NO LOGIN)
      // Wrong token (exitToken used on checkin) -> 401
      const wrongPurpose = await request(app)
        .post('/api/public/checkin')
        .set('X-Test-Clock', '2026-12-05T08:15:00.000Z')
        .send({ event_id: eventId, token: exitToken, nik: 'IKPP-4003' });
      expect(wrongPurpose.status).toBe(401);

      // Before +10 min -> 403 QR_NOT_YET_ACTIVE
      const earlyQr = await request(app)
        .post('/api/public/checkin')
        .set('X-Test-Clock', '2026-12-05T08:05:00.000Z')
        .send({ event_id: eventId, token: checkinToken, nik: 'IKPP-4003' });
      expect(earlyQr.status).toBe(403);
      expect(earlyQr.body.error).toBe('QR_NOT_YET_ACTIVE');
      expect(earlyQr.body.unlocks_at).toBe('2026-12-05T08:10:00.000Z');

      // At +10 min -> 200 PRESENT (QR_SCAN, no L1)
      const qrOk = await request(app)
        .post('/api/public/checkin')
        .set('X-Test-Clock', '2026-12-05T08:10:00.000Z')
        .send({ event_id: eventId, token: checkinToken, nik: 'IKPP-4003' });
      expect(qrOk.status).toBe(200);
      expect(qrOk.body.checkin_method).toBe('QR_SCAN');
      expect(qrOk.body.score_l1_reaction).toBeUndefined();

      // Duplicate QR check-in -> 409
      const qrDup = await request(app)
        .post('/api/public/checkin')
        .set('X-Test-Clock', '2026-12-05T08:11:00.000Z')
        .send({ event_id: eventId, token: checkinToken, nik: 'IKPP-4003' });
      expect(qrDup.status).toBe(409);

      // 3. Complete Event
      const completeRes = await request(app)
        .post(`/api/events/${eventId}/complete`)
        .set('Authorization', `Bearer ${instructorToken}`);
      expect(completeRes.status).toBe(200);
      expect(completeRes.body.event.status).toBe('COMPLETED');

      // 4. Exit Evaluation QR (NO LOGIN)
      // Non-present learner -> 403 ATTENDANCE_REQUIRED
      const absentExit = await request(app)
        .post('/api/public/exit-eval')
        .send({
          event_id: eventId,
          token: exitToken,
          nik: 'IKPP-4004',
          l1_scores: [5, 5, 5, 5, 5],
          l2_post_score: 85,
        });
      expect(absentExit.status).toBe(403);
      expect(absentExit.body.error).toBe('ATTENDANCE_REQUIRED');

      // RFID-tapped learner (IKPP-4002) submits Exit Eval -> PASS
      const rfidExit = await request(app)
        .post('/api/public/exit-eval')
        .send({
          event_id: eventId,
          token: exitToken,
          nik: 'IKPP-4002',
          l1_scores: [4, 4, 4, 4, 4], // 80
          l2_post_score: 90,
          l2_pre_score: 55,
        });
      expect(rfidExit.status).toBe(200);
      expect(rfidExit.body.score_l1_reaction).toBe(80);
      expect(rfidExit.body.l2_result).toBe('PASS');
      expect(rfidExit.body.tei_provisional).toBe(87); // 0.3*80 + 0.7*90

      // QR-checked-in learner (IKPP-4003) submits Exit Eval -> REMEDIAL (<70)
      const qrExit = await request(app)
        .post('/api/public/exit-eval')
        .send({
          event_id: eventId,
          token: exitToken,
          nik: 'IKPP-4003',
          l1_scores: [4, 4, 4, 4, 4], // 80
          l2_post_score: 60,
        });
      expect(qrExit.status).toBe(200);
      expect(qrExit.body.l2_result).toBe('REMEDIAL');
      expect(qrExit.body.remedial_status).toBe('PENDING');
      expect(qrExit.body.tei_provisional).toBe(66); // 0.3*80 + 0.7*60

      // 5. 60-Day L3 Supervisor Evaluation
      const l3Ok = await request(app)
        .post('/api/evaluations/l3')
        .set('Authorization', `Bearer ${kaSeksiToken}`)
        .send({
          enrollment_id: bufferEnrollmentId, // IKPP-4002
          scores: [5, 4, 4, 4], // 85
          notes: 'Penerapan SOP emergency shutdown di lapangan sangat konsisten.',
        });
      expect(l3Ok.status).toBe(200);
      expect(l3Ok.body.score_l3_behavior).toBe(85);
      expect(l3Ok.body.tei_final).toBe(86); // 0.2*80 + 0.4*90 + 0.4*85
      expect(l3Ok.body.tei_rating).toBe('OPTIMAL');

      // L3 rejected on non-L3 event
      const nonL3Enroll = await request(app)
        .post(`/api/events/${nonL3EventId}/enrollments`)
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({ nik: 'IKPP-4001', role_type: 'PRIMARY' });
      const l3Rejected = await request(app)
        .post('/api/evaluations/l3')
        .set('Authorization', `Bearer ${kaSeksiToken}`)
        .send({
          enrollment_id: nonL3Enroll.body.id,
          scores: [4, 4, 4, 4],
        });
      expect(l3Rejected.status).toBe(400);
      expect(l3Rejected.body.error).toBe('L3_NOT_REQUIRED_FOR_EVENT');

      // Event evaluation summary & remedial queue
      const evalSummary = await request(app)
        .get(`/api/evaluations/event/${eventId}`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(evalSummary.status).toBe(200);
      expect(evalSummary.body.summary.remedial_count).toBe(1);

      const remedialRes = await request(app)
        .get('/api/evaluations/remedial')
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(remedialRes.status).toBe(200);
      expect(remedialRes.body.remedial_queue.some((r: { nik: string }) => r.nik === 'IKPP-4003')).toBe(true);
    });

    it('creates pending DR/FM/08 approval on reschedule and gates signature until APPROVED (F12)', async () => {
      const resched = await request(app)
        .post(`/api/events/${nonL3EventId}/reschedule`)
        .set('Authorization', `Bearer ${seksiPowerBoilerToken}`)
        .send({ new_date: '2026-12-20', reason: 'Overhaul tahunan Boiler Unit 3' });
      expect(resched.status).toBe(200);
      expect(resched.body.event.status).toBe('RESCHEDULED');
      expect(resched.body.pending_approval.document_type).toBe('DR/FM/08');
      expect(resched.body.pending_approval.status).toBe('PENDING');

      // Before approval: GET /api/approvals/DR/FM/08/:id returns is_approved=false & NO signature
      const beforeApprove = await request(app)
        .get(`/api/approvals/DR/FM/08/${nonL3EventId}`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(beforeApprove.status).toBe(200);
      expect(beforeApprove.body.is_approved).toBe(false);
      expect(beforeApprove.body.approvals).toHaveLength(0);
      expect(beforeApprove.body.pending_approvals[0].signature_data_url).toBeNull();

      // Register signature for superadmin
      const sigRes = await request(app)
        .put('/api/approvals/signature')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          signature_data_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        });
      expect(sigRes.status).toBe(200);
      expect(sigRes.body.has_signature).toBe(true);

      // Approve DR/FM/08
      const approveRes = await request(app)
        .post('/api/approvals')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          document_type: 'DR/FM/08',
          document_ref_id: String(nonL3EventId),
          payload_snapshot: { event_id: nonL3EventId, new_date: '2026-12-20' },
          notes: 'Disetujui T&D Superintendent',
        });
      expect(approveRes.status).toBe(201);
      expect(approveRes.body.document_hash).toHaveLength(64);

      // Verify BOTH unencoded and URL-encoded GET routes return verified signature
      const unencoded = await request(app)
        .get(`/api/approvals/DR/FM/08/${nonL3EventId}`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(unencoded.status).toBe(200);
      expect(unencoded.body.is_approved).toBe(true);
      expect(unencoded.body.approvals[0].signature_data_url).toContain('data:image/png;base64,');

      const encoded = await request(app)
        .get(`/api/approvals/${encodeURIComponent('DR/FM/08')}/${nonL3EventId}`)
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(encoded.status).toBe(200);
      expect(encoded.body.is_approved).toBe(true);
    });
  });

  describe('5. ATC Bulk Input & SAP HR .xlsx Export (F13)', () => {
    it('validates bulk ATC records and streams a real .xlsx with exact SAP headers', async () => {
      const bulkRes = await request(app)
        .post('/api/atc/bulk')
        .set('Authorization', `Bearer ${instructorToken}`)
        .send([
          {
            nik: 'IKPP-4001',
            module_code: 'ATC-TURB-301',
            assessment_date: '2026-11-28',
            theory_score: 75,
            practical_score: 85,
          },
          {
            nik: 'IKPP-4002',
            module_code: 'ATC-TURB-301',
            assessment_date: '2026-11-28',
            theory_score: 90,
            practical_score: 68, // < 70 => NOT_COMPETENT
          },
        ]);
      expect(bulkRes.status).toBe(201);
      expect(bulkRes.body.count).toBe(2);
      expect(bulkRes.body.records[0].result_flag).toBe('COMPETENT');
      expect(bulkRes.body.records[1].result_flag).toBe('NOT_COMPETENT');

      const exportRes = await request(app)
        .get('/api/atc/export/sap')
        .set('Authorization', `Bearer ${superadminToken}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });

      expect(exportRes.status).toBe(200);
      expect(exportRes.headers['content-type']).toContain('spreadsheetml.sheet');

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(exportRes.body);
      const ws = wb.getWorksheet('SAP_HR_ATC');
      expect(ws).toBeDefined();
      const headers = (ws!.getRow(1).values as unknown[]).slice(1);
      expect(headers).toEqual(['Pernr', 'Subty', 'Begda', 'Endda', 'Module_ID', 'Score', 'Result_Flag']);
      expect(ws!.rowCount).toBeGreaterThanOrEqual(6); // 1 header + 3 seeded + 2 new
    });
  });

  describe('6. JML Compliance, Retraining Q4 Rollover, Service Bonds & n8n Webhooks (F14–F16)', () => {
    it('computes JML-aware certification gap excluding RESIGNED holders and picks lowest vendor quote', async () => {
      const res = await request(app)
        .get('/api/compliance/certifications')
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(res.status).toBe(200);

      const boilerMatrix = res.body.matrix.find(
        (m: { cert_code: string }) => m.cert_code === 'SIO_BOILER_K1'
      );
      expect(boilerMatrix).toBeDefined();
      expect(boilerMatrix.required_qty).toBe(3);
      expect(boilerMatrix.active_employed_holders).toBe(2); // Excludes RESIGNED IKPP-4009
      expect(boilerMatrix.resigned_or_transferred_holders).toBe(1);
      expect(boilerMatrix.gap).toBe(1);
      expect(boilerMatrix.lowest_vendor_quote.price_idr).toBe(7800000);
    });

    it('calculates Retraining Dec 31 vs Q4 Mar 31 rollover and supports Section Head verification', async () => {
      const q2Res = await request(app)
        .post('/api/compliance/retraining')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          nik: 'IKPP-4002',
          external_training_title: 'Boiler Water Chemistry Optimization',
          completion_date: '2026-05-12',
        });
      expect(q2Res.status).toBe(201);
      expect(q2Res.body.deadline_date).toBe('2026-12-31');
      expect(q2Res.body.is_q4_rollover).toBe(false);

      const q4Res = await request(app)
        .post('/api/compliance/retraining')
        .set('Authorization', `Bearer ${superadminToken}`)
        .send({
          nik: 'IKPP-4003',
          external_training_title: 'DCS Honeywell Experion Advanced Tuning',
          completion_date: '2026-10-01',
        });
      expect(q4Res.status).toBe(201);
      expect(q4Res.body.deadline_date).toBe('2027-03-31');
      expect(q4Res.body.is_q4_rollover).toBe(true);

      const verifyRes = await request(app)
        .patch(`/api/compliance/retraining/${q4Res.body.id}/verify`)
        .set('Authorization', `Bearer ${kaSeksiToken}`)
        .send({ slide_url: 'https://intranet.ikpp.local/slides/dcs-tuning.pdf' });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.status).toBe('VERIFIED');
      expect(verifyRes.body.verified_by_nik).toBe('IKPP-3001');
    });

    it('flags Service Bond OFFBOARDING_ALERT for resigned employee before bond_end', async () => {
      const res = await request(app)
        .get('/api/compliance/service-bonds')
        .set('Authorization', `Bearer ${superadminToken}`);
      expect(res.status).toBe(200);

      const resignedBond = res.body.service_bonds.find(
        (b: { nik: string }) => b.nik === 'IKPP-4009'
      );
      expect(resignedBond).toBeDefined();
      expect(resignedBond.alert_flag).toBe('OFFBOARDING_ALERT');

      const activeBond = res.body.service_bonds.find(
        (b: { nik: string }) => b.nik === 'IKPP-4001'
      );
      expect(activeBond).toBeDefined();
      expect(activeBond.alert_flag).toBeNull();
    });

    it('protects n8n webhook digest with X-N8N-API-Key and returns all 5 digest sections', async () => {
      const unauth = await request(app).get('/api/webhooks/n8n/digests');
      expect(unauth.status).toBe(401);

      const wrongKey = await request(app)
        .get('/api/webhooks/n8n/digests')
        .set('X-N8N-API-Key', 'wrong-key');
      expect(wrongKey.status).toBe(401);

      const ok = await request(app)
        .get('/api/webhooks/n8n/digests')
        .set('X-N8N-API-Key', 'test-n8n-secret');
      expect(ok.status).toBe(200);
      expect(ok.body.ratt_reminders).toBeDefined();
      expect(ok.body.l3_due.length).toBeGreaterThanOrEqual(1); // RATT-2026-002 completed 65d ago
      expect(ok.body.retraining_21d.length).toBeGreaterThanOrEqual(1);
      expect(ok.body.cert_expiry.length).toBeGreaterThanOrEqual(1);
      expect(ok.body.service_bond_alerts.length).toBeGreaterThanOrEqual(1);
    });
  });
});
