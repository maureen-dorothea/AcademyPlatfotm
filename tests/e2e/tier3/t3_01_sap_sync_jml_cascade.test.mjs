import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';
import { buildEmployeesCsv } from '../helpers/xlsx.mjs';

describe('Tier 3 — T3-01: SAP CSV Sync (RESIGNED) -> Cert Matrix Gap + Service Bond OFFBOARDING_ALERT + n8n Digest', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t301');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Cascades SAP CSV resignation across Cert Matrix, Service Bonds, and n8n Digests', async () => {
    // 1. Initial CSV import with active employee
    const csvActive = buildEmployeesCsv([emps.opBoiler1]);
    const fd1 = new FormData();
    fd1.append('file', new Blob([csvActive], { type: 'text/csv' }), 'sap_active.csv');
    const imp1 = await admin.client.postForm('/api/employees/import', fd1);
    assert.equal(imp1.status, 200, `Initial CSV import failed: ${imp1.rawText}`);

    // 2. Create SIO Boiler cert (required_qty = 1, active holder = 1 => gap = 0) and active Service Bond
    const certName = `SIO Boiler JML Cascade (${tag.toUpperCase()})`;
    const certRes = await admin.client.post('/api/compliance/certifications', {
      cert_name: certName,
      regulator: 'Kemnaker',
      section: 'Boiler',
      required_qty: 1,
      holder_nik: emps.opBoiler1.nik,
      nik: emps.opBoiler1.nik,
      expiry_date: isoDateOffset(45), // H-60
      vendor_quotes: [{ vendor_name: 'PT PJK3 Jaya', quote_idr: 5500000 }],
    });
    assert.ok(certRes.status === 200 || certRes.status === 201);

    const bondRes = await admin.client.post('/api/compliance/service-bonds', {
      nik: emps.opBoiler1.nik,
      training_title: `Ikatan Dinas SIO Boiler (${tag})`,
      bond_start: isoDateOffset(-90),
      bond_end: isoDateOffset(500),
      bond_amount_idr: 25000000,
    });
    assert.ok(bondRes.status === 200 || bondRes.status === 201);

    // Confirm baseline: gap === 0 and bond not OFFBOARDING_ALERT
    const certsBefore = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const certBefore = certsBefore.find((c) => c.cert_name === certName);
    assert.ok(certBefore, 'Baseline cert not found');
    assert.equal(Number(certBefore.gap), 0, `Expected baseline gap 0, got ${certBefore.gap}`);

    const bondsBefore = unwrapList((await admin.client.get('/api/compliance/service-bonds')).body);
    const bondBefore = bondsBefore.find((b) => b.nik === emps.opBoiler1.nik);
    assert.ok(bondBefore && bondBefore.status !== 'OFFBOARDING_ALERT');

    // 3. Re-import same NIK via CSV with employment_status=RESIGNED
    const csvResigned = buildEmployeesCsv([{ ...emps.opBoiler1, employment_status: 'RESIGNED' }]);
    const fd2 = new FormData();
    fd2.append('file', new Blob([csvResigned], { type: 'text/csv' }), 'sap_resigned.csv');
    const imp2 = await admin.client.postForm('/api/employees/import', fd2);
    assert.equal(imp2.status, 200, `Resignation CSV import failed: ${imp2.rawText}`);

    // 4. Verify Cert Matrix gap increased to 1
    const certsAfter = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const certAfter = certsAfter.find((c) => c.cert_name === certName);
    assert.equal(Number(certAfter.gap), 1, `Expected gap 1 after resignation, got ${certAfter.gap}`);

    // 5. Verify Service Bond flipped to OFFBOARDING_ALERT
    const bondsAfter = unwrapList((await admin.client.get('/api/compliance/service-bonds')).body);
    const bondAfter = bondsAfter.find((b) => b.nik === emps.opBoiler1.nik);
    assert.equal(bondAfter.status, 'OFFBOARDING_ALERT');

    // 6. Verify n8n digest endpoint surfaces the alert
    const digestRes = await client.withN8nKey(server.n8nApiKey).get('/api/webhooks/n8n/digests');
    assert.equal(digestRes.status, 200);
    const digestStr = JSON.stringify(digestRes.body);
    assert.ok(
      digestStr.includes(emps.opBoiler1.nik) || digestStr.includes('OFFBOARDING_ALERT'),
      `Expected n8n digest to surface offboarding alert for ${emps.opBoiler1.nik}: ${digestStr.slice(0, 500)}`
    );
  });
});
