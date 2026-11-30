import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, uniqueTag } from '../helpers/fixtures.mjs';
import { assertValidSapWorkbook } from '../helpers/xlsx.mjs';

describe('Tier 1 — F13: ATC Bulk Input & SAP HR .xlsx Export', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t109');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    const imp = await admin.client.post('/api/employees/import', [emps.opShiftA, emps.opShiftB]);
    assert.equal(imp.status, 200);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Grades ATC bulk records and streams a valid SAP HR .xlsx workbook with exact 7 columns', async () => {
    const moduleCode = `ATC-${tag.toUpperCase()}`;
    const bulkRes = await admin.client.post('/api/atc/bulk', [
      {
        nik: emps.opShiftA.nik,
        module_code: moduleCode,
        assessment_date: '2026-05-10',
        theory_score: 85,
        practical_score: 90,
        subty: '9001',
      },
      {
        nik: emps.opShiftB.nik,
        module_code: moduleCode,
        assessment_date: '2026-05-10',
        theory_score: 80,
        practical_score: 65,
        subty: '9001',
      },
    ]);
    assert.ok(bulkRes.status === 200 || bulkRes.status === 201, `ATC bulk failed: ${bulkRes.rawText}`);
    const records = unwrapList(bulkRes.body);
    if (records.length > 0) {
      const recA = records.find((r) => r.nik === emps.opShiftA.nik);
      const recB = records.find((r) => r.nik === emps.opShiftB.nik);
      if (recA) assert.equal(recA.result_flag, 'COMPETENT');
      if (recB) assert.equal(recB.result_flag, 'NOT_COMPETENT');
    }

    // Download SAP HR .xlsx export
    const exportRes = await admin.client.getBinary('/api/atc/export/sap');
    assert.equal(exportRes.status, 200, `SAP export failed with HTTP ${exportRes.status}`);
    const contentType = exportRes.headers.get('content-type') || '';
    assert.match(
      contentType,
      /spreadsheetml\.sheet|octet-stream/i,
      `Expected .xlsx MIME type, got: ${contentType}`
    );

    const parsed = assertValidSapWorkbook(exportRes.buffer);
    const rowA = parsed.objects.find((r) => String(r.Pernr) === emps.opShiftA.nik && String(r.Module_ID) === moduleCode);
    const rowB = parsed.objects.find((r) => String(r.Pernr) === emps.opShiftB.nik && String(r.Module_ID) === moduleCode);

    assert.ok(rowA, `Missing SAP row for ${emps.opShiftA.nik}`);
    assert.equal(String(rowA.Result_Flag).toUpperCase(), 'COMPETENT');
    assert.ok(Number(rowA.Score) >= 70, `Expected numeric score >= 70, got ${rowA.Score}`);

    assert.ok(rowB, `Missing SAP row for ${emps.opShiftB.nik}`);
    assert.equal(String(rowB.Result_Flag).toUpperCase(), 'NOT_COMPETENT');
  });
});
