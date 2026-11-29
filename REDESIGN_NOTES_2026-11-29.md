# M4 After Dark — Story Layout Redesign (2026-11-29)

## Backup / rollback

Full pre-redesign copy saved at:

`BACKUP_BEFORE_REDESIGN_2026-11-29/`

It contains `index.html`, `CNAME`, `robots.txt`, `sitemap.xml`, `llms.txt`, `assets/`, `public/`, and `scripts/`.

To roll back completely:

```bash
cp -R BACKUP_BEFORE_REDESIGN_2026-11-29/. .
node scripts/build.js
```

That backup already includes the earlier disclaimer cleanup and 360° scroll fix; it only excludes this story-layout pass.

## Files changed

- `index.html`
  - Added the three-beat hero hook.
  - Added `assets/layout.js` to the deferred script list.
  - Replaced the audio symbol with inline speaker/wave/slash paths.
  - Fixed audio button accessible names to match the visible `Audio: On` / `Audio: Off` label.
- `assets/styles.css`
  - Added the `STORY LAYOUT V2` block at the end.
- `assets/main.js`
  - Audio `aria-label` now uses `Audio: On` / `Audio: Off` so it matches the visible label.
- `assets/layout.js` — **new**
  - Builds the chapter rail, chapter markers, active-chapter tracking, progress line, and next-chapter links.
- `public/`
  - Rebuilt with `node scripts/build.js`; source and deploy copy are in sync.

## What changed visually

1. **Audio icon now has real states**
   - Off: speaker + slash, neutral white.
   - On: speaker + sound waves, blue accent stroke.
   - Accessible name and `aria-pressed` stay in sync.

2. **Desktop chapter rail** (`>=1181px`)
   - Fixed left rail with 9 chapters: Field Report, Teardown, CLI, Machine, Silicon, Proof, Armor, Spec Ledger, Operating Profiles.
   - Active chapter highlights in blue; the vertical line fills with scroll progress.
   - Labels expand on hover/active state.

3. **Hero hook**
   - New `THE SHORT VERSION` card above the CTAs.
   - Promise: “Three reveals in one scroll: flip the reality, tear down the machine, open the terminal. Stay for all three.”
   - Three compact chips: `01 MODE SWITCH`, `02 TEARDOWN`, `03 CLI`.

4. **Section chapter markers**
   - Every major section now shows `SEC|0x — LABEL` with a short accent rule.
   - The 3D stage is excluded so the WebGL view stays clean.

5. **Explicit next-chapter handoffs**
   - 6 quiet bottom-right cards link to the next chapter.
   - The hero and 3D teardown stage are intentionally skipped so neither the hero image nor the scrubber/HUD is covered.

6. **Stronger section rhythm**
   - More vertical breathing room, larger section headings, and subtle spotlight gradients per section.
   - Existing grids, pins, terminal, benchmark controls, spec drawer, and 3D scrubber were not replaced.

7. **Responsive and motion behavior**
   - Rail hidden below 1181px.
   - Below 767px: tighter section spacing, smaller marker placement, and full-width next-chapter cards.
   - Reduced-motion and `html.motion-off` disable the new transitions.

## Verification

- `node --check` passed on `layout.js`, `main.js`, and `macbook-3d.js`.
- `node scripts/build.js` completed.
- Lighthouse: **Accessibility 1.0 / Best Practices 1.0 / SEO 1.0**, zero failures.
- Clicking a next-chapter card scrolls to the target section and updates the active chapter.
- Audio toggle verified: off → slash, on → waves + blue stroke, back → slash.
- Full legal disclaimer text is still present behind `Full legal text`.
- Live `mac4.embarko.app` was still unchanged at this stage; the later deploy section records the production update.

## Note

The only console messages seen during automated interaction were expected `navigator.vibrate` warnings caused by synthetic clicks without a real user gesture. They are not page errors and do not appear from normal tapping.

## Follow-up pass (same day)

