import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/server.mjs';
import { createClient, unwrapItem } from '../helpers/http.mjs';
import { bootstrapAdmin, buildMillEmployees, isoDateOffset, LONG_INDONESIAN_TITLE, SIGNATURE_PNG_DATA_URL, uniqueTag } from '../helpers/fixtures.mjs';
import {
  launchBrowser,
  createMonitoredContext,
  createMobileAccountlessContext,
  checkIndustrialPalette,
  authenticatePage,
  navigateToMatchingView,
  findAndDownloadPdf,
} from '../helpers/browser.mjs';
import { inspectPdfBytes } from '../helpers/pdf.mjs';

describe('Tier 1 — F17 & F18: High-Contrast Industrial UI & Client-Side pdf-lib Audit PDFs (Playwright)', () => {
  let server;
  let browser;
  let client;
  let admin;
  const tag = uniqueTag('t111');
  const emps = buildMillEmployees(tag);
  const eventCode = `UI-${tag.toUpperCase()}`;
  let eventId;
  let checkinToken;
  let exitToken;

  before(async () => {
    server = await startTestServer();
    client = createClient(server.baseUrl);
    admin = await bootstrapAdmin(client);

    await admin.client.post('/api/employees/import', [emps.instructor1, emps.opShiftA, emps.opShiftB]);
    await admin.client.put('/api/approvals/signature', { signature_data_url: SIGNATURE_PNG_DATA_URL });

    const evRes = await admin.client.post('/api/events', {
      event_code: eventCode,
      training_title: LONG_INDONESIAN_TITLE,
      category: 'INTERNAL',
      target_section: 'PM-1',
      pain_point_tag: 'Industrial UI Verification',
      planned_date: isoDateOffset(0),
      instructor_nik: emps.instructor1.nik,
      room_name: 'Room UI',
      catering_pax: 10,
      is_l3_required: true,
    });
    eventId = unwrapItem(evRes.body).id;

    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftA.nik, role_type: 'primary' });
    await admin.client.post(`/api/events/${eventId}/enrollments`, { nik: emps.opShiftB.nik, role_type: 'primary' });

    const startRes = await admin.client.post(`/api/events/${eventId}/start`, {});
    const startData = unwrapItem(startRes.body);
    checkinToken = startData.checkin_token;
    exitToken = startData.exit_token;

    await admin.client.post(`/api/events/${eventId}/checkin/rfid`, { rfid_uid: emps.opShiftA.rfid_uid });
    await admin.client.post(`/api/events/${eventId}/complete`, {});

    // Approve DR/FM/05 and DR/FM/07 so client-side pdf-lib can stamp signatures
    await admin.client.post('/api/approvals', {
      document_type: 'DR/FM/05',
      document_ref_id: String(eventId),
      payload_snapshot: { event_id: eventId, title: LONG_INDONESIAN_TITLE },
    });
    await admin.client.post('/api/approvals', {
      document_type: 'DR/FM/07',
      document_ref_id: String(eventId),
      payload_snapshot: { event_id: eventId, absent: [emps.opShiftB.nik] },
    });

    browser = await launchBrowser();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) await server.stop();
  });

  it('T1-F17: Loads SPA, verifies industrial palette tokens, long Indonesian title rendering, and accountless mobile QR views', async () => {
    const session = await createMonitoredContext(browser);
    try {
      const { page } = session;
      await page.goto(server.baseUrl, { waitUntil: 'networkidle' });

      // Verify non-empty SPA rendered
      const bodyText = await page.locator('body').innerText();
      assert.ok(bodyText.trim().length > 20, 'SPA root page rendered empty body');

      // Require BOTH signature industrial accent (#2E6F40 or #7A1C24) AND neutral surface/slate tokens (#FFFFFF/#F1F5F9/#334155)
      const palette = await checkIndustrialPalette(page);
      assert.equal(
        palette.hasAccentColor,
        true,
        'Industrial signature accent color (#2E6F40 or #7A1C24) not detected in CSS/styles (plain white alone is insufficient)'
      );
      assert.equal(
        palette.hasNeutralSurface,
        true,
        'Industrial neutral surface/slate token (#FFFFFF, #F1F5F9, or #334155) not detected in CSS/styles'
      );
      assert.equal(palette.passed, true, 'Industrial UI palette check failed');

      // Check no horizontal page overflow on initial view
      const initialOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      assert.equal(initialOverflow, false, 'Page should not have horizontal overflow at desktop viewport');

      // Authenticate and verify seeded LONG_INDONESIAN_TITLE renders in Events/RATT view without horizontal overflow
      await authenticatePage(page, server.baseUrl, {
        token: admin.token,
        user: admin.user,
        nik: admin.nik,
        password: admin.password,
      });

      const foundLongTitle = await navigateToMatchingView(page, server.baseUrl, {
        textPattern: /Pelatihan Keselamatan Kerja Operasional Boiler/i,
        navKeywords: /RATT|Event|Training|Schedule|Jadwal/i,
      });
      assert.equal(
        foundLongTitle,
        true,
        `Seeded LONG_INDONESIAN_TITLE ("Pelatihan Keselamatan Kerja Operasional Boiler...") was not rendered in the authenticated Events/RATT view`
      );

      const eventsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      assert.equal(
        eventsOverflow,
        false,
        'Rendering LONG_INDONESIAN_TITLE caused horizontal page overflow (scrollWidth > clientWidth + 2)'
      );

      session.assertNoErrors('desktop SPA load & long Indonesian title');
    } finally {
      await session.close();
    }

    // Accountless mobile QR check-in & exit-eval routes (390x844, zero cookies/JWT)
    const mobile = await createMobileAccountlessContext(browser);
    try {
      const { page } = mobile;
      const publicRoutes = [
        `${server.baseUrl}/public/checkin?event_id=${eventId}&token=${encodeURIComponent(checkinToken)}`,
        `${server.baseUrl}/public/exit-eval?event_id=${eventId}&token=${encodeURIComponent(exitToken)}`,
      ];

      for (const routeUrl of publicRoutes) {
        await page.goto(routeUrl, { waitUntil: 'networkidle' });
        const text = await page.locator('body').innerText();
        assert.ok(text.trim().length > 10, `Public route rendered empty: ${routeUrl}`);
        // Must not force login screen on public QR route
        const hasPasswordField = await page.locator('input[type="password"]').count();
        assert.equal(hasPasswordField, 0, `Public accountless QR route must not show a login password field: ${routeUrl}`);
      }

      mobile.assertNoErrors('accountless mobile QR views');
    } finally {
      await mobile.close();
    }
  });

  it('T1-F18: Generates and downloads valid signed client-side pdf-lib PDF from browser UI', async () => {
    const session = await createMonitoredContext(browser);
    try {
      const { page } = session;

      await authenticatePage(page, server.baseUrl, {
        token: admin.token,
        user: admin.user,
        nik: admin.nik,
        password: admin.password,
      });

      const downloadedPdf = await findAndDownloadPdf(page, server.baseUrl, {
        buttonPattern: /DR\/FM\/05|Audit Package|One-Click|Merged|Download PDF|Export PDF/i,
        eventCode,
        trainingTitle: LONG_INDONESIAN_TITLE,
      });

      assert.ok(
        downloadedPdf,
        'Could not trigger any client-side pdf-lib PDF download (DR/FM/05 or Audit Package) in the UI'
      );
      const pdfInfo = await inspectPdfBytes(downloadedPdf, { minPages: 1 });
      assert.ok(pdfInfo.pageCount >= 1, `Expected >= 1 PDF page, got ${pdfInfo.pageCount}`);
      assert.equal(
        pdfInfo.hasEmbeddedImage,
        true,
        `Approved DR/FM/05 PDF must embed registered PNG signature image XObject (found ${pdfInfo.imageXObjectCount})`
      );
      assert.ok(
        pdfInfo.imageXObjectCount >= 1,
        `Expected >= 1 embedded signature image XObject, got ${pdfInfo.imageXObjectCount}`
      );

      session.assertNoErrors('client-side PDF generation');
    } finally {
      await session.close();
    }
  });
});
