import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, createUserAndLogin, isoDateOffset, SIGNATURE_PNG_DATA_URL, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 3 — T3-04: Time-Bound Delegation -> Cross-Section Event Mutation -> Approval acted_by_nik Attribution', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t304');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
    await admin.client.post('/api/employees/import', [emps.instructor1, emps.adminPm1, emps.adminBoiler]);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Grants temporary PM-1 access to Boiler admin via delegation and records acted_by_nik on approval_logs', async () => {
    const adminA = await createUserAndLogin(admin.client, client, {
      nik: emps.adminPm1.nik,
      full_name: emps.adminPm1.full_name,
      role: 'seksi_admin',
      section: 'PM-1',
      must_change_password: false,
    });

    const adminB = await createUserAndLogin(admin.client, client, {
      nik: emps.adminBoiler.nik,
      full_name: emps.adminBoiler.full_name,
      role: 'seksi_admin',
      section: 'Boiler',
      must_change_password: false,
    });

    await adminB.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL });

    // Create PM-1 event as adminA
    const evRes = await adminA.client.post('/api/events', {
      event_code: `DEL-${tag.toUpperCase()}`,
      training_title: 'Delegation Audit Attribution Training',
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(2),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room PM-1',
      catering_pax: 10,
      is_l3_required: false,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    const eventId = unwrapItem(evRes.body).id;

    // Before delegation: adminB (Boiler) is rejected (403) on PM-1 event
    const deniedBefore = await adminB.client.patch(`/api/events/${eventId}`, { catering_locked: true });
    assert.equal(deniedBefore.status, 403, `Expected 403 before delegation, got ${deniedBefore.status}`);

    // adminA delegates PM-1 to adminB
    const now = Date.now();
    const delRes = await adminA.client.post('/api/auth/delegations', {
      delegator_nik: adminA.user.nik,
      delegate_nik: adminB.user.nik,
      section: 'PM-1',
      valid_from: new Date(now - 60 * 1000).toISOString(),
      valid_until: new Date(now + 24 * 3600 * 1000).toISOString(),
      reason: 'Delegasi resmi cuti Admin Seksi PM-1',
    });
    assert.equal(delRes.status, 201, `Delegation creation failed: ${delRes.rawText}`);

    // Now adminB succeeds mutating PM-1 event
    const allowedAfter = await adminB.client.patch(`/api/events/${eventId}`, { catering_locked: true });
    assert.equal(allowedAfter.status, 200, `Delegated mutation failed: ${allowedAfter.rawText}`);

    // adminB submits approval — approval_logs MUST record acted_by_nik === adminB.user.nik
    const appRes = await adminB.client.post('/api/approvals', {
      document_type: 'DR/FM/05',
      document_ref_id: String(eventId),
      payload_snapshot: { event_id: eventId, delegated: true },
    });
    assert.ok(appRes.status === 200 || appRes.status === 201, `Delegated approval failed: ${appRes.rawText}`);
    const log = unwrapItem(appRes.body);
    assert.equal(log.acted_by_nik, adminB.user.nik, 'approval_logs must record acted_by_nik === delegate NIK');

    const fetched = unwrapList((await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${eventId}`)).body);
    assert.ok(fetched.some((a) => a.acted_by_nik === adminB.user.nik));
  });
});
