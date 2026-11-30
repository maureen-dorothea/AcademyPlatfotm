import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, assertCloseTo } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F11: 60-Day L3 Supervisor Evaluation & Dual-State TEI Engine', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t107');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.kaSeksiPm1,
      emps.instructor1,
      emps.opShiftA,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Computes score_l3_behavior, tei_final = 0.20*L1 + 0.40*L2 + 0.40*L3, and EFFECTIVE rating band', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `L3-${tag.toUpperCase()}`,
      training_title: 'Keselamatan Operasi Digester Pulp',
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Pressure Vessel Safety',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room C',
      catering_pax: 10,
      is_l3_required: true,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    const eventId = unwrapItem(evRes.body).id;

    const enrRes = await admin.client.post(`/api/events/${eventId}/enrollments`, {
      nik: emps.opShiftA.nik,
      role_type: 'primary',
    });
    assert.ok(enrRes.status === 200 || enrRes.status === 201);
    const enrollmentId = unwrapItem(enrRes.body).id;

    const startRes = await admin.client.post(`/api/events/${eventId}/start`, {});
    assert.equal(startRes.status, 200);
    const { exit_token: exitToken } = unwrapItem(startRes.body);

    const rfidRes = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, {
      rfid_uid: emps.opShiftA.rfid_uid,
    });
    assert.ok(rfidRes.status === 200 || rfidRes.status === 201);

    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Exit QR: L1 = [4,4,4,4,4] => 80; L2 = 80 => TEI_prov = 0.30*80 + 0.70*80 = 80.0
    const exitRes = await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: exitToken,
      nik: emps.opShiftA.nik,
      l1_scores: [4, 4, 4, 4, 4],
      l2_post_score: 80,
    });
    assert.ok(exitRes.status === 200 || exitRes.status === 201, `Exit eval failed: ${exitRes.rawText}`);
    const exitRec = unwrapItem(exitRes.body);
    assertCloseTo(exitRec.score_l1_reaction, 80, 0.01);
    assertCloseTo(exitRec.tei_provisional, 80, 0.01);

    // H+60 L3: scores [5,5,4,4] => sum=18 => 18/20 * 100 = 90
    // TEI_final = 0.20*80 + 0.40*80 + 0.40*90 = 16 + 32 + 36 = 84.0 => EFFECTIVE
    const l3Res = await admin.client.post('/api/evaluations/l3', {
      enrollment_id: enrollmentId,
      scores: [5, 5, 4, 4],
      notes: 'Operator konsisten menerapkan SOP LOTO di lapangan selama 60 hari.',
    });
    assert.ok(l3Res.status === 200 || l3Res.status === 201, `L3 evaluation failed: ${l3Res.rawText}`);
    const l3Rec = unwrapItem(l3Res.body);
    assertCloseTo(l3Rec.score_l3_behavior, 90, 0.01, 'score_l3_behavior');
    assertCloseTo(l3Rec.tei_final, 84.0, 0.01, 'tei_final');
    const rating = l3Rec.rating || l3Rec.tei_rating;
    assert.equal(rating, 'EFFECTIVE', `Expected rating EFFECTIVE for TEI 84.0, got ${rating}`);
  });
});
