import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, assertCloseTo } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 2 — Evaluation L2/L3 & TEI Rating Boundaries (T2-11..T2-13)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t203');
  const emps = buildMillEmployees(tag);

  // Extra operators to test all 6 exact TEI boundary points cleanly
  const boundaryOps = [1, 2, 3, 4, 5, 6].map((i) => ({
    nik: `TEI-OP${i}-${tag.toUpperCase()}`,
    full_name: `Operator TEI Boundary ${i}`,
    department: 'Production',
    section: 'PM-1',
    position: 'Operator',
    shift_group: 'Shift A',
    superior_nik: emps.kaSeksiPm1.nik,
    email: `tei.op${i}.${tag}@ikpp.co.id`,
    rfid_uid: `RFID-TEI${i}-${tag.toUpperCase()}`,
    employment_status: 'ACTIVE',
  }));

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.kaSeksiPm1,
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftB,
      ...boundaryOps,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T2-11 & T2-12: L2 69 -> REMEDIAL vs 70 -> PASS, and L3 rejected when is_l3_required=false', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `NOL3-${tag.toUpperCase()}`,
      training_title: 'Briefing Non-L3 Session',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room D',
      catering_pax: 10,
      is_l3_required: false,
    });
    const eventId = unwrapItem(evRes.body).id;

    const enrA = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' })).body);
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' });

    const startData = unwrapItem((await admin.client.post(`/api/events/${eventId}/start`, {})).body);
    await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftA.rfid_uid });
    await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftB.rfid_uid });
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Boundary 69 => REMEDIAL
    const exit69 = await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftA.nik,
      l1_scores: [4, 4, 4, 4, 4], // 80
      l2_post_score: 69,
    });
    assert.ok(exit69.status === 200 || exit69.status === 201);
    const rec69 = unwrapItem(exit69.body);
    assert.equal(rec69.l2_result, 'REMEDIAL', 'L2 score 69 must be REMEDIAL');
    assertCloseTo(rec69.tei_provisional, 0.30 * 80 + 0.70 * 69, 0.01);

    // Boundary 70 => PASS
    const exit70 = await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftB.nik,
      l1_scores: [4, 4, 4, 4, 4], // 80
      l2_post_score: 70,
    });
    assert.ok(exit70.status === 200 || exit70.status === 201);
    const rec70 = unwrapItem(exit70.body);
    assert.equal(rec70.l2_result, 'PASS', 'L2 score 70 must be PASS');
    assertCloseTo(rec70.tei_provisional, 0.30 * 80 + 0.70 * 70, 0.01);

    // T2-12: L3 submitted on is_l3_required=false event must be rejected (400 or 403)
    const l3Reject = await admin.client.post('/api/evaluations/l3', {
      enrollment_id: enrA.id,
      scores: [4, 4, 4, 4],
      notes: 'Should be rejected because is_l3_required=false',
    });
    assert.ok(
      l3Reject.status === 400 || l3Reject.status === 403,
      `L3 on is_l3_required=false event must return 400/403, got ${l3Reject.status}: ${l3Reject.rawText}`
    );
  });

  it('T2-13: Verifies exact TEI_final formula and all 4 rating band boundaries (85, 84, 70, 69, 60, 59)', async () => {
    const evRes = await admin.client.post('/api/events', {
      event_code: `TEIB-${tag.toUpperCase()}`,
      training_title: 'TEI Rating Boundaries Verification',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room E',
      catering_pax: 10,
      is_l3_required: true,
    });
    const eventId = unwrapItem(evRes.body).id;

    // Cases designed so 0.20*L1 + 0.40*L2 + 0.40*L3 hits exact integer boundaries:
    // L1=[5,5,5,5,5] => 100 (0.20*100 = 20); L3=[5,5,5,5] => 100 (0.40*100 = 40); L2 varies:
    //   20 + 0.40*L2 + 40 = 60 + 0.40*L2
    // Better: use L1=80 (0.20*80=16), L3=80 (0.40*80=32) => base=48 + 0.40*L2, or choose exact triples:
    const cases = [
      // 0.20*100 + 0.40*82.5 + 0.40*80 = 20 + 33 + 32 = 85 -> OPTIMAL
      { op: boundaryOps[0], l1: [5, 5, 5, 5, 5], l2: 82.5, l3: [4, 4, 4, 4], expectedTei: 85, expectedRating: 'OPTIMAL' },
      // 0.20*80 + 0.40*80 + 0.40*90 = 16 + 32 + 36 = 84 -> EFFECTIVE
      { op: boundaryOps[1], l1: [4, 4, 4, 4, 4], l2: 80, l3: [5, 5, 4, 4], expectedTei: 84, expectedRating: 'EFFECTIVE' },
      // 0.20*70 (not possible via 5 ints) -> L1=[4,4,4,4,4]=80 (16), L2=75 (30), L3=[3,3,3,3]=60 (24) => 16+30+24 = 70 -> EFFECTIVE
      { op: boundaryOps[2], l1: [4, 4, 4, 4, 4], l2: 75, l3: [3, 3, 3, 3], expectedTei: 70, expectedRating: 'EFFECTIVE' },
      // L1=[4,4,4,4,4]=80 (16), L2=72.5 (29), L3=[3,3,3,3]=60 (24) => 69 -> FAIR
      { op: boundaryOps[3], l1: [4, 4, 4, 4, 4], l2: 72.5, l3: [3, 3, 3, 3], expectedTei: 69, expectedRating: 'FAIR' },
      // L1=[3,3,3,3,3]=60 (12), L2=60 (24), L3=[3,3,3,3]=60 (24) => 60 -> FAIR
      { op: boundaryOps[4], l1: [3, 3, 3, 3, 3], l2: 60, l3: [3, 3, 3, 3], expectedTei: 60, expectedRating: 'FAIR' },
      // L1=[3,3,3,3,3]=60 (12), L2=57.5 (23), L3=[3,3,3,3]=60 (24) => 59 -> INEFFECTIVE
      { op: boundaryOps[5], l1: [3, 3, 3, 3, 3], l2: 57.5, l3: [3, 3, 3, 3], expectedTei: 59, expectedRating: 'INEFFECTIVE' },
    ];

    const enrollmentIds = [];
    for (const c of cases) {
      const enr = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: c.op.nik, role_type: 'primary' })).body);
      enrollmentIds.push(enr.id);
    }

    const startData = unwrapItem((await admin.client.post(`/api/events/${eventId}/start`, {})).body);

    for (const c of cases) {
      await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: c.op.rfid_uid });
    }
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const exitRes = await client.post('/api/public/exit-eval', {
        event_id: eventId,
        token: startData.exit_token,
        nik: c.op.nik,
        l1_scores: c.l1,
        l2_post_score: c.l2,
      });
      assert.ok(exitRes.status === 200 || exitRes.status === 201, `Exit eval failed for case ${i}: ${exitRes.rawText}`);

      const l3Res = await admin.client.post('/api/evaluations/l3', {
        enrollment_id: enrollmentIds[i],
        scores: c.l3,
        notes: `Boundary test TEI=${c.expectedTei}`,
      });
      assert.ok(l3Res.status === 200 || l3Res.status === 201, `L3 failed for case ${i}: ${l3Res.rawText}`);
      const l3Rec = unwrapItem(l3Res.body);
      assertCloseTo(l3Rec.tei_final, c.expectedTei, 0.01, `TEI_final for case ${i}`);
      const rating = l3Rec.rating || l3Rec.tei_rating;
      assert.equal(rating, c.expectedRating, `Expected rating ${c.expectedRating} for TEI ${c.expectedTei}, got ${rating}`);
    }
  });
});
