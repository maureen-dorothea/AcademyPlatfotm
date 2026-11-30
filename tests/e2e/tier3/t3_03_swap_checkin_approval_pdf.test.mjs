import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, createUserAndLogin, isoDateOffset, SIGNATURE_PNG_DATA_URL, uniqueTag } from '../helpers/fixtures.mjs';
import { launchBrowser, createMonitoredContext, authenticatePage, findAndDownloadPdf } from '../helpers/browser.mjs';
import { inspectPdfBytes } from '../helpers/pdf.mjs';

describe('Tier 3 — T3-03: Quick Swap -> Start -> Check-In -> Dual Authenticated Approval -> DR/FM/05 PDF', () => {
  let server;
  let browser;
  let client;
  let admin;
  const tag = uniqueTag('t303');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    await admin.client.post('/api/employees/import', [
      emps.kaSeksiPm1,
      emps.instructor1,
      emps.opShiftA,
      emps.opShiftC,
    ]);

    browser = await launchBrowser();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) await server.stop();
  });

  it('Executes Quick Swap, check-in, Instructor + Ka. Seksi signatures & approvals, and DR/FM/05 PDF generation', async () => {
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

    // Register signatures for both approvers
    assert.equal((await instructorUser.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL })).status, 200);
    assert.equal((await kaSeksiUser.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL })).status, 200);

    // Create event, enroll Primary & Buffer, Quick Swap
    const eventCode = `SWP-${tag.toUpperCase()}`;
    const trainingTitle = 'Pelatihan Quick Swap & DR/FM/05 Signature';
    const evRes = await admin.client.post('/api/events', {
      event_code: eventCode,
      training_title: trainingTitle,
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room Swap',
      catering_pax: 10,
      is_l3_required: false,
    });
    const eventId = unwrapItem(evRes.body).id;

    const primaryEnr = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' })).body);
    const bufferEnr = unwrapItem((await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftC.nik, role_type: 'buffer' })).body);

    const swapRes = await admin.client.post(`/api/events/${eventId}/quick-swap`, {
      primary_enrollment_id: primaryEnr.id,
      buffer_enrollment_id: bufferEnr.id,
      reason: 'Buffer Shift C menggantikan Primary Shift A',
    });
    assert.equal(swapRes.status, 200);

    // Start & check in swapped learner via RFID
    await admin.client.post(`/api/events/${eventId}/start`, {});
    const rfidRes = await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftC.rfid_uid });
    assert.ok(rfidRes.status === 200 || rfidRes.status === 201);
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Both Instructor & Ka. Seksi approve DR/FM/05
    const payloadSnapshot = { event_id: eventId, swapped_attendee: emps.opShiftC.nik };
    const app1 = await instructorUser.client.post('/api/approvals', {
      document_type: 'DR/FM/05',
      document_ref_id: String(eventId),
      payload_snapshot: payloadSnapshot,
    });
    assert.ok(app1.status === 200 || app1.status === 201);

    const app2 = await kaSeksiUser.client.post('/api/approvals', {
      document_type: 'DR/FM/05',
      document_ref_id: String(eventId),
      payload_snapshot: payloadSnapshot,
    });
    assert.ok(app2.status === 200 || app2.status === 201);

    // Verify GET /api/approvals returns both signatures & SHA-256 hashes
    const getApp = await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/05')}/${eventId}`);
    assert.equal(getApp.status, 200);
    const approvals = unwrapList(getApp.body);
    assert.ok(approvals.length >= 2, `Expected >=2 approvals, got ${approvals.length}`);
    for (const a of approvals) {
      assert.match(String(a.document_hash || ''), /^[a-f0-9]{64}$/i);
      assert.ok(String(a.signature_data_url || '').startsWith('data:image/'));
    }

    // Verify client-side DR/FM/05 PDF download via Playwright
    const session = await createMonitoredContext(browser);
    try {
      const { page } = session;
      await authenticatePage(page, server.baseUrl, {
        token: admin.token,
        user: admin.user,
        nik: admin.nik,
        password: admin.password,
      });

      const pdfBytes = await findAndDownloadPdf(page, server.baseUrl, {
        buttonPattern: /DR\/FM\/05|Audit Package|Download PDF/i,
        eventCode,
        trainingTitle,
      });

      assert.ok(pdfBytes, 'Failed to download DR/FM/05 PDF via browser');
      const info = await inspectPdfBytes(pdfBytes, { minPages: 1 });
      assert.ok(info.pageCount >= 1);
      assert.equal(
        info.hasEmbeddedImage,
        true,
        `Signed DR/FM/05 PDF must embed registered PNG signature image XObject(s) (found ${info.imageXObjectCount})`
      );
      assert.ok(
        info.imageXObjectCount >= 1,
        `Expected >= 1 embedded signature image XObject, got ${info.imageXObjectCount}`
      );
      session.assertNoErrors('DR/FM/05 PDF generation');
    } finally {
      await session.close();
    }
  });
});
