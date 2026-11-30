import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList, assertCloseTo } from '../helpers/http.mjs';
import {
  bootstrapAdmin,
  buildMillEmployees,
  createUserAndLogin,
  isoDateOffset,
  LONG_INDONESIAN_TITLE,
  SIGNATURE_PNG_DATA_URL,
  uniqueTag,
} from '../helpers/fixtures.mjs';
import { launchBrowser, createMonitoredContext, authenticatePage, findAndDownloadPdf } from '../helpers/browser.mjs';
import { inspectPdfBytes } from '../helpers/pdf.mjs';

describe('Tier 4 — Scenario A: Full PT. IKPP Shift-Training Lifecycle (SOP DR/OP/02)', () => {
  let server;
  let browser;
  let client;
  let admin;
  const tag = uniqueTag('t401');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
    browser = await launchBrowser();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) await server.stop();
  });

  it('Executes end-to-end shift-training lifecycle from SAP Sync to One-Click Merged Audit Package PDF', async () => {
    // 1. SAP Master Employee Sync imports Shift A/B/C operators + Instructor + Ka. Seksi
    const opAbsent = {
      ...emps.opShiftA,
      nik: `OP-ABS-${tag.toUpperCase()}`,
      full_name: `Joko Susilo (Absent ${tag})`,
      email: `joko.abs.${tag}@ikpp.co.id`,
      rfid_uid: `RFID-ABS-${tag.toUpperCase()}`,
    };
    const imp = await admin.client.post('/api/employees/import', [
      emps.kaSeksiPm1,
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftB,
      emps.opShiftC,
      opAbsent,
    ]);
    assert.equal(imp.status, 200);

    // Create Instructor & Ka. Seksi system users and register signatures
    const instructorUser = await createUserAndLogin(admin.client, client, {
      nik: emps.instructor1.nik,
      full_name: emps.instructor1.full_name,
      role: 'instructor',
      section: 'PM-1',
      must_change_password: false,
    });
    const kaSeksiUser = await createUserAndLogin(admin.client, client, {
      nik: emps.kaSeksiPm1.nik,
      full_name: emps.kaSeksiPm1.full_name,
      role: 'ka_seksi',
      section: 'PM-1',
      must_change_password: false,
    });
    assert.equal((await instructorUser.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL })).status, 200);
    assert.equal((await kaSeksiUser.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL })).status, 200);

    // 2. Create RATT event (is_l3_required=true, long Indonesian title, operational pain-point tag)
    const eventCode = `SCENA-${tag.toUpperCase()}`;
    const evRes = await admin.client.post('/api/events', {
      event_code: eventCode,
      training_title: LONG_INDONESIAN_TITLE,
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Paper Break & High-Pressure Steam Safety',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Training Center Hall 1',
      catering_pax: 15,
      is_l3_required: true,
    });
    assert.ok(evRes.status === 200 || evRes.status === 201);
    const eventId = unwrapItem(evRes.body).id;

    // 3. Enroll Primary (opShiftA, opShiftB, opAbsent) + Buffer (opShiftC) -> Quick Swap opShiftA <-> opShiftC
    const enrA = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' })).body);
    const enrB = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' })).body);
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: opAbsent.nik, role_type: 'primary' });
    const enrBuffer = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftC.nik, role_type: 'buffer' })).body);

    const swapRes = await admin.client.post(`/api/events/${eventId}/quick-swap`, {
      primary_enrollment_id: enrA.id,
      buffer_enrollment_id: enrBuffer.id,
      reason: 'Shift C off-duty buffer menggantikan Shift A',
    });
    assert.equal(swapRes.status, 200);

    // 4. Start ("Mulai Training") -> verify early QR rejected (403 QR_NOT_YET_ACTIVE)
    const startData = unwrapItem((await admin.client.post(`/api/events/${eventId}/start`, {})).body);
    const startedMs = Date.parse(startData.started_at);

    const earlyQr = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: startData.checkin_token, nik: emps.opShiftB.nik },
      { testClock: new Date(startedMs + 5 * 60 * 1000).toISOString() }
    );
    assert.equal(earlyQr.status, 403);
    assert.equal(earlyQr.body?.error, 'QR_NOT_YET_ACTIVE');

    // 5. Operator 1 (swapped opShiftC) taps RFID; at +11m Operator 2 (opShiftB) scans Min-10 QR; opAbsent stays absent
    const rfid = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftC.rfid_uid });
    assert.ok(rfid.status === 200 || rfid.status === 201);
    assert.equal(unwrapItem(rfid.body).checkin_method, 'RFID_TAP');

    const qr = await client.post(
      '/api/public/checkin',
      { event_id: eventId, token: startData.checkin_token, nik: emps.opShiftB.nik },
      { testClock: new Date(startedMs + 11 * 60 * 1000).toISOString() }
    );
    assert.ok(qr.status === 200 || qr.status === 201);
    assert.equal(unwrapItem(qr.body).checkin_method, 'QR_SCAN');

    // 6. Complete event -> Exit QR for Operator 1 (PASS) and Operator 2 (REMEDIAL)
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Operator 1: L1=[4,4,4,4,4]=80, L2=85 -> PASS, TEI_prov = 0.30*80 + 0.70*85 = 24 + 59.5 = 83.5
    const exit1 = unwrapItem((await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftC.nik,
      l1_scores: [4, 4, 4, 4, 4],
      l2_post_score: 85,
    })).body);
    assert.equal(exit1.l2_result, 'PASS');
    assertCloseTo(exit1.tei_provisional, 83.5, 0.01);

    // Operator 2: L1=[4,4,4,4,4]=80, L2=60 -> REMEDIAL, TEI_prov = 0.30*80 + 0.70*60 = 24 + 42 = 66.0
    const exit2 = unwrapItem((await client.post('/api/public/exit-eval', {
      event_id: eventId,
      token: startData.exit_token,
      nik: emps.opShiftB.nik,
      l1_scores: [4, 4, 4, 4, 4],
      l2_post_score: 60,
    })).body);
    assert.equal(exit2.l2_result, 'REMEDIAL');
    assertCloseTo(exit2.tei_provisional, 66.0, 0.01);

    // 7. Supervisor submits H+60 L3 for Operator 1 (L3=[5,5,5,4]=95 -> TEI_final = 0.20*80 + 0.40*85 + 0.40*95 = 16+34+38 = 88.0 -> OPTIMAL)
    const l3Res = await kaSeksiUser.client.post('/api/evaluations/l3', {
      enrollment_id: enrBuffer.id,
      scores: [5, 5, 5, 4],
      notes: 'Operator sangat disiplin menerapkan prosedur darurat di area PM-1.',
    });
    assert.ok(l3Res.status === 200 || l3Res.status === 201, `L3 failed: ${l3Res.rawText}`);
    const l3Rec = unwrapItem(l3Res.body);
    assertCloseTo(l3Rec.score_l3_behavior, 95, 0.01);
    assertCloseTo(l3Rec.tei_final, 88.0, 0.01);
    assert.equal(l3Rec.rating || l3Rec.tei_rating, 'OPTIMAL');

    // 8. Instructor & Ka. Seksi approve DR/FM/05 and DR/FM/07
    for (const docType of ['DR/FM/05', 'DR/FM/07']) {
      const snap = { event_id: eventId, docType, absent_nik: opAbsent.nik };
      assert.ok([200, 201].includes((await instructorUser.client.post('/api/approvals', { document_type: docType, document_ref_id: String(eventId), payload_snapshot: snap })).status));
      assert.ok([200, 201].includes((await kaSeksiUser.client.post('/api/approvals', { document_type: docType, document_ref_id: String(eventId), payload_snapshot: snap })).status));
    }

    const app05 = unwrapList((await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${eventId}`)).body);
    assert.ok(app05.length >= 2, 'DR/FM/05 must have >=2 authenticated approvals');

    // 9. Playwright downloads One-Click Merged Audit Package PDF and verifies multi-page signed PDF bytes
    const session = await createMonitoredContext(browser);
    try {
      const { page } = session;
      await authenticatePage(page, server.baseUrl, {
        token: admin.token,
        user: admin.user,
        nik: admin.nik,
        password: admin.password,
      });

      const mergedPdf = await findAndDownloadPdf(page, server.baseUrl, {
        buttonPattern: /Audit Package|One-Click|Merged/i,
        eventCode,
        trainingTitle: LONG_INDONESIAN_TITLE,
      });

      assert.ok(mergedPdf, 'Failed to download One-Click Merged Audit Package PDF in Scenario A');
      const mergedInfo = await inspectPdfBytes(mergedPdf, { minPages: 2 });
      assert.ok(
        mergedInfo.pageCount >= 2,
        `Expected One-Click Merged Audit Package PDF to have >= 2 pages, got ${mergedInfo.pageCount}`
      );
      assert.equal(
        mergedInfo.hasEmbeddedImage,
        true,
        `Merged Audit Package PDF must embed registered PNG signature image XObject(s) (found ${mergedInfo.imageXObjectCount})`
      );
      assert.ok(
        mergedInfo.imageXObjectCount >= 1,
        `Expected >= 1 embedded signature image XObject, got ${mergedInfo.imageXObjectCount}`
      );
      session.assertNoErrors('Scenario A Audit Package PDF');
    } finally {
      await session.close();
    }
  });
});
