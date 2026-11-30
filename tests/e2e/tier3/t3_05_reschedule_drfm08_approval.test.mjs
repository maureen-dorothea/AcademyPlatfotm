import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem, unwrapList } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, SIGNATURE_PNG_DATA_URL, uniqueTag } from '../helpers/fixtures.mjs';
import { launchBrowser, createMonitoredContext, authenticatePage, findAndDownloadPdf } from '../helpers/browser.mjs';
import { inspectPdfBytes } from '../helpers/pdf.mjs';

describe('Tier 3 — T3-05: Reschedule -> Pending DR/FM/08 -> Approval -> DR/FM/08 PDF', () => {
  let server;
  let browser;
  let client;
  let admin;
  const tag = uniqueTag('t305');
  const emps = buildMillEmployees(tag);

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);
    await admin.client.post('/api/employees/import', [emps.instructor1]);
    await admin.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL });
    browser = await launchBrowser();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) await server.stop();
  });

  it('Reschedules RATT event, approves DR/FM/08 with signature & SHA-256 hash, and verifies DR/FM/08 PDF', async () => {
    const eventCode = `RSC-${tag.toUpperCase()}`;
    const trainingTitle = 'Pelatihan Penanganan Limbah B3 (Reschedule DR/FM/08)';
    const evRes = await admin.client.post('/api/events', {
      event_code: eventCode,
      training_title: trainingTitle,
      category: 'INTERNAL',
      target_section: 'PM-1',
      planned_date: isoDateOffset(5),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room E',
      catering_pax: 15,
      is_l3_required: false,
    });
    const eventId = unwrapItem(evRes.body).id;

    const newDate = isoDateOffset(14);
    const reschedRes = await admin.client.post(`/api/events/${eventId}/reschedule`, {
      new_date: newDate,
      reason: 'Shutdown pemeliharaan Paper Machine 1 dipercepat',
    });
    assert.equal(reschedRes.status, 200, `Reschedule failed: ${reschedRes.rawText}`);

    const evAfter = unwrapItem((await admin.client.get(`/api/events/${eventId}`)).body);
    assert.equal(evAfter.status, 'RESCHEDULED');

    // Approve DR/FM/08
    const appRes = await admin.client.post('/api/approvals', {
      document_type: 'DR/FM/08',
      document_ref_id: String(eventId),
      payload_snapshot: {
        event_id: eventId,
        new_date: newDate,
        reason: 'Shutdown pemeliharaan Paper Machine 1 dipercepat',
      },
    });
    assert.ok(appRes.status === 200 || appRes.status === 201, `DR/FM/08 approval failed: ${appRes.rawText}`);

    const getApp = await admin.client.get(`/api/approvals/${encodeURIComponent('DR/FM/08')}/${eventId}`);
    assert.equal(getApp.status, 200);
    const approvals = unwrapList(getApp.body);
    assert.ok(approvals.length >= 1, 'Expected >=1 DR/FM/08 approval record');
    assert.match(String(approvals[0].document_hash || ''), /^[a-f0-9]{64}$/i);
    assert.ok(String(approvals[0].signature_data_url || '').startsWith('data:image/'));

    // Verify client-side DR/FM/08 PDF download via Playwright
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
        buttonPattern: /DR\/FM\/08|Reschedule.*PDF|Audit Package|Download PDF/i,
        eventCode,
        trainingTitle,
      });

      assert.ok(pdfBytes, 'Failed to download DR/FM/08 PDF via browser');
      const info = await inspectPdfBytes(pdfBytes, { minPages: 1 });
      assert.ok(info.pageCount >= 1);
      assert.equal(
        info.hasEmbeddedImage,
        true,
        `Signed DR/FM/08 PDF must embed registered PNG signature image XObject (found ${info.imageXObjectCount})`
      );
      assert.ok(
        info.imageXObjectCount >= 1,
        `Expected >= 1 embedded signature image XObject, got ${info.imageXObjectCount}`
      );
      session.assertNoErrors('DR/FM/08 PDF generation');
    } finally {
      await session.close();
    }
  });
});
