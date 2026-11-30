import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, createUserAndLogin, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 2 — Auth, RBAC, Delegation & n8n API Key Boundaries (T2-01..T2-04)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t201');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    await admin.client.post('/api/employees/import', [
      emps.instructor1,
      emps.opShiftA,
      emps.opBoiler1,
    ]);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T2-01: User with must_change_password=true is blocked (403 PASSWORD_CHANGE_REQUIRED) until password is changed', async () => {
    const initialPw = 'MustChange123!';
    const newPw = 'ChangedSecure456!';
    const nik = `MCP-${tag.toUpperCase()}`;

    const userSession = await createUserAndLogin(
      admin.client,
      client,
      {
        nik,
        full_name: `Forced PW User ${tag}`,
        role: 'seksi_admin',
        section: 'PM-1',
        password: initialPw,
        must_change_password: true,
      },
      { completePasswordChange: false }
    );

    const blockedEvents = await userSession.client.get('/api/events');
    assert.equal(blockedEvents.status, 403, `Expected 403 PASSWORD_CHANGE_REQUIRED on /api/events, got ${blockedEvents.status}`);
    assert.equal(blockedEvents.body?.error, 'PASSWORD_CHANGE_REQUIRED');

    const blockedEmps = await userSession.client.get('/api/employees');
    assert.equal(blockedEmps.status, 403, `Expected 403 PASSWORD_CHANGE_REQUIRED on /api/employees, got ${blockedEmps.status}`);
    assert.equal(blockedEmps.body?.error, 'PASSWORD_CHANGE_REQUIRED');

    // Change password and verify access succeeds
    const chgRes = await userSession.client.post('/api/auth/change-password', {
      current_password: initialPw,
      new_password: newPw,
    });
    assert.equal(chgRes.status, 200);

    const relogin = await client.post('/api/auth/login', { nik, password: newPw });
    assert.equal(relogin.status, 200);
    const unlockedClient = client.withAuth(relogin.body.token);

    const okEvents = await unlockedClient.get('/api/events');
    assert.equal(okEvents.status, 200);
  });

  it('T2-02: Section-scoped RBAC blocks seksi_admin (PM-1) from viewing/mutating Boiler events (403)', async () => {
    const pm1Admin = await createUserAndLogin(admin.client, client, {
      nik: `RBAC-PM1-${tag.toUpperCase()}`,
      full_name: 'Admin PM-1',
      role: 'seksi_admin',
      section: 'PM-1',
      must_change_password: false,
    });

    // Create Boiler event and PM-1 event as superadmin
    const boilerEvRes = await admin.client.post('/api/events', {
      event_code: `BLR-${tag.toUpperCase()}`,
      training_title: 'Boiler High Pressure Safety',
      category: 'INTERNAL',
      target_section: 'Boiler',
      planned_date: isoDateOffset(3),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Boiler Room',
      catering_pax: 8,
      is_l3_required: false,
    });
    assert.ok(boilerEvRes.status === 200 || boilerEvRes.status === 201);
    const boilerEventId = unwrapItem(boilerEvRes.body).id;

    const pm1EvRes = await admin.client.post('/api/events', {
      event_code: `PM1-${tag.toUpperCase()}`,
      training_title: 'PM-1 Winder Safety',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(3),
      instructor_nik: emps.instructor1.nik,
      room_name: 'PM-1 Room',
      catering_pax: 8,
      is_l3_required: false,
    });
    assert.ok(pm1EvRes.status === 200 || pm1EvRes.status === 201);
    const pm1EventId = unwrapItem(pm1EvRes.body).id;

    // Cross-section GET & PATCH must return 403
    const crossGet = await pm1Admin.client.get(`/api/events/${boilerEventId}`);
    assert.equal(crossGet.status, 403, `Expected 403 for cross-section GET, got ${crossGet.status}`);

    const crossPatch = await pm1Admin.client.patch(`/api/events/${boilerEventId}`, { catering_locked: true });
    assert.equal(crossPatch.status, 403, `Expected 403 for cross-section PATCH, got ${crossPatch.status}`);

    const crossEmps = await pm1Admin.client.get('/api/employees?section=Boiler');
    assert.equal(crossEmps.status, 403, `Expected 403 for cross-section employee query, got ${crossEmps.status}`);

    // Own section succeeds
    const ownGet = await pm1Admin.client.get(`/api/events/${pm1EventId}`);
    assert.equal(ownGet.status, 200);
  });

  it('T2-03: Expired delegation does NOT grant cross-section access (403)', async () => {
    const boilerAdmin = await createUserAndLogin(admin.client, client, {
      nik: `EXP-BLR-${tag.toUpperCase()}`,
      full_name: 'Expired Delegate Boiler Admin',
      role: 'seksi_admin',
      section: 'Boiler',
      must_change_password: false,
    });

    const pm1EvRes = await admin.client.post('/api/events', {
      event_code: `PM1-EXP-${tag.toUpperCase()}`,
      training_title: 'PM-1 Expired Delegation Target',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(4),
      instructor_nik: emps.instructor1.nik,
      room_name: 'PM-1 Room',
      catering_pax: 5,
      is_l3_required: false,
    });
    const pm1EventId = unwrapItem(pm1EvRes.body).id;

    // Create delegation whose valid_until is strictly in the past
    const now = Date.now();
    const delRes = await admin.client.post('/api/auth/delegations', {
      delegator_nik: admin.user.nik,
      delegate_nik: boilerAdmin.user.nik,
      section: 'PM-1',
      valid_from: new Date(now - 48 * 3600 * 1000).toISOString(),
      valid_until: new Date(now - 2 * 3600 * 1000).toISOString(),
      reason: 'Expired delegation test',
    });
    assert.ok(delRes.status === 200 || delRes.status === 201);

    const attempt = await boilerAdmin.client.patch(`/api/events/${pm1EventId}`, { catering_locked: true });
    assert.equal(attempt.status, 403, `Expired delegation must be rejected with 403, got ${attempt.status}`);
  });

  it('T2-04: Missing or invalid X-N8N-API-Key on /api/webhooks/n8n/digests returns 401', async () => {
    const missingKey = await client.get('/api/webhooks/n8n/digests');
    assert.equal(missingKey.status, 401, `Missing X-N8N-API-Key must return 401, got ${missingKey.status}`);

    const wrongKey = await client.withN8nKey('wrong-secret-key-999').get('/api/webhooks/n8n/digests');
    assert.equal(wrongKey.status, 401, `Invalid X-N8N-API-Key must return 401, got ${wrongKey.status}`);
  });
});
