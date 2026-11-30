import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, createUserAndLogin, uniqueTag } from '../helpers/fixtures.mjs';
import { buildEmployeesCsv } from '../helpers/xlsx.mjs';

describe('Tier 4 — Scenario C: External Training -> Q4 Retraining Rollover + Ikatan Dinas + Mid-Bond Resignation', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t403');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [emps.kaSeksiPm1, emps.opShiftA]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Executes Q4 Retraining rollover, Section Head verification, 2-year Ikatan Dinas, and resignation OFFBOARDING_ALERT cascade', async () => {
    const kaSeksiUser = await createUserAndLogin(admin.client, client, {
      nik: emps.kaSeksiPm1.nik,
      full_name: emps.kaSeksiPm1.full_name,
      role: 'ka_seksi',
      section: 'PM-1',
      must_change_password: false,
    });

    // 1 & 2. External training completed 2026-10-15 (Q4) -> Retraining deadline auto-rolls to 2027-03-31
    const retRes = await admin.client.post('/api/compliance/retraining', {
      nik: emps.opShiftA.nik,
      training_title: `Advanced Reliability Engineering External (${tag})`,
      completion_date: '2026-10-15',
      slide_url: 'https://intranet.ikpp.local/slides/reliability-2026.pdf',
    });
    assert.ok(retRes.status === 200 || retRes.status === 201, `Create retraining failed: ${retRes.rawText}`);
    const retItem = unwrapItem(retRes.body);
    assert.ok(
      String(retItem.deadline_date || '').startsWith('2027-03-31'),
      `Expected Q4 rollover deadline 2027-03-31, got ${retItem.deadline_date}`
    );

    // 3. Section Head verifies knowledge sharing
    const verRes = await kaSeksiUser.client.patch(`/api/compliance/retraining/${retItem.id}/verify`, {
      notes: 'Telah dipresentasikan pada forum sharing sesi pagi PM-1.',
    });
    assert.equal(verRes.status, 200, `Section Head verify failed: ${verRes.rawText}`);

    // 4. Register 2-year Ikatan Dinas Service Bond (2026-10-15 to 2028-10-15, Rp 25,000,000)
    const bondRes = await admin.client.post('/api/compliance/service-bonds', {
      nik: emps.opShiftA.nik,
      training_title: `Advanced Reliability Engineering External (${tag})`,
      bond_start: '2026-10-15',
      bond_end: '2028-10-15',
      bond_amount_idr: 25000000,
    });
    assert.ok(bondRes.status === 200 || bondRes.status === 201, `Create bond failed: ${bondRes.rawText}`);

    // 5. SAP HR CSV sync updates employee employment_status to RESIGNED mid-bond
    const csvResigned = buildEmployeesCsv([{ ...emps.opShiftA, employment_status: 'RESIGNED' }]);
    const fd = new FormData();
    fd.append('file', new Blob([csvResigned], { type: 'text/csv' }), 'sap_resignation.csv');
    const syncRes = await admin.client.postForm('/api/employees/import', fd);
    assert.equal(syncRes.status, 200);

    // 6. Verify Service Bond flips to OFFBOARDING_ALERT and n8n digest surfaces it
    const bonds = unwrapList((await admin.client.get('/api/compliance/service-bonds')).body);
    const bond = bonds.find((b) => b.nik === emps.opShiftA.nik);
    assert.ok(bond, 'Service bond missing');
    assert.equal(bond.status, 'OFFBOARDING_ALERT');
    assert.equal(Number(bond.bond_amount_idr ?? bond.cost_idr), 25000000);

    const digestRes = await client.withN8nKey(server.n8nApiKey).get('/api/webhooks/n8n/digests');
    assert.equal(digestRes.status, 200);
    const digestText = JSON.stringify(digestRes.body);
    assert.ok(
      digestText.includes(emps.opShiftA.nik) || digestText.includes('OFFBOARDING_ALERT'),
      'Expected n8n digest to surface mid-bond resignation alert'
    );
  });
});
