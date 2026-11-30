import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 1 — F14, F15 & F16: Cert Matrix, Retraining Tracker & Service Bonds (Ikatan Dinas)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t110');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.kaSeksiBoiler,
      emps.opBoiler1,
      emps.opBoiler2,
      emps.opShiftA,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T1-F14: Creates statutory certification with vendor quotes and computes JML-aware gap, alert tier, and lowest quote', async () => {
    const certName = `SIO Boiler Kelas 1 (${tag.toUpperCase()})`;
    const expiryIn25Days = isoDateOffset(25); // H-30 tier

    const createRes = await admin.client.post('/api/compliance/certifications', {
      cert_name: certName,
      regulator: 'Kemnaker',
      section: 'Boiler',
      required_qty: 3,
      holder_nik: emps.opBoiler1.nik,
      nik: emps.opBoiler1.nik,
      expiry_date: expiryIn25Days,
      vendor_quotes: [
        { vendor_name: 'PT PJK3 Prima', quote_idr: 8500000 },
        { vendor_name: 'PT PJK3 Hemat', quote_idr: 6200000 },
        { vendor_name: 'PT PJK3 Mandiri', quote_idr: 7400000 },
      ],
    });
    assert.ok(createRes.status === 200 || createRes.status === 201, `Create cert failed: ${createRes.rawText}`);

    const listRes = await admin.client.get('/api/compliance/certifications');
    assert.equal(listRes.status, 200);
    const certs = unwrapList(listRes.body);
    const matched = certs.find((c) => c.cert_name === certName || c.holder_nik === emps.opBoiler1.nik || c.nik === emps.opBoiler1.nik);
    assert.ok(matched, `Created certification not found in GET /api/compliance/certifications: ${listRes.rawText}`);

    const activeHolders = Number(matched.active_employed_holders ?? matched.active_holders ?? 1);
    const gap = Number(matched.gap);
    assert.equal(gap, Number(matched.required_qty) - activeHolders, 'gap must equal required_qty - active_employed_holders');
    assert.equal(matched.alert_tier, 'H-30', `Expected alert_tier H-30 for +25 days expiry, got ${matched.alert_tier}`);

    const lowestPrice =
      matched.lowest_vendor_quote?.quote_idr ??
      matched.lowest_quote_idr ??
      matched.lowest_quote?.quote_idr ??
      matched.lowest_quote?.price_idr;
    if (lowestPrice !== undefined) {
      assert.equal(Number(lowestPrice), 6200000, `Expected lowest vendor quote 6200000, got ${lowestPrice}`);
    }
  });

  it('T1-F15: Creates May Retraining obligation (deadline Dec 31) and verifies via Section Head', async () => {
    const createRes = await admin.client.post('/api/compliance/retraining', {
      nik: emps.opShiftA.nik,
      training_title: `External DCS Automation (${tag})`,
      completion_date: '2026-05-20',
      slide_url: 'https://intranet.ikpp.local/slides/dcs-2026.pdf',
    });
    assert.ok(createRes.status === 200 || createRes.status === 201, `Create retraining failed: ${createRes.rawText}`);
    const item = unwrapItem(createRes.body);
    assert.ok(String(item.deadline_date || '').startsWith('2026-12-31'), `Expected 2026-12-31 deadline, got ${item.deadline_date}`);

    const verifyRes = await admin.client.patch(`/api/compliance/retraining/${item.id}/verify`, {
      notes: 'Materi knowledge sharing telah dipresentasikan ke tim shift.',
    });
    assert.equal(verifyRes.status, 200, `Verify retraining failed: ${verifyRes.rawText}`);
    const verified = unwrapItem(verifyRes.body);
    assert.ok(
      verified.verified === true ||
      verified.is_verified === true ||
      String(verified.status || '').toUpperCase().includes('VERIF') ||
      String(verified.status || '').toUpperCase().includes('COMPLET'),
      `Expected verified status after PATCH verify, got ${JSON.stringify(verified)}`
    );
  });

  it('T1-F16: Creates active Service Bond (Ikatan Dinas) for active employee without OFFBOARDING_ALERT', async () => {
    const createRes = await admin.client.post('/api/compliance/service-bonds', {
      nik: emps.opBoiler2.nik,
      training_title: `Sertifikasi Ahli K3 Pesawat Uap (${tag})`,
      bond_start: isoDateOffset(-30),
      bond_end: isoDateOffset(700),
      bond_amount_idr: 18000000,
    });
    assert.ok(createRes.status === 200 || createRes.status === 201, `Create service bond failed: ${createRes.rawText}`);

    const listRes = await admin.client.get('/api/compliance/service-bonds');
    assert.equal(listRes.status, 200);
    const bonds = unwrapList(listRes.body);
    const matched = bonds.find((b) => b.nik === emps.opBoiler2.nik);
    assert.ok(matched, 'Created service bond not returned by GET /api/compliance/service-bonds');
    assert.notEqual(matched.status, 'OFFBOARDING_ALERT', 'Active employee must not trigger OFFBOARDING_ALERT');
    const amount = Number(matched.bond_amount_idr ?? matched.cost_idr);
    assert.equal(amount, 18000000);
  });
});
