import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

/**
 * Auto-detects pre-installed Chromium / Chrome executable on the VM.
 */
export function findChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH && fs.existsSync(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }

  const msPlaywrightDir = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/ms-playwright';
  if (fs.existsSync(msPlaywrightDir)) {
    const entries = fs.readdirSync(msPlaywrightDir)
      .filter((name) => name.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dirName of entries) {
      const candidates = [
        path.join(msPlaywrightDir, dirName, 'chrome-linux64', 'chrome'),
        path.join(msPlaywrightDir, dirName, 'chrome-linux', 'chrome'),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }

  const fallbacks = [
    process.env.CHROME_EXECUTABLE,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const candidate of fallbacks) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    'Could not locate Chromium executable in /opt/ms-playwright, CHROME_EXECUTABLE, or /usr/bin/google-chrome'
  );
}

/**
 * Launches headless Chromium using playwright-core.
 */
export async function launchBrowser(options = {}) {
  const executablePath = options.executablePath || findChromiumExecutable();
  return chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      ...(options.args || []),
    ],
  });
}

/**
 * Creates a Playwright context + page with automatic pageerror and console.error capture.
 */
export async function createMonitoredContext(browser, contextOptions = {}) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 1440, height: 900 },
    ...contextOptions,
  });
  const page = await context.newPage();

  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err instanceof Error ? err.message : String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  return {
    context,
    page,
    pageErrors,
    consoleErrors,
    assertNoErrors(label = 'browser session') {
      assert.equal(
        pageErrors.length,
        0,
        `Uncaught pageerror(s) during ${label}: ${JSON.stringify(pageErrors)}`
      );
      assert.equal(
        consoleErrors.length,
        0,
        `Console error(s) during ${label}: ${JSON.stringify(consoleErrors)}`
      );
    },
    async close() {
      await context.close();
    },
  };
}

/**
 * Creates a fresh accountless mobile viewport context (390x844) with zero auth state.
 */
export async function createMobileAccountlessContext(browser) {
  return createMonitoredContext(browser, {
    viewport: { width: 390, height: 844 },
    storageState: undefined,
  });
}

/**
 * Inspects rendered stylesheets, inline styles, and computed colors for the
 * PT. IKPP high-contrast industrial palette:
 * - Signature accent color: #2E6F40 (rgb(46, 111, 64)) OR #7A1C24 (rgb(122, 28, 36))
 * - Neutral surface/slate: #FFFFFF / #F1F5F9 / #334155
 * BOTH an industrial accent color AND a neutral surface/slate token are required.
 */
export async function checkIndustrialPalette(page) {
  const snapshot = await page.evaluate(() => {
    const chunks = [];
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules || [])) {
          chunks.push(rule.cssText);
        }
      } catch {
        // Cross-origin stylesheet ignored
      }
    }

    const inlineParts = [];
    const sampleNodes = document.querySelectorAll('body, header, nav, main, button, a, h1, h2, [style]');
    const limit = Math.min(sampleNodes.length, 80);
    for (let i = 0; i < limit; i++) {
      const el = sampleNodes[i];
      const inlineStyle = el.getAttribute('style');
      if (inlineStyle) inlineParts.push(inlineStyle);
      const cs = getComputedStyle(el);
      inlineParts.push(cs.backgroundColor, cs.color, cs.borderColor);
    }

    const bgColor = getComputedStyle(document.body).backgroundColor;
    const cssAll = chunks.join('\n');
    const computedAll = inlineParts.join('\n');
    return { cssAll, computedAll, bgColor };
  });

  const combined = `${snapshot.cssAll}\n${snapshot.computedAll}\n${snapshot.bgColor}`;

  const hasAccentColor =
    /#?2e6f40(?![0-9a-f])|rgb\(\s*46,\s*111,\s*64\s*\)|rgba\(\s*46,\s*111,\s*64\b/i.test(combined) ||
    /#?7a1c24(?![0-9a-f])|rgb\(\s*122,\s*28,\s*36\s*\)|rgba\(\s*122,\s*28,\s*36\b/i.test(combined);

  const hasNeutralSurface =
    /#ffffff(?![0-9a-f])|#fff(?![0-9a-f])|rgb\(\s*255,\s*255,\s*255\s*\)/i.test(combined) ||
    /#?f1f5f9(?![0-9a-f])|rgb\(\s*241,\s*245,\s*249\s*\)/i.test(combined) ||
    /#?334155(?![0-9a-f])|rgb\(\s*51,\s*65,\s*85\s*\)/i.test(combined);

  return {
    passed: hasAccentColor && hasNeutralSurface,
    hasAccentColor,
    hasNeutralSurface,
    bgColor: snapshot.bgColor,
  };
}

