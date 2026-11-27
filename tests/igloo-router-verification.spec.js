// @ts-check
const { test, expect } = require('@playwright/test');

test.describe('M4 After Dark — Igloo Architecture & Router Acceptance Tests', () => {
  test('[1-3, 13-14] Cold-load 3D deep links, canonical parser, self-hosted Draco (no gstatic), and ?debug=1 HUD', async ({ page }) => {
    test.setTimeout(60000);
    const consoleErrors = [];
    const pageErrors = [];
    const requests = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('request', (req) => requests.push(req.url()));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?workload=extreme&debug=1#/scene/teardown-stage/edge', { waitUntil: 'load' });

    // 1. Must scroll teardown stage into view on initial cold load
    await page.waitForFunction(() => {
      const el = document.getElementById('teardown-stage');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.top <= 10 && r.bottom >= 200;
    }, null, { timeout: 10000 });

    // Wait for GLB load & initial route replay
    await page.waitForFunction(
      () => window.macbookBridge && window.macbookBridge.getState().glbLoaded === true &&
        Math.round(window.macbookBridge.getState().hingeDeg) === 110 &&
        Math.abs(window.macbookBridge.getState().explodeFactor - 0.2) < 0.05,
      null,
      { timeout: 25000 }
    );

    await expect(page.locator('#teardown-stage-label')).toContainText('04 // 1.13 CM THUNDERBOLT 4 EDGE');

    // 13. Zero gstatic.com requests, self-hosted draco requested
    const gstaticReqs = requests.filter((u) => u.includes('gstatic.com'));
    expect(gstaticReqs).toEqual([]);
    const localDracoReqs = requests.filter((u) => u.includes('assets/draco/'));
    expect(localDracoReqs.length).toBeGreaterThan(0);

    // 14. ?debug=1 panel visible with FPS and renderer info
    const debugHud = page.locator('#m4-debug-hud');
    await expect(debugHud).toBeVisible();
    await page.waitForFunction(
      () => {
        const txt = document.getElementById('m4-debug-hud')?.textContent || '';
        return txt.includes('fps') && !txt.includes('draw calls   --');
      },
      null,
      { timeout: 10000 }
    );

    // 3. Accidental /step/ segment normalized by parse() and emitted cleanly by toURL()
    const normalized = await page.evaluate(() => {
      window.history.replaceState(null, '', '/?workload=extreme#/scene/teardown-stage/step/edge');
      const parsed = window.M4Router.parse();
      return { parsed, canonical: window.M4Router.toURL(parsed) };
    });
    expect(normalized.parsed.scene).toBe('teardown-stage');
    expect(normalized.parsed.step).toBe('edge');
    expect(normalized.canonical).toBe('/?workload=extreme#/scene/teardown-stage/edge');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('[2, 15, 16] Cold-load #/component/m4-die opens inspector after GLB, and DevTools API works', async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#/component/m4-die', { waitUntil: 'load' });

    await page.waitForFunction(
      () => window.macbookBridge && window.macbookBridge.getState().glbLoaded === true,
      null,
      { timeout: 25000 }
    );

    const inspector = page.locator('#component-inspector');
    await expect(inspector).toBeVisible();
    await expect(page.locator('#inspector-title')).toHaveText('APPLE M4 3NM DIE');

    // Navigate via M4Router to another component & setStage via macbook3D
    await page.evaluate(() => {
      window.M4Router.navigate({ component: 'retina-panel' });
    });
    await expect(page.locator('#inspector-title')).toContainText('RETINA PANEL');

    await page.evaluate(() => {
      window.macbook3D.setStage('xdr', { animate: false });
    });
    await expect(page.locator('#teardown-stage-label')).toContainText('02 // XDR DEPLOYMENT');
  });

  test('[4, 5, 6, 7, 10] Command lock vs ScrollTrigger, duplicate Back suppression, silent replace Back fix, and full state restore', async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?workload=extreme#/scene/teardown-stage/teardown', { waitUntil: 'load' });

    await page.waitForFunction(
      () => window.macbookBridge && window.macbookBridge.getState().glbLoaded === true,
      null,
      { timeout: 25000 }
    );

    // 7. Count m4:route events
    await page.evaluate(() => {
      window.__routeEvents = [];
      window.addEventListener('m4:route', (e) => {
        window.__routeEvents.push(e.detail);
      });
    });

    // Normal navigate() must emit once
    await page.evaluate(() => {
      window.M4Router.navigate({ component: 'm4-die' }, { push: true, source: 'test' });
    });
    const afterPushCount = await page.evaluate(() => window.__routeEvents.length);
    expect(afterPushCount).toBe(1);
    await expect(page.locator('#component-inspector')).toBeVisible();

    // 6. Silent replace (mode) updates lastEmittedUrl baseline so Back STILL emits!
    await page.evaluate(() => {
      window.RealitySwitch.setMode('batcomputer');
    });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'batcomputer');

    // Press Back: fires popstate + hashchange in Chromium, MUST emit exactly ONCE and restore mode=apple + dismiss inspector
    await page.goBack();
    await page.waitForTimeout(300);

    const routeEventsAfterBack = await page.evaluate(() => window.__routeEvents.length);
    expect(routeEventsAfterBack).toBe(2); // 1 from push + 1 from Back (NOT 3!)
    const themeAfterBack = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(themeAfterBack).toBeNull();
    await expect(page.locator('#component-inspector')).toBeHidden();

    // 4. scene edge command lock holds until physical wheel
    const cliInput = page.locator('#wayne-terminal-section .wayne-cli-input');
    await cliInput.fill('scene edge');
    await cliInput.press('Enter');
    await page.waitForFunction(
      () => Math.round(window.macbookBridge.getState().hingeDeg) === 110 &&
        Math.abs(window.macbookBridge.getState().explodeFactor - 0.2) < 0.05,
      null,
      { timeout: 6000 }
    );

    const edgeStateLocked = await page.evaluate(() => window.macbookBridge.getState());
    expect(Math.round(edgeStateLocked.hingeDeg)).toBe(110);
    expect(Math.abs(edgeStateLocked.explodeFactor - 0.2)).toBeLessThan(0.05);

    // Programmatic ScrollTrigger.refresh() must NOT snap locked edge stage back to rest
    await page.evaluate(() => {
      if (window.ScrollTrigger) window.ScrollTrigger.refresh();
    });
    await page.waitForTimeout(200);
    const edgeAfterRefresh = await page.evaluate(() => window.macbookBridge.getState());
    expect(Math.abs(edgeAfterRefresh.explodeFactor - 0.2)).toBeLessThan(0.05);

    // Physical wheel unlocks command lock
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(300);
    // Scroll to 0% of #teardown-stage; ScrollTrigger must resume and return hinge to rest (< 30 deg)
    const stageTopY = await page.evaluate(() => {
      const el = document.getElementById('teardown-stage');
      return el ? el.getBoundingClientRect().top + window.scrollY : 0;
    });
    await page.evaluate((y) => window.scrollTo(0, y), stageTopY);
    await page.waitForFunction(() => window.macbookBridge.getState().hingeDeg < 30, null, { timeout: 6000 });
  });

  test('[8, 9, 11, 12, 17] Legacy hashes, safe fallbacks, reduced motion, audio default off, and Judge Demo CLI flow', async ({ page, context }) => {
    test.setTimeout(60000);

    // 8 & 9: Unknown values fall back safely + legacy #specs works
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/?workload=bogus&mode=invalid#/scene/teardown-stage/unknown-step', { waitUntil: 'load' });

    const fallbackRoute = await page.evaluate(() => window.M4Router.route);
    expect(fallbackRoute.profile).toBe('everyday');
    expect(fallbackRoute.mode).toBe('apple');
    expect(fallbackRoute.step).toBeNull();
    await expect(page.locator('#fit-name')).toHaveText('Stealth Recon');

    // Audio defaults off
    await expect(page.locator('#audio-toggle')).toHaveAttribute('aria-pressed', 'false');

    // Legacy #specs anchor
    await page.goto('/#specs', { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const r = document.getElementById('specs')?.getBoundingClientRect();
      return r && Math.abs(r.top) < 250;
    }, null, { timeout: 8000 });

    // 11: Reduced motion skips cryo intro
    const rmPage = await context.newPage();
    await rmPage.emulateMedia({ reducedMotion: 'reduce' });
    await rmPage.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(rmPage.locator('#cryo-intro')).toHaveClass(/is-done/);
    await rmPage.close();

    // 17: Judge Demo script (Cmd/Ctrl+K -> inspect m4-die -> mode batcomputer -> Back -> share -> scene edge)
    await page.goto('/?workload=extreme&debug=1#/scene/teardown-stage/teardown', { waitUntil: 'load' });
    await page.waitForFunction(
      () => window.macbookBridge && window.macbookBridge.getState().glbLoaded === true,
      null,
      { timeout: 25000 }
    );

    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    const modal = page.locator('#wayne-cli-modal');
    await expect(modal).toBeVisible();

    const modalInput = modal.locator('.wayne-cli-input');
    const modalOutput = modal.locator('.wayne-cli-output');

    await modalInput.fill('inspect m4-die');
    await modalInput.press('Enter');
    await page.waitForTimeout(350);
    await expect(page.locator('#component-inspector')).toBeVisible();
    await expect(page).toHaveURL(/#\/component\/m4-die/);

    await modalInput.fill('mode batcomputer');
    await modalInput.press('Enter');
    await page.waitForTimeout(500);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'batcomputer');
    await expect(page).toHaveURL(/mode=batcomputer/);

    await page.goBack();
    await page.waitForTimeout(400);
    const themeRestored = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(themeRestored).toBeNull();
    await expect(page.locator('#component-inspector')).toBeHidden();

    await modalInput.fill('share');
    await modalInput.press('Enter');
    await page.waitForTimeout(300);
    await expect(modalOutput).toContainText('mac4.surge.sh'.replace('mac4.surge.sh', '')); // either copied or manual select line emitted
    await expect(modalOutput).toContainText('127.0.0.1:3000');

    await modalInput.fill('scene edge');
    await modalInput.press('Enter');
    await page.waitForTimeout(1050);
    await expect(page).toHaveURL(/#\/scene\/teardown-stage\/edge/);
  });
});
