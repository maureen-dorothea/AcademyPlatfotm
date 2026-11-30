import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, uniqueTag } from '../helpers/fixtures.mjs';

describe('Tier 2 — ATC, Q4 Retraining Rollover, Unsigned Approval & JML Resignation Boundaries (T2-14..T2-17)', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t204');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [
      emps.opShiftA,
      emps.opShiftB,
      emps.opShiftC,
      emps.opBoiler1,
    ]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('T2-14: ATC boundaries 70/69 & 69/70 -> NOT_COMPETENT vs 70/70 -> COMPETENT, and rejects unknown NIK', async () => {
    const mod = `ATCB-${tag.toUpperCase()}`;
    const res = await admin.client.post('/api/atc/bulk', [
      { nik: emps.opShiftA.nik, module_code: mod, assessment_date: '2026-06-01', theory_score: 70, practical_score: 69 },
      { nik: emps.opShiftB.nik, module_code: mod, assessment_date: '2026-06-01', theory_score: 69, practical_score: 70 },
      { nik: emps.opShiftC.nik, module_code: mod, assessment_date: '2026-06-01', theory_score: 70, practical_score: 70 },
    ]);
    assert.ok(res.status === 200 || res.status === 201, `ATC bulk failed: ${res.rawText}`);
    const list = unwrapList(res.body);
    assert.ok(list.length >= 3, `Expected 3 ATC records returned, got ${JSON.stringify(res.body)}`);

    const rA = list.find((r) => r.nik === emps.opShiftA.nik);
    const rB = list.find((r) => r.nik === emps.opShiftB.nik);
    const rC = list.find((r) => r.nik === emps.opShiftC.nik);
    assert.equal(rA.result_flag, 'NOT_COMPETENT', '70 theory / 69 practical must be NOT_COMPETENT');
    assert.equal(rB.result_flag, 'NOT_COMPETENT', '69 theory / 70 practical must be NOT_COMPETENT');
    assert.equal(rC.result_flag, 'COMPETENT', '70 theory / 70 practical must be COMPETENT');

    // Unknown NIK rejected
    const badRes = await admin.client.post('/api/atc/bulk', [
      { nik: `UNKNOWN-NIK-${tag}`, module_code: mod, assessment_date: '2026-06-01', theory_score: 90, practical_score: 90 },
    ]);
    assert.ok(
      badRes.status === 400 || badRes.status === 404,
      `Unknown NIK in ATC bulk must return 400 or 404, got ${badRes.status}: ${badRes.rawText}`
    );
  });

  it('T2-15: Q4 Retraining rollover boundary: Sep 30 -> Dec 31 same year; Oct 1 & Dec 31 -> Mar 31 next year', async () => {
    const cases = [
      { completion_date: '2026-09-30', expectedDeadline: '2026-12-31' },
      { completion_date: '2026-10-01', expectedDeadline: '2027-03-31' },
      { completion_date: '2026-12-31', expectedDeadline: '2027-03-31' },
    ];

    for (const c of cases) {
      const res = await admin.client.post('/api/compliance/retraining', {
        nik: emps.opShiftA.nik,
        training_title: `Rollover Test ${c.completion_date} (${tag})`,
        completion_date: c.completion_date,
      });
      assert.ok(res.status === 200 || res.status === 201, `Create retraining failed: ${res.rawText}`);
      const item = unwrapItem(res.body);
      assert.ok(
        String(item.deadline_date || '').startsWith(c.expectedDeadline),
        `For completion_date ${c.completion_date}, expected deadline ${c.expectedDeadline}, got ${item.deadline_date}`
      );
    }
  });

  it('T2-16: Unsigned document returns empty approvals and no signature_data_url', async () => {
    const unsignedRef = `UNSIGNED-${tag.toUpperCase()}`;
    const res = await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${encodeURIComponent(unsignedRef)}`);
    assert.equal(res.status, 200);
    const approvals = unwrapList(res.body);
    assert.equal(approvals.length, 0, `Unsigned doc must have 0 approvals, got ${JSON.stringify(approvals)}`);
    assert.ok(!JSON.stringify(res.body).includes('data:image/'), 'Unsigned doc must never leak signature_data_url');
  });

  it('T2-17: Resigned employee immediately drops from Cert Matrix active holders (gap +1) and flags Service Bond OFFBOARDING_ALERT', async () => {
    const certName = `SIO Resign Boundary (${tag.toUpperCase()})`;
    const certRes = await admin.client.post('/api/compliance/certifications', {
      cert_name: certName,
      regulator: 'Kemnaker',
      section: 'Boiler',
      required_qty: 2,
      holder_nik: emps.opBoiler1.nik,
      nik: emps.opBoiler1.nik,
      expiry_date: isoDateOffset(120),
      vendor_quotes: [{ vendor_name: 'PT PJK3 A', quote_idr: 5000000 }],
    });
    assert.ok(certRes.status === 200 || certRes.status === 201);

    const bondRes = await admin.client.post('/api/compliance/service-bonds', {
      nik: emps.opBoiler1.nik,
      training_title: `Bond Resign Boundary (${tag})`,
      bond_start: isoDateOffset(-60),
      bond_end: isoDateOffset(365),
      bond_amount_idr: 20000000,
    });
    assert.ok(bondRes.status === 200 || bondRes.status === 201);

    // Baseline before resignation
    const beforeCerts = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const beforeCert = beforeCerts.find((c) => c.cert_name === certName);
    assert.ok(beforeCert, 'Cert must exist before resignation');
    const gapBefore = Number(beforeCert.gap);

    // Resign employee via SAP Master Employee Sync
    const syncRes = await admin.client.post('/api/employees/import', [
      { ...emps.opBoiler1, employment_status: 'RESIGNED' },
    ]);
    assert.equal(syncRes.status, 200);

    // Verify Cert Matrix gap increased by 1
    const afterCerts = unwrapList((await admin.client.get('/api/compliance/certifications')).body);
    const afterCert = afterCerts.find((c) => c.cert_name === certName);
    assert.ok(afterCert, 'Cert must still exist after resignation');
    assert.equal(Number(afterCert.gap), gapBefore + 1, `Expected gap to increase from ${gapBefore} to ${gapBefore + 1}`);

    // Verify Service Bond flipped to OFFBOARDING_ALERT
    const afterBonds = unwrapList((await admin.client.get('/api/compliance/service-bonds')).body);
    const afterBond = afterBonds.find((b) => b.nik === emps.opBoiler1.nik);
    assert.ok(afterBond, 'Service bond must exist');
    assert.equal(afterBond.status, 'OFFBOARDING_ALERT', `Expected OFFBOARDING_ALERT after resignation, got ${afterBond.status}`);
  });
});
