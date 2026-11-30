import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, assertCloseTo } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F9 & F10: Split Start Check-In (RFID & Min-10 QR) + Split Exit QR (L1 + L2)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t106');
  const emps = buildMillEmployees(tag);

  let eventId;
  let startedAt;
  let checkinToken;
  let exitToken;

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftB,
    ]);
    assert.equal(imp.status, 200);

    const evRes = await admin.client.post('/api/events', {
      event_code: `CHK-${tag.toUpperCase()}`,
      training_title: 'Prosedur Lockout Tagout (LOTO) PM-1',
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Zero Accident LOTO',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Hall PM-1',
      catering_pax: 15,
      is_l3_required: true,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    eventId = unwrapItem(evRes.body).id;

    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' });
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' });

    const startRes = await admin.client.post(`/api/events/${eventId}/start`, {});
    assert.equal(startRes.status, 200);
    const startData = unwrapItem(startRes.body);
    startedAt = startData.started_at;
    checkinToken = startData.checkin_token;
    exitToken = startData.exit_token;
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T1-F9: RFID tap marks PRESENT/RFID_TAP and accountless Min-10 QR marks PRESENT/QR_SCAN without L1', async () => {
    // Learner A via RFID Tap (Coordinator auth)
    const rfidRes = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, {
      rfid_uid: emps.opShiftA.rfid_uid,
    });
    assert.ok(rfidRes.status === 200 || rfidRes.status === 201, `RFID check-in failed: ${rfidRes.rawText}`);
    const rfidRec = unwrapItem(rfidRes.body);
    assert.equal(rfidRec.attendance_status, 'PRESENT');
    assert.equal(rfidRec.checkin_method, 'RFID_TAP');

    // Learner B via accountless Min-10 QR at started_at + 11 min (NO Authorization header)
    const after11Min = new Date(Date.parse(startedAt) + 11 * 60 * 1000).toISOString();
    const qrRes = await client.post(
      '/api/public/checkin',
      {
        event_id: eventId,
        token: checkinToken,
        nik: emps.opShiftB.nik,
      },
      { testClock: after11Min }
    );
    assert.ok(qrRes.status === 200 || qrRes.status === 201, `Min-10 QR check-in failed: ${qrRes.rawText}`);
    const qrRec = unwrapItem(qrRes.body);
    assert.equal(qrRec.attendance_status, 'PRESENT');
    assert.equal(qrRec.checkin_method, 'QR_SCAN');
    assert.ok(qrRec.score_l1_reaction === undefined || qrRec.score_l1_reaction === null, 'Start check-in must NOT collect L1');
  });

  it('T1-F10: Accountless Exit QR works identically for RFID and QR attendees, computing L1, L2 PASS, and TEI_provisional', async () => {
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // L1 = [4,5,4,5,4] => sum=22 => 22/25 * 100 = 88; L2 = 80 => PASS; TEI_prov = 0.30*88 + 0.70*80 = 26.4 + 56 = 82.4
    for (const emp of [emps.opShiftA, emps.opShiftB]) {
      const exitRes = await client.post('/api/public/exit-eval', {
        event_id: eventId,
        token: exitToken,
        nik: emp.nik,
        l1_scores: [4, 5, 4, 5, 4],
        l2_post_score: 80,
        l2_pre_score: 55,
      });
      assert.ok(exitRes.status === 200 || exitRes.status === 201, `Exit QR failed for ${emp.nik}: ${exitRes.rawText}`);
      const rec = unwrapItem(exitRes.body);
      assertCloseTo(rec.score_l1_reaction, 88, 0.01, `L1 score for ${emp.nik}`);
      assert.equal(rec.l2_result, 'PASS');
      assertCloseTo(rec.tei_provisional, 82.4, 0.01, `TEI_provisional for ${emp.nik}`);
    }
  });
});
