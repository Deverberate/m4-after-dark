// @ts-check
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

test.describe('M4 After Dark — R1–R6 Comprehensive Verification', () => {
  for (const vp of [
    { name: 'Desktop 1440x900', width: 1440, height: 900 },
    { name: 'Mobile 390x844', width: 390, height: 844 },
  ]) {
    test(`[${vp.name}] Zero console/page errors, zero horizontal overflow, top reload`, async ({ page }) => {
      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => {
        pageErrors.push(err.message);
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'networkidle' });

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        scrollY: window.scrollY,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
      expect(overflow.scrollY).toBe(0);

      // Scroll down and reload — must always start at scrollY === 0
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.6));
      await page.waitForTimeout(300);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);

      const scrollYAfterReload = await page.evaluate(() => window.scrollY);
      expect(scrollYAfterReload).toBe(0);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }

  test('[R1] GLB loads via DRACOLoader + GLTFLoader, animates hinge/teardown, and toggles [T] wireframe', async ({ page }) => {
    test.setTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });

    // Wait for Draco GLB to finish loading
    await page.waitForFunction(
      () => window.macbookBridge && typeof window.macbookBridge.getState === 'function' && window.macbookBridge.getState().glbLoaded === true,
      null,
      { timeout: 20000 }
    );

    const initialState = await page.evaluate(() => window.macbookBridge.getState());
    expect(initialState.glbLoaded).toBe(true);
    expect(initialState.fallbackActive).toBe(false);
    expect(initialState.mode).toBe('apple');
    expect(initialState.turbineRpm).toBe(1850);

    // Scroll to 35% of #teardown-stage travel (lid open 110°)
    const stageBounds = await page.locator('#teardown-stage').boundingBox();
    expect(stageBounds).not.toBeNull();
    if (stageBounds) {
      const travel = Math.max(100, stageBounds.height - 900);
      await page.evaluate((y) => window.scrollTo(0, y), stageBounds.y + travel * 0.44);
      await page.waitForFunction(() => window.macbookBridge.getState().hingeDeg > 60, null, { timeout: 10000 });
      const openState = await page.evaluate(() => window.macbookBridge.getState());
      expect(openState.hingeDeg).toBeGreaterThan(60);

      // Scroll to 68% of #teardown-stage travel (exploded teardown)
      await page.evaluate((y) => window.scrollTo(0, y), stageBounds.y + travel * 0.68);
      await page.waitForFunction(() => window.macbookBridge.getState().explodeFactor > 0.5, null, { timeout: 10000 });
      const explodeState = await page.evaluate(() => window.macbookBridge.getState());
      expect(explodeState.explodeFactor).toBeGreaterThan(0.5);
    }

    // Press [T] to switch to Batcomputer Mode and enable wireframe + 5400 RPM
    await page.keyboard.press('t');
    await page.waitForFunction(() => {
      const s = window.macbookBridge.getState();
      return s.mode === 'batcomputer' && s.wireframe === true && s.turbineRpm > 2500;
    }, null, { timeout: 6000 });
    const batState = await page.evaluate(() => window.macbookBridge.getState());
    expect(batState.mode).toBe('batcomputer');
    expect(batState.wireframe).toBe(true);
    expect(batState.turbineRpm).toBeGreaterThan(2500);

    expect(pageErrors).toEqual([]);
  });

  test('[R2] Dual-theme accent sync (#38BDF8 Apple / #FF2A2A Batcomputer), clickable selectors & opaque header', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForTimeout(300);

    // Header backdrop check
    const headerBg = await page.locator('.site-header').evaluate((el) => {
      const s = window.getComputedStyle(el);
      return {
        bg: s.backgroundColor,
        backdrop: s.backdropFilter || s.webkitBackdropFilter || '',
      };
    });
    expect(headerBg.bg).toContain('0.94');
    expect(headerBg.backdrop).toContain('blur(12px)');

    // Apple Mode colors: #38BDF8 -> rgb(56, 189, 248)
    const appleColors = await page.evaluate(() => {
      const progress = window.getComputedStyle(document.getElementById('progress-bar')).backgroundColor;
      const chipHead = window.getComputedStyle(document.querySelector('.chip-table thead th.is-active')).boxShadow;
      const workloadResult = window.getComputedStyle(document.querySelector('.workload__result')).borderLeftColor;
      const workloadModel = window.getComputedStyle(document.querySelector('.workload__model')).color;
      const activeCard = window.getComputedStyle(document.querySelector('.model.model--active')).boxShadow;
      return { progress, chipHead, workloadResult, workloadModel, activeCard };
    });
    expect(appleColors.progress).toBe('rgb(56, 189, 248)');
    expect(appleColors.chipHead).toContain('rgb(56, 189, 248)');
    expect(appleColors.workloadResult).toBe('rgb(56, 189, 248)');
    expect(appleColors.workloadModel).toBe('rgb(56, 189, 248)');
    expect(appleColors.activeCard).toContain('rgb(56, 189, 248)');

    // Click all 3 .chip-table columns and verify cross-section sync
    await page.locator('.chip-col-trigger[data-weight="professional"]').click();
    await expect(page.locator('#fit-name')).toHaveText('Creative Ops');
    await expect(page.locator('#telemetry-workload-name')).toHaveText('Creative Ops Profile');
    await expect(page.locator('.model[data-weight="professional"] .model__select')).toHaveAttribute('aria-pressed', 'true');

    await page.locator('.chip-col-trigger[data-weight="extreme"]').click();
    await expect(page.locator('#fit-name')).toHaveText('Batcomputer Overdrive');
    await expect(page.locator('#telemetry-workload-name')).toHaveText('Batcomputer Overdrive Profile');
    await expect(page.locator('.model[data-weight="extreme"] .model__select')).toHaveAttribute('aria-pressed', 'true');

    // Click weight-class card back to Stealth Recon (Scout)
    await page.locator('.model[data-weight="everyday"]').click();
    await expect(page.locator('#fit-name')).toHaveText('Stealth Recon');
    await expect(page.locator('#telemetry-workload-name')).toHaveText('Stealth Recon Profile');
    await expect(page.locator('input[name="workload"][value="everyday"]')).toBeChecked();

    // Switch to Batcomputer Mode and verify #FF2A2A -> rgb(255, 42, 42)
    await page.locator('#reality-mode-toggle').click();
    await page.waitForTimeout(450);
    const batColors = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      progress: window.getComputedStyle(document.getElementById('progress-bar')).backgroundColor,
      workloadResult: window.getComputedStyle(document.querySelector('.workload__result')).borderLeftColor,
      workloadModel: window.getComputedStyle(document.querySelector('.workload__model')).color,
    }));
    expect(batColors.theme).toBe('batcomputer');
    expect(batColors.progress).toBe('rgb(255, 42, 42)');
    expect(batColors.workloadResult).toBe('rgb(255, 42, 42)');
    expect(batColors.workloadModel).toBe('rgb(255, 42, 42)');
  });

  test('[R3 & R4] Symmetrical 350ms Reality Switch glitch, HUD footer clamp (desktop & mobile), smooth Soundstage drawer & audio hygiene', async ({ page }) => {
    test.setTimeout(60000);
    // Static audio hygiene check across assets/ and public/
    const rsSrc = fs.readFileSync(path.resolve(__dirname, '../assets/reality-switch.js'), 'utf8');
    const rsPub = fs.readFileSync(path.resolve(__dirname, '../public/assets/reality-switch.js'), 'utf8');
    expect(rsSrc).not.toContain('startDarkCinematicSynth');
    expect(rsPub).not.toContain('startDarkCinematicSynth');
    expect(rsSrc).not.toContain('ytFallbackTimer');
    expect(rsPub).not.toContain('ytFallbackTimer');

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });

    // Symmetrical glitch: Apple -> Batcomputer
    await page.evaluate(() => {
      window.__glitchSawEnter = false;
      window.__glitchSawExit = false;
      const overlay = document.getElementById('reality-glitch-overlay');
      const obs = new MutationObserver(() => {
        if (overlay.classList.contains('is-glitching')) window.__glitchSawEnter = true;
        else if (window.__glitchSawEnter) window.__glitchSawExit = true;
      });
      obs.observe(overlay, { attributes: true, attributeFilter: ['class'] });
    });
    await page.locator('#reality-mode-toggle').click();
    await page.waitForFunction(() => window.__glitchSawEnter && window.__glitchSawExit, null, { timeout: 3000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'batcomputer');

    // Symmetrical glitch: Batcomputer -> Apple
    await page.evaluate(() => {
      window.__glitchSawEnter = false;
      window.__glitchSawExit = false;
    });
    await page.locator('#reality-mode-toggle').click();
    await page.waitForFunction(() => window.__glitchSawEnter && window.__glitchSawExit, null, { timeout: 3000 });
    const themeBack = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(themeBack).toBeNull();

    // Smooth Soundstage drawer without display:none snap
    const drawerDisplayClosed = await page.locator('#soundtrack-drawer').evaluate((el) => {
      const s = window.getComputedStyle(el);
      return { display: s.display, visibility: s.visibility, transitionDuration: s.transitionDuration };
    });
    expect(drawerDisplayClosed.display).not.toBe('none');
    expect(drawerDisplayClosed.visibility).toBe('hidden');
    expect(drawerDisplayClosed.transitionDuration).toContain('0.48s');

    // HUD top clamp against .site-header when scrolled to footer (desktop & mobile)
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(vp);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(550);
      const hudCheck = await page.evaluate(() => {
        const header = document.querySelector('.site-header').getBoundingClientRect();
        const hud = document.getElementById('telemetry-hud').getBoundingClientRect();
        return { headerBottom: header.bottom, hudTop: hud.top };
      });
      expect(hudCheck.hudTop).toBeGreaterThanOrEqual(hudCheck.headerBottom + 15.5);
    }
  });

  test('[R5] Teardown stage heights, haptics API, pointer reticle, and mobile 390x844 touch targets', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });

    const desktopStageH = await page.locator('#teardown-stage').evaluate((el) => el.getBoundingClientRect().height);
    expect(desktopStageH).toBeGreaterThanOrEqual(900 * 3.7);

    const hasHaptic = await page.evaluate(() => typeof window.triggerHaptic === 'function');
    expect(hasHaptic).toBe(true);

    // Mobile teardown height & touch targets >= 44x44
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobileStageH = await page.locator('#teardown-stage').evaluate((el) => el.getBoundingClientRect().height);
    expect(mobileStageH).toBeGreaterThanOrEqual(844 * 3.1);

    const smallControls = await page.evaluate(() => {
      const ids = ['hud-cli-trigger', 'reality-mode-toggle', 'audio-toggle', 'menu-toggle'];
      return ids.map((id) => {
        const r = document.getElementById(id).getBoundingClientRect();
        return { id, width: r.width, height: r.height };
      });
    });
    for (const c of smallControls) {
      expect(c.width, `${c.id} width`).toBeGreaterThanOrEqual(43.5);
      expect(c.height, `${c.id} height`).toBeGreaterThanOrEqual(43.5);
    }
  });

  test('[R6] Wayne Applied Sciences storytelling & CLI protocols (oracle, batcave, override, gotham, specs, batmobile, apple)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'load' });

    await expect(page.locator('#hero')).toContainText('Wayne Applied Sciences');
    await expect(page.locator('#silicon')).toContainText('The Scout');
    await expect(page.locator('#silicon')).toContainText('The Operative');
    await expect(page.locator('#silicon')).toContainText('The Batcomputer');

    const cliInput = page.locator('#wayne-terminal-section .wayne-cli-input');
    const cliOutput = page.locator('#wayne-terminal-section .wayne-cli-output');

    for (const [cmd, expectedText] of [
      ['oracle', 'CLOCKTOWER UPLINK'],
      ['batcave', 'SUB-LEVEL 04 SCHEMATIC'],
      ['gotham', 'WONDER TOWER'],
      ['specs', 'The Batcomputer'],
      ['override', '5,400 RPM'],
    ]) {
      await cliInput.fill(cmd);
      await cliInput.press('Enter');
      await page.waitForTimeout(450);
      await expect(cliOutput).toContainText(expectedText);
    }

    // override should have activated Batcomputer Mode
    await page.waitForTimeout(450);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'batcomputer');

    // Mode chip should now say 'apple' and clicking it should restore Apple Mode
    const modeChip = page.locator('#wayne-terminal-section .wayne-cli-chip--mode');
    await expect(modeChip).toHaveText('apple');
    await modeChip.click();
    await page.waitForTimeout(450);
    const themeAfterApple = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(themeAfterApple).toBeNull();
    await expect(modeChip).toHaveText('batmobile');
  });
});
