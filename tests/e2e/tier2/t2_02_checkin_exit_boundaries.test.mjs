import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 2 — Check-In & Exit QR Security/Timing Boundaries (T2-05..T2-10)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t202');
  const emps = buildMillEmployees(tag);

  let eventId;
  let startedAtMs;
  let checkinToken;
  let exitToken;

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    await admin.client.post('/api/employees/import', [
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftB,
      emps.opShiftC,
    ]);

    const evRes = await admin.client.post('/api/events', {
      event_code: `BCHK-${tag.toUpperCase()}`,
      training_title: 'Check-In Boundary Verification',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Hall B',
      catering_pax: 10,
      is_l3_required: false,
    });
    eventId = unwrapItem(evRes.body).id;

    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' });
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' });
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftC.nik, role_type: 'primary' });

    const startRes = await admin.client.post(`/api/events/${eventId}/start`, {});
    assert.equal(startRes.status, 200);
    const startData = unwrapItem(startRes.body);
    startedAtMs = Date.parse(startData.started_at);
    checkinToken = startData.checkin_token;
    exitToken = startData.exit_token;
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T2-05: Early Min-10 QR at +0m and +9m59s returns 403 QR_NOT_YET_ACTIVE with unlocks_at; +10m00s returns 200', async () => {
    const at0m = new Date(startedAtMs).toISOString();
    const res0 = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: emps.opShiftB.nik },
      { testClock: at0m }
    );
    assert.equal(res0.status, 403, `Expected 403 at +0m, got ${res0.status}: ${res0.rawText}`);
    assert.equal(res0.body?.error, 'QR_NOT_YET_ACTIVE');
    assert.ok(res0.body?.unlocks_at, '403 QR_NOT_YET_ACTIVE must include unlocks_at');

    const at9m59s = new Date(startedAtMs + 9 * 60 * 1000 + 59 * 1000).toISOString();
    const res959 = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: emps.opShiftB.nik },
      { testClock: at9m59s }
    );
    assert.equal(res959.status, 403, `Expected 403 at +9m59s, got ${res959.status}: ${res959.rawText}`);
    assert.equal(res959.body?.error, 'QR_NOT_YET_ACTIVE');

    const at10m00s = new Date(startedAtMs + 10 * 60 * 1000).toISOString();
    const res1000 = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: emps.opShiftB.nik },
      { testClock: at10m00s }
    );
    assert.ok(
      res1000.status === 200 || res1000.status === 201,
      `Expected 200/201 at exact +10m00s, got ${res1000.status}: ${res1000.rawText}`
    );
  });

  it('T2-06: Duplicate RFID tap on same event returns 409', async () => {
    const first = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, {
      rfid_uid: emps.opShiftA.rfid_uid,
    });
    assert.ok(first.status === 200 || first.status === 201);

    const dup = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, {
      rfid_uid: emps.opShiftA.rfid_uid,
    });
    assert.equal(dup.status, 409, `Duplicate RFID tap must return 409, got ${dup.status}: ${dup.rawText}`);
  });

  it('T2-07: Duplicate QR scan and cross-method (RFID -> QR) duplicate return 409', async () => {
    const after12m = new Date(startedAtMs + 12 * 60 * 1000).toISOString();

    // opShiftB already checked in via QR in T2-05
    const dupQr = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: emps.opShiftB.nik },
      { testClock: after12m }
    );
    assert.equal(dupQr.status, 409, `Duplicate QR check-in must return 409, got ${dupQr.status}`);

    // opShiftA already checked in via RFID in T2-06
    const crossDup = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: emps.opShiftA.nik },
      { testClock: after12m }
    );
    assert.equal(crossDup.status, 409, `Cross-method RFID->QR duplicate must return 409, got ${crossDup.status}`);
  });

  it('T2-08: Unknown RFID UID and unknown NIK return 404', async () => {
    const after12m = new Date(startedAtMs + 12 * 60 * 1000).toISOString();

    const unknownRfid = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, {
      rfid_uid: `NONEXISTENT-RFID-${tag}`,
    });
    assert.equal(unknownRfid.status, 404, `Unknown RFID must return 404, got ${unknownRfid.status}`);

    const unknownNik = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: checkinToken, nik: `NO-SUCH-NIK-${tag}` },
      { testClock: after12m }
    );
    assert.equal(unknownNik.status, 404, `Unknown NIK on QR check-in must return 404, got ${unknownNik.status}`);
  });

  it('T2-09: Tampered HMAC QR tokens are rejected (401 or 403)', async () => {
    const after12m = new Date(startedAtMs + 12 * 60 * 1000).toISOString();
    const tamperedCheckin = `${checkinToken.slice(0, -4)}dead`;
    const tamperedExit = `${exitToken.slice(0, -4)}beef`;

    const badCheckin = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: tamperedCheckin, nik: emps.opShiftC.nik },
      { testClock: after12m }
    );
    assert.ok(
      badCheckin.status === 401 || badCheckin.status === 403,
      `Tampered checkin token must return 401/403, got ${badCheckin.status}`
    );

    const badExit = await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: tamperedExit,
      nik: emps.opShiftA.nik,
      l1_scores: [4, 4, 4, 4, 4],
      l2_post_score: 80,
    });
    assert.ok(
      badExit.status === 401 || badExit.status === 403,
      `Tampered exit token must return 401/403, got ${badExit.status}`
    );
  });

  it('T2-10: Non-attendee (never checked in) submitting Exit QR is rejected (400 or 403)', async () => {
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // opShiftC was enrolled but never checked in
    const nonAttendeeExit = await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: exitToken,
      nik: emps.opShiftC.nik,
      l1_scores: [5, 5, 5, 5, 5],
      l2_post_score: 90,
    });
    assert.ok(
      nonAttendeeExit.status === 400 || nonAttendeeExit.status === 403,
      `Non-attendee Exit QR must return 400 or 403, got ${nonAttendeeExit.status}: ${nonAttendeeExit.rawText}`
    );
  });
});
