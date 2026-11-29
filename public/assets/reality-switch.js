/**
 * reality-switch.js
 * Modular Apple Mode ⇄ Batcomputer Mode controller for M4 After Dark.
 * - Tactile header switch + [T] keyboard shortcut (ignoring inputs/textareas)
 * - 350ms chromatic aberration + scanline glitch flash
 * - Zero-asset Web Audio API synthesizer respecting existing Audio: Off/On state
 */
(function () {
  'use strict';

  const GLITCH_DURATION_MS = 350;
  let audioCtx = null;
  let isTransitioning = false;

  // Global mobile & Brave AudioContext unlocker on first user gesture
  function unlockGlobalAudio() {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }
  ['touchstart', 'pointerdown', 'click'].forEach((evt) => {
    document.addEventListener(evt, unlockGlobalAudio, { once: true, passive: true });
  });

  /**
   * Respects the existing Audio: Off / On toggle state (#audio-toggle / [data-audio-toggle]).
   */
  function isHostAudioEnabled() {
    if (typeof window.audioEnabled === 'boolean') {
      return window.audioEnabled;
    }

    const audioBtn = document.querySelector(
      '#audio-toggle, [data-audio-toggle]'
    );
    if (audioBtn) {
      if (audioBtn.getAttribute('aria-pressed') === 'true') {
        return true;
      }
      if (audioBtn.getAttribute('aria-pressed') === 'false') {
        return false;
      }
      const text = (audioBtn.textContent || '').toLowerCase();
      if (text.includes('off') || text.includes('muted')) {
        return false;
      }
    }

    return false;
  }

  function getAudioContext() {
    if (window.__wayneAudioCtx) {
      audioCtx = window.__wayneAudioCtx;
    }
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
        window.__wayneAudioCtx = audioCtx;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  /**
   * Clean Apple-style glass chime (two-note harmonic bell)
   */
  function playAppleChime() {
    if (!isHostAudioEnabled()) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = [880, 1318.51]; // A5 + E6

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.055;

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.48);
    });
  }

  /**
   * Deep 55Hz sub-bass thrum + high-tech sonar chirp for Batcomputer Mode
   */
  function playBatcomputerEngage() {
    if (!isHostAudioEnabled()) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. 55Hz Sub-Bass Thrum
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(55, now);
    subOsc.frequency.exponentialRampToValueAtTime(38, now + 0.36);

    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.28, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 0.45);

    // 2. High-Tech Sonar Chirp
    const chirpOsc = ctx.createOscillator();
    const chirpGain = ctx.createGain();
    chirpOsc.type = 'triangle';
    chirpOsc.frequency.setValueAtTime(1480, now + 0.04);
    chirpOsc.frequency.exponentialRampToValueAtTime(2240, now + 0.14);

    chirpGain.gain.setValueAtTime(0.0001, now + 0.04);
    chirpGain.gain.exponentialRampToValueAtTime(0.07, now + 0.055);
    chirpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    chirpOsc.connect(chirpGain);
    chirpGain.connect(ctx.destination);
    chirpOsc.start(now + 0.04);
    chirpOsc.stop(now + 0.26);
  }

  /**
   * Balanced glitch / high-voltage electricity crackle on mode switch
   */
  function playElectricGlitchCrackle() {
    if (!isHostAudioEnabled()) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = 0.28;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);

    // Sparse electrical arc impulses + light static bed
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.pow(1 - i / sampleCount, 1.4);
      const r = Math.random();
      const arc = r > 0.968 ? (Math.random() * 2 - 1) * 1.15 : (Math.random() * 2 - 1) * 0.14;
      data[i] = arc * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1600, now);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3400, now);
    bp.frequency.exponentialRampToValueAtTime(1900, now + dur);
    bp.Q.setValueAtTime(1.3, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(0.15, now + 0.014);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Subtle 115Hz -> 62Hz transformer hum under the crackle
    const buzzOsc = ctx.createOscillator();
    const buzzGain = ctx.createGain();
    buzzOsc.type = 'sawtooth';
    buzzOsc.frequency.setValueAtTime(115, now);
    buzzOsc.frequency.exponentialRampToValueAtTime(62, now + 0.22);

    const buzzLp = ctx.createBiquadFilter();
    buzzLp.type = 'lowpass';
    buzzLp.frequency.setValueAtTime(420, now);

    buzzGain.gain.setValueAtTime(0.0001, now);
    buzzGain.gain.linearRampToValueAtTime(0.055, now + 0.015);
    buzzGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    buzzOsc.connect(buzzLp);
    buzzLp.connect(buzzGain);
    buzzGain.connect(ctx.destination);
    buzzOsc.start(now);
    buzzOsc.stop(now + 0.25);
  }

  let lastRoutedMode = null;
  let lastRoutedView = null;

  function normalizeMode(mode) {
    return mode === 'batcomputer' ? 'batcomputer' : 'apple';
  }

  function normalizeView(view) {
    return (view === 'skeleton' || view === 'xray') ? 'skeleton' : 'solid';
  }

  function applyView(view, { fromRoute = false } = {}) {
    const normalized = normalizeView(view);
    lastRoutedView = normalized;
    const html = document.documentElement;
    html.setAttribute('data-view', normalized);

    const viewBtn = document.getElementById('reality-view-toggle');
    if (viewBtn) {
      viewBtn.setAttribute('aria-pressed', String(normalized === 'skeleton'));
      const text = viewBtn.querySelector('.reality-view__text');
      if (text) text.textContent = normalized === 'skeleton' ? 'X-Ray' : 'Solid';
    }

    if (!fromRoute && window.M4Router) {
      window.M4Router.navigate(
        { view: normalized },
        { replace: true, emitChange: false, source: 'view' }
      );
    }

    window.dispatchEvent(
      new CustomEvent('realityViewChange', { detail: { view: normalized } })
    );
  }

  function toggleView() {
    const current = normalizeView(document.documentElement.getAttribute('data-view'));
    applyView(current === 'skeleton' ? 'solid' : 'skeleton');
  }

  function applyMode(mode, { fromRoute = false } = {}) {
    const normalized = mode === 'batcomputer' ? 'batcomputer' : 'apple';
    lastRoutedMode = normalized;
    const html = document.documentElement;
    const toggleBtn = document.getElementById('reality-mode-toggle');
    const heroCta = document.getElementById('hero-reality-cta');
    const modesCfg = (window.M4_CONFIG && window.M4_CONFIG.modes) || {
      apple: { accent: '#0071E3' },
      batcomputer: { accent: '#FF2A2A' }
    };
    const profile = modesCfg[normalized] || modesCfg.apple;

    if (normalized === 'batcomputer') {
      html.setAttribute('data-theme', 'batcomputer');
    } else {
      html.setAttribute('data-theme', 'apple');
    }

    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (schemeMeta) {
      schemeMeta.setAttribute('content', normalized === 'batcomputer' ? 'dark' : 'light');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', normalized === 'batcomputer' ? '#020305' : '#ffffff');
    }

    if (toggleBtn) {
      toggleBtn.setAttribute('aria-pressed', String(normalized === 'batcomputer'));
    }
    if (heroCta) {
      heroCta.setAttribute('aria-pressed', String(normalized === 'batcomputer'));
      const lbl = heroCta.querySelector('.btn--reality-cta__label');
      if (lbl) {
        lbl.textContent = normalized === 'batcomputer'
          ? 'Restore Apple Mode'
          : 'Engage Batcomputer Mode';
      }
    }

    const outroTitle = document.getElementById('outro-title');
    if (outroTitle) {
      outroTitle.innerHTML = normalized === 'batcomputer'
        ? 'The night is <em>yours</em>.'
        : 'The day is <em>ours</em>.';
    }

    if (!fromRoute && window.M4Router) {
      window.M4Router.navigate(
        { mode: normalized },
        { replace: true, emitChange: false, source: 'mode' }
      );
    }

    window.dispatchEvent(
      new CustomEvent('realityModeChange', { detail: { mode: normalized, accent: profile.accent } })
    );
  }

  /**
   * Acoustic tactile keystroke / optical lens shutter click
   * Dual-stage transient click + mechanical body detent
   */
  function playAcousticLensClick() {
    if (!isHostAudioEnabled()) return;
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Transient click snap (2800 Hz down to 600 Hz in 14ms)
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'triangle';
    snapOsc.frequency.setValueAtTime(2800, now);
    snapOsc.frequency.exponentialRampToValueAtTime(600, now + 0.014);

    snapGain.gain.setValueAtTime(0.0001, now);
    snapGain.gain.exponentialRampToValueAtTime(0.12, now + 0.002);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    snapOsc.connect(snapGain);
    snapGain.connect(ctx.destination);
    snapOsc.start(now);
    snapOsc.stop(now + 0.02);

    // 2. Mechanical body resonance detent (420 Hz body)
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(420, now + 0.003);
    bodyOsc.frequency.exponentialRampToValueAtTime(120, now + 0.038);

    bodyGain.gain.setValueAtTime(0.0001, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.08, now + 0.007);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now + 0.003);
    bodyOsc.stop(now + 0.045);
  }

  // Symmetrical CRT glitch flash: both Apple -> Batcomputer AND Batcomputer -> Apple
  function triggerGlitchTransition(onComplete) {
    isTransitioning = true;
    const glitchEl = document.getElementById('reality-glitch-overlay');
    if (glitchEl) {
      glitchEl.classList.remove('is-glitching');
      void glitchEl.offsetWidth; // Force reflow for clean re-trigger
      glitchEl.classList.add('is-glitching');
    }

    setTimeout(() => {
      isTransitioning = false;
      if (typeof onComplete === 'function') onComplete();
      if (glitchEl) glitchEl.classList.remove('is-glitching');
    }, GLITCH_DURATION_MS);
  }

  function toggleMode() {
    if (isTransitioning) return;

    if (typeof window.triggerHaptic === 'function') {
      window.triggerHaptic('medium');
    }

    const currentIsBat =
      document.documentElement.getAttribute('data-theme') === 'batcomputer';
    const nextMode = currentIsBat ? 'apple' : 'batcomputer';

    playAcousticLensClick();
    playElectricGlitchCrackle();

    if (nextMode === 'batcomputer') {
      playBatcomputerEngage();
      triggerGlitchTransition(() => {
        applyMode('batcomputer');
      });
    } else {
      playAppleChime();
      triggerGlitchTransition(() => {
        applyMode('apple');
      });
    }
  }

  function init() {
    const toggleBtn = document.getElementById('reality-mode-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', toggleMode);
    }
    const viewBtn = document.getElementById('reality-view-toggle');
    if (viewBtn) {
      viewBtn.addEventListener('click', toggleView);
    }
    const heroCta = document.getElementById('hero-reality-cta');
    if (heroCta) {
      heroCta.addEventListener('click', toggleMode);
    }

    const initialView = window.M4Router
      ? window.M4Router.route.view
      : new URLSearchParams(window.location.search).get('view');
    applyView(initialView, { fromRoute: true });

    const outroTitle = document.getElementById('outro-title');
    if (outroTitle) {
      const isBat = document.documentElement.getAttribute('data-theme') === 'batcomputer';
      outroTitle.innerHTML = isBat
        ? 'The night is <em>yours</em>.'
        : 'The day is <em>ours</em>.';
    }

    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = String(e.key || '').toLowerCase();
      if (key === 't') {
        e.preventDefault();
        toggleMode();
      } else if (key === 'v') {
        e.preventDefault();
        toggleView();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.RealitySwitch = {
    toggle: toggleMode,
    setMode: applyMode,
    toggleView,
    setView: applyView,
    getState: () => ({
      mode: normalizeMode(document.documentElement.getAttribute('data-theme')),
      view: normalizeView(document.documentElement.getAttribute('data-view'))
    })
  };

  if (window.M4Router) {
    window.M4Router.on((route) => {
      if (route.view && route.view !== lastRoutedView) {
        applyView(route.view, { fromRoute: true });
      }
      if (!route.mode || route.mode === lastRoutedMode) return;
      lastRoutedMode = route.mode;
      applyMode(route.mode, { fromRoute: true });
      if (window.wayneAudio && route.source !== 'initial') {
        window.wayneAudio.play('mode-shift');
      }
    });
  }
})();