- **Hero image no longer covered:** the `NEXT` card was removed from `#hero`; the existing Launch Teardown CTA and hero hook remain.
- **Terminal scroll pass-through:** `.wayne-cli-output` no longer uses `overscroll-behavior: contain`. `terminal.js` now applies `data-lenis-prevent` only while the terminal actually has scrollable content and is not already at the edge in the wheel/touch direction. Empty or short output therefore hands the wheel/swipe straight back to the page.
- **Unified `SEC|xx` language:** section markers, section head labels, the hero coordinate, tactical-menu tags, telemetry HUD, `site-config.js`, `main.js`, rail items, and next-chapter eyebrows all use the same `SEC|01`, `SEC|01A`, `SEC|01B`, `SEC|02`…`SEC|07` scheme. Redundant `SEC // 02`-style tags were removed from section heads.
- **FAQ answer rewritten:** now a plain first-person answer — “I use a MacBook Air M4 myself, and I wanted to build the teardown I wished existed for my own laptop…” — while keeping the Batman layer clearly framed as story wrapper.

Verified again after the follow-up: build + syntax checks passed, Lighthouse **1.0 / 1.0 / 1.0** with zero failures, empty terminal wheel moved the page `4369 → 4568`, long terminal output engaged the Lenis lock, and at the bottom edge the lock released and the page moved `4576 → 4773`.

## Teardown hint pass

- Kept the existing pill-shaped hint, but made it a compact interaction cheat sheet: `TAP COMPONENT TO INSPECT · 03 EXPLODED = INSIDE · T = APPLE/BAT · DRAG = ORBIT`.
- Added a shorter mobile variant: `TAP = INSPECT · 03 = INSIDE · T = MODE · DRAG = ORBIT`.
- Updated the orbit hint text in `macbook-3d.js` to preserve both variants instead of replacing the whole hint contents.
- Reduced pill padding/font/letter-spacing so it stays subtle and does not cover the model.

Verified: build + syntax checks passed, Lighthouse **1.0 / 1.0 / 1.0** with zero failures, desktop hint is a single 515×28 px pill at teardown progress ~0.60, compact variant fits a 390 px viewport, and no console errors.

**Visibility fix:** the hint was initially only shown during the `0.45–0.80` exploded-scroll band, so it looked absent when the teardown first appeared. It now shows whenever the teardown stage is active, hides before/after the stage, and also works on deep links where the route temporarily owns the camera. Verified on both `localhost:4321/` and `localhost:4321/?workload=professional#/scene/teardown-stage/rest`.

## Production deploy (2026-11-29)

- Rebuilt `public/` with `node scripts/build.js`.
- Published the same folder to `https://mac4.surge.sh` via Surge CLI.
- Redeployed the same app name `mac4` to Embarko with version `m4-story-v2-20261129`; Embarko returned `status: live` and `action: updated`.
- Verified `https://mac4.embarko.app` now serves the new copy: `T = APPLE/BAT`, `SEC|01`, and the rewritten first-person FAQ answer are present in the live HTML.
- Browser check on the live URL confirmed the teardown hint visible, the 3D canvas present, and the deep link route active.

## Chapter rail simplification (same day)

- Removed the permanent `SEC|xx` text and the short horizontal lines from the left-hand chapter rail.
- Kept the single 1 px vertical progress line and converted each chapter into a 16 px-wide hover target on that line.
- Hovering or keyboard-focusing a chapter now reveals a compact tooltip with `SEC|xx` and the chapter label; it is hidden by default.
- Fixed the tooltip width so the full label is readable instead of collapsing to padding width.

Rebuilt and published again to `mac4.surge.sh` and redeployed Embarko app `mac4` as `m4-story-v2-rail-hover-20261129` (`status: live`, `action: updated`). Live verification: tooltip opacity `0` at rest, `1` on hover, zero visible horizontal rail lines, and no console errors.

## Remove next-chapter cards (same day)

- Deleted the floating `NEXT · SEC|xx / CHAPTER` handoff cards from every section.
- Kept the `SEC|xx` chapter markers and the hover-only left rail.
- Removed the related `.chapter-next` CSS, mobile overrides, and reduced-motion/motion-off rules.

Rebuilt and published again to `mac4.surge.sh` and redeployed Embarko app `mac4` as `m4-story-v2-no-next-cards-20261129` (`status: live`, `action: updated`). Live verification: `0` `.chapter-next` elements, no `NEXT · SEC|` text, chapter markers and rail intact, no console errors.
