import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, uniqueTag } from '../helpers/fixtures.mjs';
import { buildEmployeesCsv } from '../helpers/xlsx.mjs';

describe('Tier 1 — F6: Master Employee Sync (SAP HR JSON & CSV) + Filtering', () => {
  let server;
  let client;
  let admin;
  const tag = uniqueTag('t103');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
  });

  after(async () => {
    if (server) await server.stop();
  });

  it('Imports employees via JSON array and verifies upsert idempotency & counts', async () => {
    const batch = [emps.opShiftA, emps.opShiftB, emps.opBoiler1];
    const res1 = await admin.client.post('/api/employees/import', batch);
    assert.equal(res1.status, 200, `JSON employee import failed: ${res1.rawText}`);
    assert.equal(typeof res1.body.imported, 'number');
    assert.equal(typeof res1.body.updated, 'number');
    assert.equal(typeof res1.body.deactivated, 'number');
    assert.ok(res1.body.imported >= 3, `Expected >=3 imported, got ${JSON.stringify(res1.body)}`);

    // Re-import with one update and one RESIGNED deactivation
    const batch2 = [
      { ...emps.opShiftA, position: 'Senior Operator Paper Machine' },
      { ...emps.opShiftB, employment_status: 'RESIGNED' },
    ];
    const res2 = await admin.client.post('/api/employees/import', batch2);
    assert.equal(res2.status, 200, `Upsert re-import failed: ${res2.rawText}`);
    assert.ok(res2.body.updated >= 1, `Expected >=1 updated, got ${JSON.stringify(res2.body)}`);
    assert.ok(res2.body.deactivated >= 1, `Expected >=1 deactivated, got ${JSON.stringify(res2.body)}`);
  });

  it('Imports employees via multipart/form-data CSV upload', async () => {
    const csvEmployees = [emps.opShiftC, emps.opBoiler2];
    const csvText = buildEmployeesCsv(csvEmployees);
    const formData = new FormData();
    formData.append('file', new Blob([csvText], { type: 'text/csv' }), 'sap_employees.csv');

    const res = await admin.client.postForm('/api/employees/import', formData);
    assert.equal(res.status, 200, `Multipart CSV import failed: HTTP ${res.status} ${res.rawText}`);
    assert.ok(res.body.imported >= 2, `Expected >=2 imported from CSV, got ${JSON.stringify(res.body)}`);
  });

  it('Filters GET /api/employees by section, shift, status, and search', async () => {
    const bySection = await admin.client.get('/api/employees?section=Boiler&status=ACTIVE');
    assert.equal(bySection.status, 200);
    const boilerList = unwrapList(bySection.body);
    assert.ok(boilerList.some((e) => e.nik === emps.opBoiler1.nik), 'opBoiler1 missing from Boiler filter');
    assert.ok(boilerList.some((e) => e.nik === emps.opBoiler2.nik), 'opBoiler2 missing from Boiler filter');
    assert.ok(boilerList.every((e) => e.section === 'Boiler' && e.employment_status === 'ACTIVE'));

    const byShift = await admin.client.get(`/api/employees?section=PM-1&shift=${encodeURIComponent('Shift C')}`);
    assert.equal(byShift.status, 200);
    const shiftCList = unwrapList(byShift.body);
    assert.ok(shiftCList.some((e) => e.nik === emps.opShiftC.nik), 'opShiftC missing from Shift C filter');

    const bySearch = await admin.client.get(`/api/employees?search=${encodeURIComponent(emps.opShiftA.nik)}`);
    assert.equal(bySearch.status, 200);
    const searchList = unwrapList(bySearch.body);
    assert.equal(searchList.length, 1);
    assert.equal(searchList[0].nik, emps.opShiftA.nik);
    assert.equal(searchList[0].position, 'Senior Operator Paper Machine');
  });
});