/**
 * Authenticates a Playwright page against the app:
 * 1. Navigates to baseUrl, injects common localStorage auth keys (token, auth_token,
 *    ikpp_token, access_token, user), and reloads.
 * 2. If a login form (`input[type="password"]`) is still visible, falls back to filling
 *    the NIK/username and password inputs and submitting the login form.
 */
export async function authenticatePage(page, baseUrl, { token, user, nik, password } = {}) {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });

  if (token) {
    await page.evaluate(
      ({ t, u }) => {
        localStorage.setItem('token', t);
        localStorage.setItem('auth_token', t);
        localStorage.setItem('ikpp_token', t);
        localStorage.setItem('access_token', t);
        if (u) {
          localStorage.setItem('user', JSON.stringify(u));
        }
      },
      { t: token, u: user || null }
    );
    await page.reload({ waitUntil: 'networkidle' });
  }

  const passInput = page.locator('input[type="password"]').first();
  const stillNeedsLogin = (await passInput.count()) > 0 && (await passInput.isVisible().catch(() => false));

  if (stillNeedsLogin) {
    const loginNik = nik || user?.nik;
    assert.ok(
      loginNik && password,
      'authenticatePage: login form is still visible after localStorage injection, but nik/password were not provided'
    );

    const nikInput = page
      .locator(
        'input[name="nik"], input[id="nik"], input[placeholder*="NIK" i], input[name="username"], input[type="text"], input:not([type="password"]):not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="submit"])'
      )
      .first();
    await nikInput.fill(String(loginNik));
    await passInput.fill(String(password));

    const submitBtn = page
      .locator('button[type="submit"], input[type="submit"], button')
      .filter({ hasText: /login|masuk|sign in|submit/i })
      .first();
    if ((await submitBtn.count()) > 0) {
      await submitBtn.click();
    } else {
      await page.locator('button[type="submit"], input[type="submit"]').first().click();
    }

    await passInput.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(250);
  }

  const passwordStillVisible = (await passInput.count()) > 0 && (await passInput.isVisible().catch(() => false));
  assert.equal(
    passwordStillVisible,
    false,
    'authenticatePage: still on login screen after localStorage injection and UI login fallback'
  );
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toRegExp(pattern, fallback) {
  if (pattern instanceof RegExp) return pattern;
  if (Array.isArray(pattern) && pattern.length > 0) {
    return new RegExp(pattern.map((p) => (p instanceof RegExp ? p.source : escapeRegExp(String(p)))).join('|'), 'i');
  }
  if (typeof pattern === 'string' && pattern.length > 0) {
    return new RegExp(escapeRegExp(pattern), 'i');
  }
  return fallback;
}

/**
 * Collects stable navigation target descriptors ({ text, href }) before clicking,
 * avoiding stale DOM index drift from mutating `nth(i)` loops.
 */
