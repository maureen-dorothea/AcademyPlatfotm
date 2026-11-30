import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 4 — Scenario D: Statutory SIO Boiler Certification Matrix, Vendor Quotes & Resignation Gap', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t404');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.opBoiler1,
      emps.opBoiler2,
      emps.opBoiler3,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Computes H-30/H-60/H-90 tiers, lowest PJK3 vendor quote, resignation gap=1, and n8n cert expiry digest', async () => {
    const certName = `SIO Boiler Kelas 1 (${tag.toUpperCase()})`;
    const quotes = [
      { vendor_name: 'PT PJK3 Nusantara', quote_idr: 9200000 },
      { vendor_name: 'PT PJK3 Sinergi', quote_idr: 6800000 },
      { vendor_name: 'PT PJK3 Teknindo', quote_idr: 7900000 },
    ];

    const holders = [
      { emp: emps.opBoiler1, expiry: isoDateOffset(20), expectedTier: 'H-30' },
      { emp: emps.opBoiler2, expiry: isoDateOffset(45), expectedTier: 'H-60' },
      { emp: emps.opBoiler3, expiry: isoDateOffset(75), expectedTier: 'H-90' },
    ];

    for (const h of holders) {
      const res = await admin.client.post('/api/compliance/certifications', {
        cert_name: certName,
        regulator: 'Kemnaker',
        section: 'Boiler',
        required_qty: 3,
        holder_nik: h.emp.nik,
        nik: h.emp.nik,
        expiry_date: h.expiry,
        vendor_quotes: quotes,
      });
      assert.ok(res.status === 200 || res.status === 201, `Create cert failed for ${h.emp.nik}: ${res.rawText}`);
    }

    // Query Cert Matrix before resignation
    const beforeList = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const matchingBefore = beforeList.filter((c) => c.cert_name === certName);
    assert.ok(matchingBefore.length >= 1, 'Expected SIO Boiler cert entries in matrix');

    for (const h of holders) {
      const entry = matchingBefore.find((c) => (c.holder_nik || c.nik) === h.emp.nik);
      if (entry) {
        assert.equal(entry.alert_tier, h.expectedTier, `Wrong alert_tier for ${h.emp.nik}`);
      }
    }

    // Check gap === 0 when all 3 holders are ACTIVE
    const sampleBefore = matchingBefore[0];
    assert.equal(Number(sampleBefore.gap), 0, `Expected gap === 0 with 3 active holders, got ${sampleBefore.gap}`);

    const lowestPrice =
      sampleBefore.lowest_vendor_quote?.quote_idr ??
      sampleBefore.lowest_quote_idr ??
      sampleBefore.lowest_quote?.quote_idr;
    if (lowestPrice !== undefined) {
      assert.equal(Number(lowestPrice), 6800000, `Expected lowest vendor quote 6800000, got ${lowestPrice}`);
    }

    // Resign the H-90 holder (opBoiler3) via SAP HR sync -> gap must recalculate to 1
    const resignRes = await admin.client.post('/api/employees/import', [
      { ...emps.opBoiler3, employment_status: 'RESIGNED' },
    ]);
    assert.equal(resignRes.status, 200);

    const afterList = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const matchingAfter = afterList.filter((c) => c.cert_name === certName);
    assert.ok(matchingAfter.length >= 1);
    assert.equal(Number(matchingAfter[0].gap), 1, `Expected gap === 1 after resignation, got ${matchingAfter[0].gap}`);

    // Verify n8n digest picks up expiring SIO Boiler certs
    const digestRes = await client.withN8nKey(server.n8nApiKey).get('/api/webhooks/n8n/digests');
    assert.equal(digestRes.status, 200);
    const digestStr = JSON.stringify(digestRes.body);
    assert.ok(
      digestStr.includes(certName) || digestStr.includes(emps.opBoiler1.nik) || digestStr.includes('H-30'),
      'Expected n8n digest to include expiring SIO Boiler certifications'
    );
  });
});
