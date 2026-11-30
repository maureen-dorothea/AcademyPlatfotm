import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, uniqueTag } from '../helpers/fixtures.mjs';
import { assertValidSapWorkbook } from '../helpers/xlsx.mjs';

describe('Tier 4 — Scenario B: ATC Competency Grading & SAP HR .xlsx Batch Export', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t402');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Syncs 4 technical operators, grades mixed ATC batch, and validates binary SAP HR .xlsx export', async () => {
    const operators = [emps.opShiftA, emps.opShiftB, emps.opShiftC, emps.opBoiler1];
    const imp = await admin.client.post('/api/employees/import', operators);
    assert.equal(imp.status, 200);

    const moduleCode = `ATC-MILL-${tag.toUpperCase()}`;
    const batch = [
      { nik: emps.opShiftA.nik, module_code: moduleCode, assessment_date: '2026-07-15', theory_score: 88, practical_score: 92, subty: '9001' },
      { nik: emps.opShiftB.nik, module_code: moduleCode, assessment_date: '2026-07-15', theory_score: 78, practical_score: 84, subty: '9001' },
      { nik: emps.opShiftC.nik, module_code: moduleCode, assessment_date: '2026-07-15', theory_score: 75, practical_score: 65, subty: '9001' },
      { nik: emps.opBoiler1.nik, module_code: moduleCode, assessment_date: '2026-07-15', theory_score: 70, practical_score: 70, subty: '9001' },
    ];

    const bulkRes = await admin.client.post('/api/atc/bulk', batch);
    assert.ok(bulkRes.status === 200 || bulkRes.status === 201, `ATC bulk failed: ${bulkRes.rawText}`);

    const stored = unwrapList(bulkRes.body);
    if (stored.length >= 4) {
      assert.equal(stored.find((r) => r.nik === emps.opShiftA.nik).result_flag, 'COMPETENT');
      assert.equal(stored.find((r) => r.nik === emps.opShiftB.nik).result_flag, 'COMPETENT');
      assert.equal(stored.find((r) => r.nik === emps.opShiftC.nik).result_flag, 'NOT_COMPETENT');
      assert.equal(stored.find((r) => r.nik === emps.opBoiler1.nik).result_flag, 'COMPETENT');
    }

    // Download SAP HR .xlsx export and validate exact 7 columns and all 4 rows
    const exportRes = await admin.client.getBinary('/api/atc/export/sap');
    assert.equal(exportRes.status, 200);
    const parsed = assertValidSapWorkbook(exportRes.buffer);

    const matchingRows = parsed.objects.filter((r) => String(r.Module_ID) === moduleCode);
    assert.equal(matchingRows.length, 4, `Expected 4 SAP rows for module ${moduleCode}, got ${matchingRows.length}`);

    const expectedFlags = new Map([
      [emps.opShiftA.nik, 'COMPETENT'],
      [emps.opShiftB.nik, 'COMPETENT'],
      [emps.opShiftC.nik, 'NOT_COMPETENT'],
      [emps.opBoiler1.nik, 'COMPETENT'],
    ]);

    for (const [nik, expectedFlag] of expectedFlags.entries()) {
      const row = matchingRows.find((r) => String(r.Pernr) === nik);
      assert.ok(row, `Missing SAP export row for Pernr=${nik}`);
      assert.equal(String(row.Result_Flag).toUpperCase(), expectedFlag, `Wrong Result_Flag for ${nik}`);
      assert.ok(String(row.Begda).length >= 8, `Invalid Begda for ${nik}: ${row.Begda}`);
      assert.ok(String(row.Endda).length >= 8, `Invalid Endda for ${nik}: ${row.Endda}`);
    }
  });
});