async function collectStableNavTargets(page, baseUrl, navRegex) {
  const rawTargets = await page.evaluate(() => {
    const selectors = [
      'nav a, nav button',
      'aside a, aside button',
      'header a, header button',
      '[role="navigation"] a, [role="navigation"] button',
      'a, button',
    ];
    const seen = new Set();
    const results = [];
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        const href = el.tagName === 'A' ? el.getAttribute('href') : null;
        if (!text && !href) continue;
        const key = `${text}::${href || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        results.push({ text, href });
      }
    }
    return results;
  });

  const filtered = [];
  const dedup = new Set();
  for (const t of rawTargets) {
    const hay = `${t.text} ${t.href || ''}`;
    if (!navRegex.test(hay)) continue;
    const key = t.href ? `href:${t.href}` : `text:${t.text.toLowerCase()}`;
    if (dedup.has(key)) continue;
    dedup.add(key);

    let resolvedHref = null;
    if (t.href && !t.href.startsWith('#') && !t.href.startsWith('javascript:')) {
      try {
        const u = new URL(t.href, baseUrl);
        if (u.origin === new URL(baseUrl).origin) {
          resolvedHref = u.toString();
        }
      } catch {
        // Ignore malformed href
      }
    }
    filtered.push({ text: t.text, href: resolvedHref });
    if (filtered.length >= 12) break;
  }

  return filtered;
}

async function visitNavTarget(page, target) {
  if (target.text) {
    const exactRegex = new RegExp(`^\\s*${escapeRegExp(target.text)}\\s*$`, 'i');
    const navMatch = page.locator('nav a, nav button, aside a, aside button, header a, header button, a, button')
      .filter({ hasText: exactRegex })
      .first();
    if ((await navMatch.count()) > 0 && (await navMatch.isVisible().catch(() => false))) {
      await navMatch.click().catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(250);
      return true;
    }
  }
  if (target.href) {
    await page.goto(target.href, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(250);
    return true;
  }
  return false;
}

/**
 * Navigates through stable nav targets until `textPattern` is visible in the page body.
 */
export async function navigateToMatchingView(page, baseUrl, { textPattern, navKeywords } = {}) {
  const matchRegex = toRegExp(textPattern, /.+/);
  const navRegex = toRegExp(navKeywords, /RATT|Event|Training|Schedule|Jadwal|Approval|Audit/i);

  const checkCurrent = async () => {
    const bodyText = await page.locator('body').innerText().catch(() => '');
    return matchRegex.test(bodyText);
  };

  if (await checkCurrent()) return true;

  const targets = await collectStableNavTargets(page, baseUrl, navRegex);
  for (const target of targets) {
    const visited = await visitNavTarget(page, target);
    if (!visited) continue;
    if (await checkCurrent()) return true;
  }

  return false;
}

async function triggerButtonDownload(page, btnLocator) {
  const count = await btnLocator.count();
  for (let i = 0; i < count; i++) {
    const candidate = btnLocator.nth(i);
    if (!(await candidate.isVisible().catch(() => false))) continue;
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 10000 }),
      candidate.click(),
    ]);
    const dlPath = await download.path();
    assert.ok(dlPath, 'Downloaded PDF path must exist');
    return fs.readFileSync(dlPath);
  }
  return null;
}

/**
 * Resiliently locates and downloads a client-side PDF matching `buttonPattern`:
 * 1. Collects stable navigation targets (avoiding stale `nth(i)` loops over mutating DOM).
 * 2. On each view, if `eventCode` or `trainingTitle` is present in a row/card, checks for
 *    `buttonPattern` inside that row/card first, and if not immediately visible, drills into
 *    the matching row/card (clicking a detail/view link or the row itself) before looking for
 *    `buttonPattern`.
 * 3. Falls back to a page-level `buttonPattern` button if no row/card matched.
 * 4. Returns the downloaded PDF bytes as a `Buffer` (or `null` if not found).
 */
export async function findAndDownloadPdf(
  page,
  baseUrl,
  { buttonPattern, eventCode, trainingTitle, navKeywords } = {}
) {
  const btnRegex = toRegExp(buttonPattern, /Audit Package|DR\/FM\/05|DR\/FM\/07|DR\/FM\/08|Download PDF/i);
  const navRegex = toRegExp(navKeywords, /RATT|Event|Training|Approval|Audit|Dokumen|PDF/i);

  const needles = [];
  if (eventCode) needles.push(String(eventCode));
  if (trainingTitle) {
    const t = String(trainingTitle);
    needles.push(t.length > 42 ? t.slice(0, 42) : t);
  }

  const tryDownloadOnCurrentView = async () => {
    // 1. If we know the eventCode/trainingTitle, target that specific event row/card first
    for (const needle of needles) {
      const container = page
        .locator('tr, li, article, [data-event-id], [data-event-code], [role="row"], [role="listitem"], .card')
        .filter({ hasText: needle })
        .first();

      if ((await container.count()) > 0 && (await container.isVisible().catch(() => false))) {
        // 1a. Check if the target PDF button is directly inside this row/card
        const inRowBtn = container.locator('button, a').filter({ hasText: btnRegex });
        const inRowPdf = await triggerButtonDownload(page, inRowBtn);
        if (inRowPdf) return inRowPdf;

        // 1b. Otherwise drill into the event detail view from this row/card
        const drillBtn = container
          .locator('a, button')
          .filter({ hasText: /Detail|View|Open|Lihat|Buka|Manage|Kelola|Audit|PDF|Approvals?/i })
          .first();
        if ((await drillBtn.count()) > 0 && (await drillBtn.isVisible().catch(() => false))) {
          await drillBtn.click().catch(() => {});
        } else {
          const anyLink = container.locator('a, button').first();
          if ((await anyLink.count()) > 0 && (await anyLink.isVisible().catch(() => false))) {
            await anyLink.click().catch(() => {});
          } else {
            await container.click().catch(() => {});
          }
        }
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(300);

        // 1c. Check for the target PDF button on the drilled-in detail view
        const detailBtn = page.locator('button, a').filter({ hasText: btnRegex });
        const detailPdf = await triggerButtonDownload(page, detailBtn);
        if (detailPdf) return detailPdf;
      }
    }

    // 2. Direct page-level match (e.g., already on Event Detail or Approvals page)
    const directBtn = page.locator('button, a').filter({ hasText: btnRegex });
    return triggerButtonDownload(page, directBtn);
  };

  // Check current view first
  const initialPdf = await tryDownloadOnCurrentView();
  if (initialPdf) return initialPdf;

  // Collect stable nav targets before iterating
  const targets = await collectStableNavTargets(page, baseUrl, navRegex);
  for (const target of targets) {
    const visited = await visitNavTarget(page, target);
    if (!visited) continue;
    const pdf = await tryDownloadOnCurrentView();
    if (pdf) return pdf;
  }

  return null;
}
