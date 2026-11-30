import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, assertCloseTo } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 3 — T3-02: Start -> RFID + Min-10 QR -> Exit QR -> Provisional TEI -> H+60 L3 -> Final TEI', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t302');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    await admin.client.post('/api/employees/import', [
      emps.kaSeksiPm1,
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftB,
    ]);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Produces identical Provisional TEI for RFID and QR attendees, then transitions only evaluated learner to Final TEI after L3', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `DUAL-${tag.toUpperCase()}`,
      training_title: 'Dual-State TEI Lifecycle Verification',
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Quality Defect Reduction',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room TEI',
      catering_pax: 10,
      is_l3_required: true,
    });
    const eventId = unwrapItem(evRes.body).id;

    const enrA = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' })).body);
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' });

    // Start event
    const startData = unwrapItem((await admin.client.post(`/api/events/${eventId}/start`, {})).body);
    const after11Min = new Date(Date.parse(startData.started_at) + 11 * 60 * 1000).toISOString();

    // Learner 1: RFID tap
    const rfid = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftA.rfid_uid });
    assert.ok(rfid.status === 200 || rfid.status === 201);
    assert.equal(unwrapItem(rfid.body).checkin_method, 'RFID_TAP');

    // Learner 2: Accountless Min-10 QR
    const qr = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: startData.checkin_token, nik: emps.opShiftB.nik },
      { testClock: after11Min }
    );
    assert.ok(qr.status === 200 || qr.status === 201);
    assert.equal(unwrapItem(qr.body).checkin_method, 'QR_SCAN');

    // Complete event
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Both submit identical Exit QR scores: L1=[4,5,4,4,3] => sum=20 => 80; L2=90 => TEI_prov = 0.30*80 + 0.70*90 = 24 + 63 = 87.0
    const exitA = unwrapItem((await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftA.nik,
      l1_scores: [4, 5, 4, 4, 3],
      l2_post_score: 90,
    })).body);

    const exitB = unwrapItem((await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftB.nik,
      l1_scores: [4, 5, 4, 4, 3],
      l2_post_score: 90,
    })).body);

    assertCloseTo(exitA.tei_provisional, 87.0, 0.01, 'Learner A TEI_provisional');
    assertCloseTo(exitB.tei_provisional, 87.0, 0.01, 'Learner B TEI_provisional');

    // Submit H+60 L3 for Learner A ONLY: scores [5,5,5,4] => 19/20*100 = 95
    // TEI_final = 0.20*80 + 0.40*90 + 0.40*95 = 16 + 36 + 38 = 90.0 -> OPTIMAL
    const l3Res = await admin.client.post('/api/evaluations/l3', {
      enrollment_id: enrA.id,
      scores: [5, 5, 5, 4],
      notes: 'Penerapan sangat baik di lini produksi.',
    });
    assert.ok(l3Res.status === 200 || l3Res.status === 201, `L3 submission failed: ${l3Res.rawText}`);
    const l3Rec = unwrapItem(l3Res.body);
    assertCloseTo(l3Rec.score_l3_behavior, 95, 0.01);
    assertCloseTo(l3Rec.tei_final, 90.0, 0.01);
    assert.equal(l3Rec.rating || l3Rec.tei_rating, 'OPTIMAL');

    // Verify event detail / enrollments show Learner A has tei_final while Learner B retains provisional only
    const evDetail = unwrapItem((await admin.client.get(`/api/events/${eventId}`)).body);
    if (Array.isArray(evDetail.enrollments)) {
      const recA = evDetail.enrollments.find((e) => e.nik === emps.opShiftA.nik);
      const recB = evDetail.enrollments.find((e) => e.nik === emps.opShiftB.nik);
      if (recA) assertCloseTo(recA.tei_final, 90.0, 0.01);
      if (recB) {
        assertCloseTo(recB.tei_provisional, 87.0, 0.01);
        assert.ok(recB.tei_final === null || recB.tei_final === undefined, 'Learner B without L3 must retain provisional only');
      }
    }
  });
});
