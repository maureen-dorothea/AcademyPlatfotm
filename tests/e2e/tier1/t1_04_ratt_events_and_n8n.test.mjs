import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, LONG_INDONESIAN_TITLE, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F7: RATT Scheduling, Tiered Cadence & n8n Digest Endpoint', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t104');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
    const imp = await admin.client.post('/api/employees/import', [emps.instructor1, emps.kaSeksiPm1]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Creates, reads, lists, and updates RATT event with pain_point_tag, is_l3_required, and catering_locked', async () => {
    const plannedDate = isoDateOffset(2); // H-2 catering lock window
    const createRes = await admin.client.post('/api/events', {
      event_code: `RATT-${tag.toUpperCase()}`,
      training_title: LONG_INDONESIAN_TITLE,
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Downtime Boiler & Paper Break',
      planned_date: plannedDate,
      instructor_nik: emps.instructor1.nik,
      room_name: 'Training Center Room A',
      catering_pax: 25,
      catering_locked: false,
      is_l3_required: true,
      status: 'PLANNED',
    });
    assert.ok(createRes.status === 200 || createRes.status === 201, `Create event failed: ${createRes.rawText}`);
    const created = unwrapItem(createRes.body);
    assert.ok(created.id !== undefined, 'Created event must return an id');
    assert.equal(created.training_title, LONG_INDONESIAN_TITLE);
    assert.equal(created.pain_point_tag, 'Downtime Boiler & Paper Break');
    assert.equal(Boolean(created.is_l3_required), true);

    // GET list
    const listRes = await admin.client.get('/api/events');
    assert.equal(listRes.status, 200);
    const events = unwrapList(listRes.body);
    assert.ok(events.some((e) => String(e.id) === String(created.id)), 'Created event missing in GET /api/events');

    // GET by id
    const getRes = await admin.client.get(`/api/events/${created.id}`);
    assert.equal(getRes.status, 200);
    const fetched = unwrapItem(getRes.body);
    assert.equal(String(fetched.id), String(created.id));

    // PATCH catering_locked & status
    const patchRes = await admin.client.patch(`/api/events/${created.id}`, {
      catering_locked: true,
      status: 'CONFIRMED',
    });
    assert.equal(patchRes.status, 200, `PATCH event failed: ${patchRes.rawText}`);
    const patched = unwrapItem(patchRes.body);
    assert.equal(Boolean(patched.catering_locked), true);
    assert.equal(patched.status, 'CONFIRMED');
  });

  it('GET /api/webhooks/n8n/digests returns 200 structured digest payload with valid X-N8N-API-Key', async () => {
    const res = await client.withN8nKey(server.n8nApiKey).get('/api/webhooks/n8n/digests');
    assert.equal(res.status, 200, `n8n digests endpoint failed: ${res.rawText}`);
    assert.ok(res.body && typeof res.body === 'object', 'n8n digest response must be a JSON object');
    assert.ok(
      Object.keys(res.body).length > 0,
      'n8n digest response must include structured digest keys'
    );
  });
});
