/* ==========================================================================
   M4 AFTER DARK — behaviour
   Navigation, motion preference, reveal, workload fit, die-map canvas, print
   ========================================================================== */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const prefersReducedMotion = () => reduceQuery.matches;

  /* ----------------------------------------------------------------------
     Motion preference (global control for auto-playing loops)
  ---------------------------------------------------------------------- */
  const motionToggle = document.getElementById('motion-toggle');
  const motionLabel = motionToggle
    ? motionToggle.querySelector('.motion-toggle__label')
    : null;

  let storedMotion = null;

  try {
    storedMotion = window.localStorage.getItem('after-dark-motion');
  } catch {
    storedMotion = null;
  }

  let motionEnabled =
    storedMotion === 'on' || storedMotion === 'off'
      ? storedMotion === 'on'
      : !prefersReducedMotion();

  const applyMotionState = () => {
    root.classList.toggle('motion-off', !motionEnabled);
    root.classList.toggle('motion-forced', motionEnabled && prefersReducedMotion());

    if (motionToggle) {
      motionToggle.setAttribute('aria-pressed', String(motionEnabled));
      if (motionLabel) {
        motionLabel.textContent = motionEnabled ? 'Motion On' : 'Motion Off';
      }
    }
  };

  const setMotion = (enabled, { persist = true } = {}) => {
    motionEnabled = enabled;

    if (persist) {
      try {
        window.localStorage.setItem('after-dark-motion', enabled ? 'on' : 'off');
      } catch {
        // Storage can be unavailable in private mode; the toggle still works.
      }
    }

    applyMotionState();

    window.dispatchEvent(
      new CustomEvent('motionchange', { detail: { enabled } })
    );
  };

  if (motionToggle) {
    motionToggle.addEventListener('click', () => setMotion(!motionEnabled));
  }

  applyMotionState();

  /* ----------------------------------------------------------------------
     Haptics — Vibration API (Micro / Medium / Heavy Presets)
  ---------------------------------------------------------------------- */
  const HAPTIC_PATTERNS = {
    micro: 8,
    medium: 22,
    heavy: [15, 35, 20],
  };

  const triggerHaptic = (typeOrPattern = 'micro') => {
    if (!motionEnabled || prefersReducedMotion()) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern = Object.prototype.hasOwnProperty.call(HAPTIC_PATTERNS, typeOrPattern)
        ? HAPTIC_PATTERNS[typeOrPattern]
        : typeOrPattern;
      try { navigator.vibrate(pattern); } catch {}
    }
  };
  window.triggerHaptic = triggerHaptic;

  /* ----------------------------------------------------------------------
     Wayne Applied Sciences — Synthetic Audio Architecture (Web Audio API)
  ---------------------------------------------------------------------- */
  class WayneAudioManager {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.enabled = false;
      this.initialized = false;
      this.storageKey = 'after-dark-audio';
    }

    init() {
      if (this.initialized) return;
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.42, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
        this.initialized = true;

        const mutedByDefault = window.M4_CONFIG && window.M4_CONFIG.audio
          ? window.M4_CONFIG.audio.mutedByDefault !== false
          : true;
        const stored = localStorage.getItem(this.storageKey);
        const reducedMotion = prefersReducedMotion();

        // If user explicitly saved preference, honor it; otherwise default to muted per config
        if (stored !== null) {
          this.enabled = (!reducedMotion && stored === 'true');
        } else {
          this.enabled = (!reducedMotion && !mutedByDefault);
        }
        this.syncUI();
      } catch (e) {
        console.warn('Web Audio init failed', e);
      }
    }

    ensureContext() {
      if (!this.initialized) this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        return this.ctx.resume().catch(() => {});
      }
      return Promise.resolve();
    }

    toggle() {
      if (!this.initialized) this.init();
      if (prefersReducedMotion()) {
        this.enabled = false;
        try { localStorage.setItem(this.storageKey, 'false'); } catch {}
        this.syncUI();
        return false;
      }

      this.enabled = !this.enabled;
      try {
        localStorage.setItem(this.storageKey, this.enabled ? 'true' : 'false');
      } catch {}
      this.syncUI();

      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          if (this.enabled) this.playChirp(this.ctx.currentTime);
        }).catch(() => {});
      } else if (this.enabled) {
        this.play('chirp');
      }
      return this.enabled;
    }

    isEnabled() {
      return this.enabled;
    }

    play(name) {
      if (!this.enabled || prefersReducedMotion()) return;
      if (!this.initialized) this.init();
      if (!this.ctx) return;

      const run = () => {
        const t = this.ctx.currentTime;
        switch (name) {
          case 'click':
            this.playClick(t);
            break;
          case 'chirp':
            this.playChirp(t);
            break;
          case 'sweep':
            this.playSweep(t);
            break;
          case 'lock':
            this.playLock(t);
            break;
          case 'thunder':
            this.playThunder(t);
            break;
          case 'scene-enter':
            this.playChirp(t);
            break;
          case 'scene-exit':
            this.playClick(t);
            break;
          case 'component-lock':
            this.playLock(t);
            break;
          case 'mode-shift':
            this.playSweep(t);
            break;
          case 'deploy':
            this.playThunder(t);
            break;
        }
      };

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(run).catch(() => {});
      } else {
        run();
      }
    }

    playClick(t) {
      const dest = this.masterGain || this.ctx.destination;

      // High transient tick
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(2400, t);
      osc1.frequency.exponentialRampToValueAtTime(700, t + 0.015);
      gain1.gain.setValueAtTime(0.35, t);
      gain1.gain.exponentialRampToValueAtTime(0.0001, t + 0.016);
      osc1.connect(gain1);
      gain1.connect(dest);
      osc1.start(t);
      osc1.stop(t + 0.02);

      // Tactile body clack
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(620, t);
      osc2.frequency.exponentialRampToValueAtTime(180, t + 0.035);
      gain2.gain.setValueAtTime(0.4, t);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
      osc2.connect(gain2);
      gain2.connect(dest);
      osc2.start(t);
      osc2.stop(t + 0.04);
    }

    playChirp(t) {
      const dest = this.masterGain || this.ctx.destination;

      // Targeting reticle two-tone diagnostic chime
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, t);
      osc.frequency.setValueAtTime(2640, t + 0.025);
      osc.frequency.exponentialRampToValueAtTime(3520, t + 0.055);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.38, t + 0.01);
      gain.gain.setValueAtTime(0.38, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.1);
    }

    playSweep(t) {
      const dest = this.masterGain || this.ctx.destination;

      // Telemetry radar sweep
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(700, t);
      filter.frequency.exponentialRampToValueAtTime(1800, t + 0.16);
      filter.Q.setValueAtTime(2.2, t);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(720, t + 0.18);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.24);
    }

    playLock(t) {
      const dest = this.masterGain || this.ctx.destination;

      // Heavy tactical clunk (audible on laptop & mobile speakers)
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(240, t);
      osc1.frequency.exponentialRampToValueAtTime(70, t + 0.12);
      gain1.gain.setValueAtTime(0.48, t);
      gain1.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
      osc1.connect(gain1);
      gain1.connect(dest);
      osc1.start(t);
      osc1.stop(t + 0.14);

      // Mid-range metallic accent
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(480, t);
      osc2.frequency.exponentialRampToValueAtTime(120, t + 0.08);
      gain2.gain.setValueAtTime(0.32, t);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc2.connect(gain2);
      gain2.connect(dest);
      osc2.start(t);
      osc2.stop(t + 0.09);
    }

    playThunder(t) {
      const dest = this.masterGain || this.ctx.destination;

      // 1. Initial Ionizing Atmospheric Snap (Crisp transient crack without harsh clipping)
      const crackOsc = this.ctx.createOscillator();
      const crackGain = this.ctx.createGain();
      const crackFilter = this.ctx.createBiquadFilter();

      crackOsc.type = 'triangle';
      crackOsc.frequency.setValueAtTime(320, t);
      crackOsc.frequency.exponentialRampToValueAtTime(120, t + 0.12);

      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(340, t);
      crackFilter.frequency.exponentialRampToValueAtTime(140, t + 0.12);
      crackFilter.Q.setValueAtTime(2.2, t);

      crackGain.gain.setValueAtTime(0.001, t);
      crackGain.gain.linearRampToValueAtTime(0.24, t + 0.015);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      crackOsc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(dest);

      crackOsc.start(t);
      crackOsc.stop(t + 0.15);

      // 2. Primary Sub-Bass Detonating Impact (Ominous cinematic punch)
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      const subFilter = this.ctx.createBiquadFilter();

      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(68, t);
      subOsc.frequency.exponentialRampToValueAtTime(36, t + 1.2);

      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(95, t);
      subFilter.frequency.exponentialRampToValueAtTime(42, t + 1.6);

      subGain.gain.setValueAtTime(0.001, t);
      subGain.gain.linearRampToValueAtTime(0.38, t + 0.04);
      subGain.gain.exponentialRampToValueAtTime(0.22, t + 0.35);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);

      subOsc.connect(subFilter);
      subFilter.connect(subGain);
      subGain.connect(dest);

      subOsc.start(t);
      subOsc.stop(t + 1.85);

      // 3. Gotham Skyscraper Rolling Reverberation Echoes
      const echoOsc = this.ctx.createOscillator();
      const echoGain = this.ctx.createGain();
      const echoFilter = this.ctx.createBiquadFilter();

      echoOsc.type = 'triangle';
      echoOsc.frequency.setValueAtTime(52, t + 0.22);
      echoOsc.frequency.exponentialRampToValueAtTime(30, t + 2.2);

      echoFilter.type = 'lowpass';
      echoFilter.frequency.setValueAtTime(75, t + 0.22);
      echoFilter.frequency.exponentialRampToValueAtTime(38, t + 2.2);

      echoGain.gain.setValueAtTime(0.0001, t);
      echoGain.gain.setValueAtTime(0.001, t + 0.22);
      echoGain.gain.linearRampToValueAtTime(0.22, t + 0.34);
      echoGain.gain.exponentialRampToValueAtTime(0.12, t + 0.75);
      echoGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);

      echoOsc.connect(echoFilter);
      echoFilter.connect(echoGain);
      echoGain.connect(dest);

      echoOsc.start(t + 0.22);
      echoOsc.stop(t + 2.45);

      // 4. Lush Velvet Brownian Noise Storm Bed (Warm, satisfying low-end roll)
      const bufferSize = Math.floor(this.ctx.sampleRate * 2.5);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + (0.025 * white)) / 1.025;
        lastOut = output[i];
        output[i] *= 4.2;
      }

      const noiseNode = this.ctx.createBufferSource();
      noiseNode.buffer = noiseBuffer;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(320, t);
      noiseFilter.frequency.exponentialRampToValueAtTime(85, t + 0.6);
      noiseFilter.frequency.exponentialRampToValueAtTime(38, t + 2.4);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.001, t);
      noiseGain.gain.linearRampToValueAtTime(0.28, t + 0.03);
      noiseGain.gain.exponentialRampToValueAtTime(0.16, t + 0.45);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);

      noiseNode.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(dest);

      noiseNode.start(t);
      noiseNode.stop(t + 2.5);
    }

    syncUI() {
      const toggles = document.querySelectorAll('#audio-toggle, [data-audio-toggle], .hud-audio-btn, .header__audio, .footer__audio');
      const indicators = document.querySelectorAll('#telemetry-audio-ind, #telemetry-audio-status');
      const labelText = this.enabled ? 'Audio: On' : 'Audio: Off';
      const ariaLabel = this.enabled
        ? 'Audio: On, mute tactical sound'
        : 'Audio: Off, unmute tactical sound';

      toggles.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(this.enabled));
        btn.setAttribute('aria-label', ariaLabel);
        const lbl = btn.querySelector('.hud-audio-btn__label, .telemetry-audio-btn__label');
        if (lbl) lbl.textContent = labelText;
      });

      indicators.forEach((ind) => {
        ind.textContent = labelText;
      });

      window.dispatchEvent(new CustomEvent('audiostatechange', { detail: { enabled: this.enabled } }));
    }
  }

  const wayneAudio = new WayneAudioManager();
  window.wayneAudio = wayneAudio;
  wayneAudio.syncUI();

  const onFirstInteraction = () => {
    wayneAudio.init();
    document.removeEventListener('pointerdown', onFirstInteraction);
    document.removeEventListener('keydown', onFirstInteraction);
  };
  document.addEventListener('pointerdown', onFirstInteraction, { passive: true });
  document.addEventListener('keydown', onFirstInteraction, { passive: true });
  wayneAudio.init();

  /* ----------------------------------------------------------------------
     Local time (New York)
  ---------------------------------------------------------------------- */
  const clocks = document.querySelectorAll('[data-clock]');

  if (clocks.length) {
    // Reads the visitor's own clock so "Gotham" time matches the device, and
    // re-aligns to every second boundary instead of drifting on setInterval.
    const formatter = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    let clockTimer = 0;

    const tick = () => {
      const now = new Date();
      const label = formatter.format(now);
      clocks.forEach((node) => {
        node.textContent = label;
        if (node.tagName === 'TIME') node.dateTime = now.toISOString();
      });
    };

    const schedule = () => {
      window.clearTimeout(clockTimer);
      tick();
      clockTimer = window.setTimeout(schedule, 1000 - (Date.now() % 1000) + 24);
    };

    schedule();

    const resync = () => {
      if (!document.hidden) schedule();
    };
    document.addEventListener('visibilitychange', resync);
    window.addEventListener('focus', resync);
    window.addEventListener('pageshow', resync);
  }

  /* ----------------------------------------------------------------------
     Header state + reading progress
  ---------------------------------------------------------------------- */
  const header = document.querySelector('.site-header');
  const progressBar = document.getElementById('progress-bar');
  let scrollQueued = false;

  const onScroll = () => {
    if (scrollQueued) return;
    scrollQueued = true;

    requestAnimationFrame(() => {
      const y = window.scrollY;
      if (header) header.classList.toggle('is-scrolled', y > 24);

      if (progressBar) {
        const max = root.scrollHeight - window.innerHeight;
        const value = max > 0 ? Math.min(y / max, 1) : 0;
        progressBar.style.transform = `scaleX(${value})`;
      }

      scrollQueued = false;
    });
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ----------------------------------------------------------------------
     Scroll reveal
  ---------------------------------------------------------------------- */
  const revealNodes = document.querySelectorAll('.reveal');

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    revealNodes.forEach((node) => node.classList.add('is-in'));
  } else {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
    );

    revealNodes.forEach((node) => observer.observe(node));
  }

  /* ----------------------------------------------------------------------
     Mobile navigation
  ---------------------------------------------------------------------- */
  const menuToggle = document.getElementById('menu-toggle');
  const nav = document.getElementById('site-nav');
  const brand = document.querySelector('.brand');
  const main = document.getElementById('main');
  const footer = document.querySelector('.site-footer');
  let menuOpen = false;
  let navPlaceholder = null;
  let navRestoreTimer = 0;

  const menuMedia = window.matchMedia('(min-width: 981px)');

  const portalNavToBody = () => {
    if (!nav) return;
    if (navRestoreTimer) {
      window.clearTimeout(navRestoreTimer);
      navRestoreTimer = 0;
    }
    if (!navPlaceholder) {
      navPlaceholder = document.createComment('site-nav-placeholder');
    }
    if (nav.parentNode && nav.parentNode !== document.body) {
      nav.parentNode.insertBefore(navPlaceholder, nav);
      document.body.appendChild(nav);
      void nav.offsetWidth;
    }
  };

  const restoreNavToHeader = () => {
    if (!nav || !navPlaceholder || !navPlaceholder.parentNode) return;
    if (nav.parentNode === document.body) {
      navPlaceholder.parentNode.insertBefore(nav, navPlaceholder);
      navPlaceholder.parentNode.removeChild(navPlaceholder);
    }
  };

  const focusableInNav = () => {
    if (!nav) return [];
    return Array.from(nav.querySelectorAll('a[href]'));
  };

  const onMenuKeydown = (event) => {
    if (!menuOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      return;
    }

    if (event.key !== 'Tab') return;

    const focusables = [...focusableInNav(), menuToggle].filter(Boolean);
    if (!focusables.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  function openMenu() {
    if (!nav || !menuToggle) return;
    portalNavToBody();
    menuOpen = true;
    root.classList.add('nav-open');
    menuToggle.setAttribute('aria-expanded', 'true');
    menuToggle.setAttribute('aria-label', 'Close menu');
    if (brand) brand.inert = true;
    if (main) main.inert = true;
    if (footer) footer.inert = true;
    document.addEventListener('keydown', onMenuKeydown);
    const firstLink = focusableInNav()[0];
    if (firstLink) requestAnimationFrame(() => firstLink.focus());
  }

  function closeMenu({ restoreFocus = true } = {}) {
    if (!nav || !menuToggle) return;
    menuOpen = false;
    root.classList.remove('nav-open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open menu');
    if (brand) brand.inert = false;
    if (main) main.inert = false;
    if (footer) footer.inert = false;
    document.removeEventListener('keydown', onMenuKeydown);
    if (restoreFocus) menuToggle.focus();
    if (menuMedia.matches || prefersReducedMotion()) {
      restoreNavToHeader();
    } else {
      navRestoreTimer = window.setTimeout(() => {
        navRestoreTimer = 0;
        if (!menuOpen) restoreNavToHeader();
      }, 520);
    }
  }

  if (menuToggle && nav) {
    menuToggle.addEventListener('click', () => {
      if (menuOpen) closeMenu();
      else openMenu();
    });

    document.addEventListener('click', (event) => {
      if (!menuOpen) return;
      if (nav.contains(event.target) || menuToggle.contains(event.target)) return;
      closeMenu({ restoreFocus: false });
    });

    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        if (!menuOpen) return;

        const href = link.getAttribute('href') || '';
        closeMenu({ restoreFocus: false });

        // Hand focus to the destination heading so keyboard focus is never lost
        // on the now-hidden menu.
        if (href.startsWith('#') && href.length > 1) {
          window.setTimeout(() => {
            const target = document.querySelector(href);
            const heading = target ? target.querySelector('h1, h2') : null;
            if (!heading) return;
            heading.setAttribute('tabindex', '-1');
            heading.focus({ preventScroll: true });
          }, 0);
        }
      });
    });

    const onMenuMediaChange = (event) => {
      if (event.matches) {
        if (menuOpen) closeMenu({ restoreFocus: false });
        restoreNavToHeader();
      }
    };

    if (menuMedia.addEventListener) menuMedia.addEventListener('change', onMenuMediaChange);
    else menuMedia.addListener(onMenuMediaChange);
  }

  /* ----------------------------------------------------------------------
     Hero pointer glow (fine pointers only)
  ---------------------------------------------------------------------- */
  const hero = document.querySelector('.hero');

  if (hero && window.matchMedia('(pointer: fine)').matches && !prefersReducedMotion()) {
    let mx = 74;
    let my = 24;
    let queued = false;
    let heroRect = hero.getBoundingClientRect();

    const updateHeroRect = () => {
      heroRect = hero.getBoundingClientRect();
    };

    window.addEventListener('resize', updateHeroRect, { passive: true });
    hero.addEventListener('pointerenter', updateHeroRect, { passive: true });

    hero.addEventListener('pointermove', (event) => {
      if (!motionEnabled) return;

      const width = heroRect.width || 1;
      const height = heroRect.height || 1;
      mx = Math.max(0, Math.min(100, ((event.clientX - heroRect.left) / width) * 100));
      my = Math.max(0, Math.min(100, ((event.clientY - heroRect.top) / height) * 100));

      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        hero.style.setProperty('--mx', `${mx}%`);
        hero.style.setProperty('--my', `${my}%`);
        queued = false;
      });
    });
  }

  /* ----------------------------------------------------------------------
     Unified Hardware Profile Sync (Chip Table ⇄ Workload ⇄ Models ⇄ HUD ⇄ 3D)
  ---------------------------------------------------------------------- */
  const workloadInputs = Array.from(
    document.querySelectorAll('input[name="workload"]')
  );
  const fitName = document.getElementById('fit-name');
  const fitModel = document.getElementById('fit-model');
  const fitCopy = document.getElementById('fit-copy');

  const fits = (window.M4_CONFIG && window.M4_CONFIG.profiles) || {
    everyday: {
      name: 'Stealth Recon',
      tier: 'The Scout',
      colIdx: 0,
      model: '13.6-inch MacBook Air · M4 (The Scout)',
      specs: '6E + 4P · 0 dB Fanless · 18 hr',
      util: '38% PEAK',
      pct: 38,
      copy:
        'Silent 0\u00A0dB efficiency mode for writing, research, coding drills, and 18\u00A0hour unplugged endurance across campus.',
    },
    professional: {
      name: 'Creative Ops',
      tier: 'The Operative',
      colIdx: 1,
      model: '13.6-inch MacBook Air · M4 (The Operative)',
      specs: '10C CPU · 10C GPU · Dual 6K · 120 GB/s',
      util: '72% PEAK',
      pct: 72,
      copy:
        'Sustained 10\u2011core CPU and 10\u2011core GPU allocation for 4K DaVinci timelines, Xcode builds, Figma systems, and dual 6K monitors.',
    },
    extreme: {
      name: 'Batcomputer Overdrive',
      tier: 'The Batcomputer',
      colIdx: 2,
      model: '13.6-inch MacBook Air · M4 (The Batcomputer)',
      specs: '10C/10C + 16C Neural Engine · 120 GB/s',
      util: '98% PEAK',
      pct: 98,
      copy:
        'Full 3nm silicon saturation: Three.js WebGL shaders, hardware ray tracing, and local Neural Engine inference at 120\u00A0GB/s.',
    },
  };

  let routedProfile = null;

  const syncWorkloadToUrl = (value) => {
    routedProfile = value;
    if (window.M4Router) {
      window.M4Router.navigate(
        { profile: value },
        { replace: true, emitChange: false, source: 'profile' }
      );
      return;
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('workload', value);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      window.history.replaceState(null, '', `?workload=${encodeURIComponent(value)}`);
    }
  };

  let isSyncingProfile = false;

  const selectHardwareProfile = (weightKey, { userInitiated = false, syncUrl = true } = {}) => {
    const fit = Object.prototype.hasOwnProperty.call(fits, weightKey) ? fits[weightKey] : null;
    if (!fit || isSyncingProfile) return;

    isSyncingProfile = true;
    try {
      // 1. Sync workload radios & result card
      workloadInputs.forEach((input) => {
        const isMatch = input.value === weightKey;
        input.checked = isMatch;
        if (isMatch) {
          input.setAttribute('checked', 'checked');
        } else {
          input.removeAttribute('checked');
        }
      });
      if (fitName) fitName.textContent = fit.name;
      if (fitModel) fitModel.textContent = fit.model;
      if (fitCopy) fitCopy.textContent = fit.copy;

      // 2. Sync .chip-table active column & trigger buttons
      document.querySelectorAll('.chip-table thead th[data-weight], .chip-table tbody td[data-weight]').forEach((cell) => {
        const active = cell.getAttribute('data-weight') === weightKey;
        cell.classList.toggle('is-active', active);
        cell.classList.toggle('is-max', active);
      });
      document.querySelectorAll('.chip-col-trigger[data-weight]').forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-weight') === weightKey));
      });

      // 3. Sync 03.1 Bandwidth bars
      document.querySelectorAll('.bars__row[data-weight]').forEach((row) => {
        const active = row.getAttribute('data-weight') === weightKey;
        row.classList.toggle('is-active', active);
        const fill = row.querySelector('.bars__fill');
        if (fill) fill.classList.toggle('bars__fill--max', active);
      });

      // 4. Sync 07 Weight Class cards
      document.querySelectorAll('.model[data-weight]').forEach((card) => {
        const active = card.getAttribute('data-weight') === weightKey;
        card.classList.toggle('model--active', active);
        card.classList.toggle('model--max', active);
        const selectBtn = card.querySelector('.model__select');
        if (selectBtn) {
          selectBtn.setAttribute('aria-pressed', String(active));
        } else {
          card.setAttribute('aria-pressed', String(active));
        }
      });

      // 5. Sync HUD & 3D Inspector readouts
      const hudWorkloadEl = document.getElementById('telemetry-workload-name');
      if (hudWorkloadEl) {
        hudWorkloadEl.textContent = `${fit.name} Profile`;
      }
      const insMVal = document.getElementById('inspector-metric-val');
      const insMFill = document.getElementById('inspector-metric-fill');
      if (insMVal) insMVal.textContent = fit.util;
      if (insMFill) insMFill.style.width = `${fit.pct}%`;

      if (syncUrl) {
        syncWorkloadToUrl(weightKey);
      }

      window.dispatchEvent(new CustomEvent('workloadchange', { detail: fit }));

      if (userInitiated) {
        if (window.wayneAudio) window.wayneAudio.play('lock');
        triggerHaptic('heavy');
        if (window.macbookBridge) {
          window.macbookBridge.pushScreenEvent(
            `PROFILE // ${fit.name.toUpperCase()}`,
            [`${fit.name.toUpperCase()} (${fit.tier.toUpperCase()})`, fit.specs, `SILICON LOAD: ${fit.util}`, 'ALL SECTORS SYNCHRONIZED']
          );
        }
      }
    } finally {
      isSyncingProfile = false;
    }
  };

  window.selectHardwareProfile = selectHardwareProfile;

  // Bind clickable & keyboard-accessible .chip-table columns
  document.querySelectorAll('.chip-col-trigger[data-weight]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectHardwareProfile(btn.getAttribute('data-weight'), { userInitiated: true, syncUrl: true });
    });
  });
  document.querySelectorAll('.chip-table tbody td[data-weight]').forEach((cell) => {
    cell.addEventListener('click', () => {
      selectHardwareProfile(cell.getAttribute('data-weight'), { userInitiated: true, syncUrl: true });
    });
  });

  if (workloadInputs.length) {
    workloadInputs.forEach((input) => {
      input.addEventListener('change', () => {
        if (input.checked && !isSyncingProfile) {
          selectHardwareProfile(input.value, { userInitiated: true, syncUrl: true });
        }
      });
    });

    const syncInitialWorkloadFromUrl = () => {
      try {
        const requested = new URLSearchParams(window.location.search).get('workload');
        if (requested && Object.prototype.hasOwnProperty.call(fits, requested)) {
          const targetRadio = workloadInputs.find((input) => input.value === requested);
          if (targetRadio) {
            workloadInputs.forEach((input) => {
              const isMatch = input === targetRadio;
              input.checked = isMatch;
              if (isMatch) {
                input.setAttribute('checked', 'checked');
              } else {
                input.removeAttribute('checked');
              }
            });
            selectHardwareProfile(requested, { userInitiated: false, syncUrl: false });
            isSyncingProfile = true;
            try {
              targetRadio.dispatchEvent(new Event('change', { bubbles: true }));
            } finally {
              isSyncingProfile = false;
            }
            return true;
          }
        }
      } catch {}
      return false;
    };

    if (!syncInitialWorkloadFromUrl()) {
      const checked = workloadInputs.find((input) => input.checked);
      selectHardwareProfile(checked ? checked.value : 'everyday', { userInitiated: false, syncUrl: false });
    }

    document.addEventListener('DOMContentLoaded', syncInitialWorkloadFromUrl, { once: true });

    if (window.M4Router) {
      window.M4Router.on((route) => {
        const defaultKey = (window.M4_CONFIG && window.M4_CONFIG.defaultProfile) || 'everyday';
        const key = Object.prototype.hasOwnProperty.call(fits, route.profile)
          ? route.profile
          : defaultKey;

        if (key === routedProfile) return;
        routedProfile = key;
        selectHardwareProfile(key, { userInitiated: false, syncUrl: false });
      });
    } else {
      window.addEventListener('popstate', () => {
        try {
          const params = new URLSearchParams(window.location.search);
          const requested = params.get('workload');
          if (requested && Object.prototype.hasOwnProperty.call(fits, requested)) {
            selectHardwareProfile(requested, { userInitiated: false, syncUrl: false });
          }
        } catch {}
      });
    }
  }

  /* ----------------------------------------------------------------------
     Stylized M4 Air die map
  ---------------------------------------------------------------------- */
  const canvas = document.getElementById('die-canvas');
  const dieToggle = document.getElementById('die-toggle');

  if (canvas && dieToggle && canvas.getContext) {
    const ctx = canvas.getContext('2d');
    const toggleLabel = dieToggle.querySelector('.die__toggle-label');
    const mono = '"Geist Mono", ui-monospace, monospace';

    let width = 0;
    let height = 0;
    let time = 3.2;
    let lastFrame = 0;
    let rafId = 0;
    let playing = motionEnabled;
    let inView = true;
    let pageVisible = !document.hidden;

    const line = (x1, y1, x2, y2, color, lw = 1) => {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.stroke();
    };

    const label = (text, x, y, color = 'rgba(230,237,241,0.42)', size = 10) => {
      ctx.font = `${size}px ${mono}`;
      ctx.fillStyle = color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(text, x, y);
    };

    const pointOnPath = (points, progress) => {
      const lengths = [];
      let total = 0;

      for (let i = 1; i < points.length; i += 1) {
        const dx = points[i].x - points[i - 1].x;
        const dy = points[i].y - points[i - 1].y;
        const length = Math.hypot(dx, dy);
        lengths.push(length);
        total += length;
      }

      let target = Math.max(0, Math.min(1, progress)) * total;

      for (let i = 0; i < lengths.length; i += 1) {
        if (target <= lengths[i] || i === lengths.length - 1) {
          const ratio = lengths[i] ? target / lengths[i] : 0;
          return {
            x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
            y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
          };
        }
        target -= lengths[i];
      }

      return points[points.length - 1];
    };

    const draw = (t) => {
      if (!width || !height) return;

      ctx.clearRect(0, 0, width, height);

      // Background
      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, '#05090a');
      bg.addColorStop(0.55, '#040708');
      bg.addColorStop(1, '#070b0d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const blueGlow = ctx.createRadialGradient(
        width * 0.78,
        height * 0.12,
        0,
        width * 0.78,
        height * 0.12,
        width * 0.52
      );
      blueGlow.addColorStop(0, 'rgba(112,170,204,0.13)');
      blueGlow.addColorStop(1, 'rgba(112,170,204,0)');
      ctx.fillStyle = blueGlow;
      ctx.fillRect(0, 0, width, height);

      const isBatTheme = root.getAttribute('data-theme') === 'batcomputer';
      const accentRgb = isBatTheme ? '255, 42, 42' : '0, 113, 227';
      const accentBrightRgb = isBatTheme ? '255, 90, 77' : '64, 156, 255';
      const accentHex = isBatTheme ? '#ff2a2a' : '#0071e3';

      const redGlow = ctx.createRadialGradient(
        width * 0.74,
        height * 1.04,
        0,
        width * 0.74,
        height * 1.04,
        width * 0.44
      );
      redGlow.addColorStop(0, `rgba(${accentRgb},0.16)`);
      redGlow.addColorStop(1, `rgba(${accentRgb},0)`);
      ctx.fillStyle = redGlow;
      ctx.fillRect(0, 0, width, height);

      // Background grid
      const step = Math.max(28, width / 38);
      for (let x = step; x < width; x += step) {
        line(x, 0, x, height, 'rgba(230,237,241,0.035)');
      }
      for (let y = step; y < height; y += step) {
        line(0, y, width, y, 'rgba(230,237,241,0.035)');
      }

      // Moving scan line
      const scanY = (t * 26) % height;
      const scan = ctx.createLinearGradient(0, scanY - 24, 0, scanY + 24);
      scan.addColorStop(0, 'rgba(112,170,204,0)');
      scan.addColorStop(0.5, 'rgba(112,170,204,0.055)');
      scan.addColorStop(1, 'rgba(112,170,204,0)');
      ctx.fillStyle = scan;
      ctx.fillRect(0, scanY - 24, width, 48);

      // Die outline
      const die = {
        x: width * 0.055,
        y: height * 0.14,
        w: width * 0.89,
        h: height * 0.66,
      };

      ctx.fillStyle = 'rgba(9,14,16,0.92)';
      ctx.fillRect(die.x, die.y, die.w, die.h);
      ctx.strokeStyle = 'rgba(230,237,241,0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(die.x + 0.5, die.y + 0.5, die.w - 1, die.h - 1);
      ctx.strokeStyle = 'rgba(230,237,241,0.08)';
      ctx.strokeRect(die.x + 7.5, die.y + 7.5, die.w - 15, die.h - 15);

      // Die pins
      for (let x = die.x + 12; x < die.x + die.w - 12; x += 11) {
        const alpha = 0.1 + 0.04 * Math.sin(x * 0.08 + t * 1.2);
        line(x, die.y - 5, x, die.y - 2, `rgba(230,237,241,${alpha})`);
        line(x, die.y + die.h + 2, x, die.y + die.h + 5, `rgba(230,237,241,${alpha})`);
      }

      // Regions
      const cpu = {
        x: die.x + die.w * 0.035,
        y: die.y + die.h * 0.115,
        w: die.w * 0.355,
        h: die.h * 0.59,
      };
      const gpu = {
        x: die.x + die.w * 0.45,
        y: die.y + die.h * 0.115,
        w: die.w * 0.515,
        h: die.h * 0.59,
      };
      const ne = {
        x: die.x + die.w * 0.035,
        y: die.y + die.h * 0.765,
        w: die.w * 0.285,
        h: die.h * 0.145,
      };
      const mem = {
        x: die.x + die.w * 0.36,
        y: die.y + die.h * 0.765,
        w: die.w * 0.605,
        h: die.h * 0.145,
      };

      label('CPU · 10 CORES', cpu.x, cpu.y - 8, 'rgba(230,237,241,0.58)', Math.max(8, width * 0.0058));
      label('GPU · 10 CORES', gpu.x, gpu.y - 8, 'rgba(230,237,241,0.58)', Math.max(8, width * 0.0058));
      label('NEURAL ENGINE · 16 CORES', ne.x, ne.y - 8, `rgba(${accentRgb},0.85)`, Math.max(8, width * 0.0058));
      label('UNIFIED MEMORY FABRIC · 120\u00A0GB/s', mem.x, mem.y - 8, 'rgba(230,237,241,0.48)', Math.max(8, width * 0.0058));

      // CPU cluster: 4 × 4
      const cpuGap = Math.max(3, cpu.w * 0.018);
      const cpuCols = 4;
      const cpuRows = 4;
      const cpuCellW = (cpu.w - cpuGap * (cpuCols - 1)) / cpuCols;
      const cpuCellH = (cpu.h - cpuGap * (cpuRows - 1)) / cpuRows;
      const cpuWave = ((t * 0.18) % 1.5) - 0.25;

      for (let i = 0; i < cpuCols * cpuRows; i += 1) {
        const col = i % cpuCols;
        const row = Math.floor(i / cpuCols);
        const x = cpu.x + col * (cpuCellW + cpuGap);
        const y = cpu.y + row * (cpuCellH + cpuGap);
        const norm = row / (cpuRows - 1);
        const hot = Math.abs(norm - cpuWave) < 0.085;

        ctx.fillStyle = hot
          ? `rgba(${accentRgb},0.72)`
          : `rgba(230,237,241,${0.055 + 0.035 * Math.abs(Math.sin(i * 1.7 + t * 0.5))})`;
        ctx.fillRect(x, y, cpuCellW, cpuCellH);

        ctx.strokeStyle = hot
          ? `rgba(${accentBrightRgb},0.9)`
          : 'rgba(230,237,241,0.14)';
        ctx.strokeRect(x + 0.5, y + 0.5, cpuCellW - 1, cpuCellH - 1);

        // Inner core mark
        if (!hot) {
          line(
            x + cpuCellW * 0.3,
            y + cpuCellH * 0.5,
            x + cpuCellW * 0.7,
            y + cpuCellH * 0.5,
            'rgba(230,237,241,0.13)'
          );
        }
      }

      // GPU cluster: 8 × 5
      const gpuGap = Math.max(2.5, gpu.w * 0.009);
      const gpuCols = 8;
      const gpuRows = 5;
      const gpuCellW = (gpu.w - gpuGap * (gpuCols - 1)) / gpuCols;
      const gpuCellH = (gpu.h - gpuGap * (gpuRows - 1)) / gpuRows;
      const gpuWave = ((t * 0.28) % 1.6) - 0.3;

      for (let i = 0; i < gpuCols * gpuRows; i += 1) {
        const col = i % gpuCols;
        const row = Math.floor(i / gpuCols);
        const x = gpu.x + col * (gpuCellW + gpuGap);
        const y = gpu.y + row * (gpuCellH + gpuGap);
        const norm = col / (gpuCols - 1);
        const hot = Math.abs(norm - gpuWave) < 0.07;

        ctx.fillStyle = hot
          ? `rgba(${accentRgb},0.62)`
          : `rgba(143,182,200,${0.06 + 0.035 * Math.abs(Math.sin(i * 1.3 + t * 0.45))})`;
        ctx.fillRect(x, y, gpuCellW, gpuCellH);

        ctx.strokeStyle = hot
          ? `rgba(${accentBrightRgb},0.8)`
          : 'rgba(143,182,200,0.16)';
        ctx.strokeRect(x + 0.5, y + 0.5, gpuCellW - 1, gpuCellH - 1);
      }

      // Neural Engine: 4 × 2 cells
      const neGap = Math.max(2.5, ne.w * 0.014);
      const neCols = 4;
      const neRows = 2;
      const neCellW = (ne.w - neGap * (neCols - 1)) / neCols;
      const neCellH = (ne.h - neGap * (neRows - 1)) / neRows;
      const nePulse = 0.35 + 0.3 * Math.abs(Math.sin(t * 1.1));

      for (let i = 0; i < neCols * neRows; i += 1) {
        const col = i % neCols;
        const row = Math.floor(i / neCols);
        const x = ne.x + col * (neCellW + neGap);
        const y = ne.y + row * (neCellH + neGap);

        ctx.fillStyle = `rgba(${accentRgb},${nePulse})`;
        ctx.fillRect(x, y, neCellW, neCellH);
        ctx.strokeStyle = `rgba(${accentBrightRgb},0.55)`;
        ctx.strokeRect(x + 0.5, y + 0.5, neCellW - 1, neCellH - 1);
      }

      // Memory controllers: four channels
      const memGap = Math.max(4, mem.w * 0.012);
      const memCols = 4;
      const memCellW = (mem.w - memGap * (memCols - 1)) / memCols;

      for (let i = 0; i < memCols; i += 1) {
        const x = mem.x + i * (memCellW + memGap);
        const level = 0.25 + 0.45 * Math.abs(Math.sin(t * 0.9 + i * 0.9));

        ctx.fillStyle = 'rgba(230,237,241,0.05)';
        ctx.fillRect(x, mem.y, memCellW, mem.h);
        ctx.strokeStyle = 'rgba(230,237,241,0.16)';
        ctx.strokeRect(x + 0.5, mem.y + 0.5, memCellW - 1, mem.h - 1);

        ctx.fillStyle = `rgba(${accentRgb},${level})`;
        ctx.fillRect(x + 3, mem.y + mem.h - mem.h * level, memCellW - 6, mem.h * level - 3);
      }

      // Signal path
      const path = [
        { x: cpu.x + cpu.w * 0.5, y: cpu.y + cpu.h * 0.5 },
        { x: gpu.x + gpu.w * 0.12, y: cpu.y + cpu.h * 0.5 },
        { x: gpu.x + gpu.w * 0.5, y: gpu.y + gpu.h * 0.5 },
        { x: ne.x + ne.w * 0.5, y: ne.y + ne.h * 0.5 },
        { x: mem.x + mem.w * 0.5, y: mem.y + mem.h * 0.5 },
      ];

      ctx.beginPath();
      ctx.moveTo(path[0].x, path[0].y);
      for (let i = 1; i < path.length; i += 1) {
        ctx.lineTo(path[i].x, path[i].y);
      }
      ctx.strokeStyle = `rgba(${accentRgb},0.22)`;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([5, 9]);
      ctx.lineDashOffset = -t * 26;
      ctx.strokeStyle = `rgba(${accentBrightRgb},0.62)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // Pulse
      const progress = (t * 0.09) % 1;
      const pulse = pointOnPath(path, progress);
      const pulseGlow = ctx.createRadialGradient(
        pulse.x,
        pulse.y,
        0,
        pulse.x,
        pulse.y,
        Math.max(16, width * 0.022)
      );
      pulseGlow.addColorStop(0, `rgba(${accentBrightRgb},0.42)`);
      pulseGlow.addColorStop(1, `rgba(${accentBrightRgb},0)`);
      ctx.fillStyle = pulseGlow;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, Math.max(16, width * 0.022), 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, Math.max(2.5, width * 0.0035), 0, Math.PI * 2);
      ctx.fillStyle = accentHex;
      ctx.fill();

      // Frame details
      const m = Math.max(12, width * 0.018);
      label('M4 AIR / PACKAGE STUDY', m, m, 'rgba(230,237,241,0.55)', Math.max(8, width * 0.0062));
      ctx.textAlign = 'right';
      label('3 NM / 2025', width - m, m, 'rgba(230,237,241,0.4)', Math.max(8, width * 0.0062));
      label(`T+${String(Math.floor(t) % 100).padStart(2, '0')}`, width - m, height - m, 'rgba(230,237,241,0.3)', Math.max(8, width * 0.0062));
      ctx.textAlign = 'left';

      // Corner brackets
      const b = Math.max(10, width * 0.012);
      const corners = [
        [m, m, 1, 1],
        [width - m, m, -1, 1],
        [m, height - m, 1, -1],
        [width - m, height - m, -1, -1],
      ];

      corners.forEach(([x, y, sx, sy]) => {
        line(x, y, x + b * sx, y, 'rgba(230,237,241,0.35)');
        line(x, y, x, y + b * sy, 'rgba(230,237,241,0.35)');
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(rect.width, 1);
      height = Math.max(rect.height, 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(time);
    };

    const syncToggle = () => {
      const active = playing && motionEnabled;
      dieToggle.dataset.playing = String(active);
      dieToggle.setAttribute('aria-label', active ? 'Pause die animation' : 'Play die animation');
      if (toggleLabel) toggleLabel.textContent = active ? 'Pause' : 'Resume';
    };

    const loop = (now) => {
      if (!lastFrame) lastFrame = now;
      const delta = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      time += delta;
      draw(time);
      rafId = requestAnimationFrame(loop);
    };

    const start = () => {
      if (rafId || !playing || !motionEnabled || !inView || !pageVisible) return;
      lastFrame = 0;
      rafId = requestAnimationFrame(loop);
    };

    const stop = () => {
      if (!rafId) return;
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastFrame = 0;
    };

    dieToggle.addEventListener('click', () => {
      if (!motionEnabled) {
        setMotion(true);
        return;
      }

      playing = !playing;
      syncToggle();
      if (playing) start();
      else {
        stop();
        draw(time);
      }
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(resize).observe(canvas);
    } else {
      window.addEventListener('resize', resize);
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            inView = entry.isIntersecting;
            if (inView) start();
            else stop();
          });
        },
        { threshold: 0.05 }
      ).observe(canvas);
    }

    document.addEventListener('visibilitychange', () => {
      pageVisible = !document.hidden;
      if (pageVisible) start();
      else stop();
    });

    window.addEventListener('motionchange', (event) => {
      if (event.detail.enabled) {
        playing = true;
        syncToggle();
        start();
        return;
      }

      playing = false;
      syncToggle();
      stop();
      draw(time);
    });

    window.addEventListener('realityModeChange', () => {
      draw(time);
    });

    resize();
    syncToggle();
    if (playing) start();
  }

  /* ----------------------------------------------------------------------
     Top-of-page landing & Print / save the spec sheet
  ---------------------------------------------------------------------- */
  if (window.location.hash === '#wayne-terminal-section') {
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {}
    window.scrollTo(0, 0);
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted && !window.location.hash) {
      window.scrollTo(0, 0);
    }
  });

  // Prevent CLI anchor links from leaving #wayne-terminal-section in the URL hash
  document.querySelectorAll('a[href="#wayne-terminal-section"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const target = document.getElementById('wayne-terminal-section');
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: prefersReducedMotion() || !motionEnabled ? 'auto' : 'smooth' });
      const cliInput = target.querySelector('.wayne-cli-input');
      if (cliInput) cliInput.focus({ preventScroll: true });
    });
  });

  // Touch & keyboard tap-to-reveal for Machine rows, Workflow cards, and Armor captions
  const tapRevealItems = Array.from(document.querySelectorAll('[data-tap-reveal]'));
  const toggleTapReveal = (item) => {
    const next = !item.classList.contains('is-revealed');
    item.classList.toggle('is-revealed', next);
    item.setAttribute('aria-expanded', String(next));
    wayneAudio.play('click');
    triggerHaptic('micro');
  };

  tapRevealItems.forEach((item) => {
    item.addEventListener('click', (event) => {
      if (event.target.closest('.pin, a, button:not([data-tap-reveal])')) return;
      toggleTapReveal(item);
    });
    item.addEventListener('keydown', (event) => {
      if (event.target.closest('.pin, a, button:not([data-tap-reveal])')) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleTapReveal(item);
      }
    });
  });

  // Also allow tapping Armor image area (outside .pin) to toggle its caption drawer
  document.querySelectorAll('.gallery__card .gallery__media').forEach((media) => {
    media.addEventListener('click', (event) => {
      if (event.target.closest('.pin')) return;
      const cap = media.parentElement && media.parentElement.querySelector('.gallery__cap[data-tap-reveal]');
      if (cap) toggleTapReveal(cap);
    });
  });

  const printButton = document.getElementById('print-specs');
  const specsDrawer = document.getElementById('specs-drawer');
  const specsMeta = specsDrawer ? specsDrawer.querySelector('.specs-drawer__meta') : null;
  let specsWasOpenBeforePrint = false;

  if (specsDrawer && specsMeta) {
    specsDrawer.addEventListener('toggle', () => {
      specsMeta.textContent = specsDrawer.open ? 'COLLAPSE' : 'EXPAND';
    });
  }

  window.addEventListener('beforeprint', () => {
    if (specsDrawer) {
      specsWasOpenBeforePrint = specsDrawer.open;
      specsDrawer.open = true;
    }
  });

  window.addEventListener('afterprint', () => {
    if (specsDrawer && !specsWasOpenBeforePrint) {
      specsDrawer.open = false;
    }
  });

  if (printButton) {
    printButton.addEventListener('click', () => {
      if (specsDrawer) {
        specsWasOpenBeforePrint = specsDrawer.open;
        specsDrawer.open = true;
      }
      window.print();
    });
  }

  /* ----------------------------------------------------------------------
     Wayne Tech Diagnostic Inspection Pins (Hero & Armor)
  ---------------------------------------------------------------------- */
  const pins = Array.from(document.querySelectorAll('.pin, [data-pin-id]'));

  const closeAllPins = () => {
    pins.forEach((p) => p.setAttribute('aria-expanded', 'false'));
  };

  pins.forEach((pin) => {
    pin.addEventListener('click', (event) => {
      event.stopPropagation();
      const isExpanded = pin.getAttribute('aria-expanded') === 'true';
      closeAllPins();
      if (!isExpanded) {
        pin.setAttribute('aria-expanded', 'true');
        wayneAudio.play('chirp');
        triggerHaptic(18);
      }
    });

    pin.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        const isExpanded = pin.getAttribute('aria-expanded') === 'true';
        if (isExpanded) {
          event.preventDefault();
          event.stopPropagation();
          pin.setAttribute('aria-expanded', 'false');
          pin.focus();
        }
      }
    });
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.pin')) {
      closeAllPins();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const activeExpanded = document.querySelector('.pin[aria-expanded="true"]');
      if (activeExpanded) {
        activeExpanded.setAttribute('aria-expanded', 'false');
        activeExpanded.focus();
      }
    }
  });

  /* ----------------------------------------------------------------------
     Batcomputer Telemetry HUD Tray & Real-Time Waveforms
  ---------------------------------------------------------------------- */
  const hudTray = document.getElementById('telemetry-hud');
  const hudToggle = document.getElementById('telemetry-toggle');
  const hudPanel = document.getElementById('telemetry-panel');
  const hudClose = document.getElementById('telemetry-close');
  const hudAudioBtn = document.getElementById('audio-toggle');
  const hudSec = document.getElementById('telemetry-sec');
  const hudScroll = document.getElementById('telemetry-scroll');
  const hudTime = document.getElementById('telemetry-time');
  const hudWorkload = document.getElementById('telemetry-workload-name');

  let hudOpen = false;
  let syncHudWaveforms = () => {};

  const setHudOpen = (open) => {
    hudOpen = open;
    if (hudToggle) hudToggle.setAttribute('aria-expanded', String(open));
    if (hudPanel) {
      if (open) {
        hudPanel.removeAttribute('hidden');
        wayneAudio.play('sweep');
        triggerHaptic('medium');
      } else {
        hudPanel.setAttribute('hidden', '');
      }
    }
    syncHudWaveforms();
    if (typeof updateHudFooterClamp === 'function') {
      requestAnimationFrame(updateHudFooterClamp);
    }
  };

  if (hudToggle) {
    hudToggle.addEventListener('click', () => setHudOpen(!hudOpen));
  }
  if (hudClose) {
    hudClose.addEventListener('click', () => setHudOpen(false));
  }
  if (hudPanel) {
    hudPanel.addEventListener('wheel', (e) => {
      e.stopPropagation();
    }, { passive: true });
    hudPanel.addEventListener('touchmove', (e) => {
      e.stopPropagation();
    }, { passive: true });
  }

  document.querySelectorAll('#audio-toggle, [data-audio-toggle], .hud-audio-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const nowEnabled = wayneAudio.toggle();
      if (!nowEnabled) {
        if (typeof pauseCurrentSoundtrack === 'function') {
          pauseCurrentSoundtrack();
        }
      }
      triggerHaptic(15);
    });
  });

  // Update Telemetry on scroll
  const sections = Array.from(document.querySelectorAll('section[id], header[id]'));
  const sectionLabels = (window.M4_CONFIG && window.M4_CONFIG.sections) || {
    top: 'SEC|00 ORBIT',
    hero: 'SEC|01 HERO',
    'teardown-stage': 'SEC|01A TEARDOWN',
    'wayne-terminal-section': 'SEC|01B TERMINAL',
    machine: 'SEC|02 MACHINE',
    silicon: 'SEC|03 SILICON',
    proof: 'SEC|04 PROOF',
    armor: 'SEC|05 ARMOR',
    specs: 'SEC|06 SPECS',
    models: 'SEC|07 MODELS',
  };

  let activeSectionId = 'hero';

  if ('IntersectionObserver' in window && sections.length) {
    const secObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.target.id) {
            activeSectionId = entry.target.id;
            if (hudSec) {
              hudSec.textContent = sectionLabels[activeSectionId] || `SEC|${activeSectionId.toUpperCase()}`;
            }
          }
        });
      },
      { threshold: 0.25 }
    );
    sections.forEach((sec) => secObserver.observe(sec));
  }

  if (window.M4Router) {
    window.M4Router.on((route) => {
      const is3dDeepLink = Boolean(route.scene || route.component);
      const shouldJumpInitial = route.source === 'initial' && is3dDeepLink;

      if (!route.section && !shouldJumpInitial) {
        if (route.source === 'popstate' && !route.scene && !route.component && !route.hash) {
          window.scrollTo({ top: 0, behavior: prefersReducedMotion() || !motionEnabled ? 'auto' : 'smooth' });
        }
        return;
      }

      const targetId = route.section || 'teardown-stage';
      const target = document.getElementById(targetId);
      if (!target) return;

      const instant = shouldJumpInitial || prefersReducedMotion() || !motionEnabled;
      const scrollToTarget = (useAuto) => {
        if (targetId === 'teardown-stage') {
          const top = Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY));
          window.scrollTo({ top, behavior: useAuto ? 'auto' : 'smooth' });
        } else {
          target.scrollIntoView({
            behavior: useAuto ? 'auto' : 'smooth',
            block: 'start'
          });
        }
      };

      scrollToTarget(instant);

      if (shouldJumpInitial && document.readyState !== 'complete') {
        window.addEventListener('load', () => {
          scrollToTarget(true);
        }, { once: true });
      }
    });

    let lastRouteKey = '';
    window.M4Router.on((route) => {
      const key = [route.profile, route.mode, route.section, route.scene, route.step, route.component].join('|');
      if (key === lastRouteKey) return;
      if (lastRouteKey && window.wayneAudio) {
        window.wayneAudio.play(route.component ? 'component-lock' : 'scene-enter');
      }
      lastRouteKey = key;
    });
  }

  // Footer collision avoidance with strict top-boundary clamp against .site-header
  const footerElement = document.querySelector('.site-footer');
  let footerIsIntersecting = false;
  let hudFooterClampTicking = false;
  const updateHudFooterClamp = () => {
    if (!hudTray || !footerElement) return;
    const footerRect = footerElement.getBoundingClientRect();
    const isVisible = footerRect.top < window.innerHeight && footerRect.bottom > 0;
    if (!isVisible && !footerIsIntersecting) {
      hudTray.style.transform = '';
      hudTray.classList.remove('hud-tray--open-down', 'is-clamped');
      return;
    }
    const overlap = Math.max(0, window.innerHeight - footerRect.top);
    if (overlap <= 0) {
      hudTray.style.transform = '';
      hudTray.classList.remove('hud-tray--open-down', 'is-clamped');
      return;
    }
    hudTray.classList.add('is-clamped');
    const headerRect = header ? header.getBoundingClientRect() : { height: 84, bottom: 84 };
    const headerHeight = headerRect.height || 84;
    const maxTranslate = Math.max(0, window.innerHeight - (headerHeight + 64));
    const trayHeight = hudTray.offsetHeight || 48;
    const bottomMargin = 20;
    const topClearanceMax = Math.max(0, window.innerHeight - trayHeight - bottomMargin - (headerRect.bottom + 16));
    const safeOverlap = Math.min(overlap + 16, maxTranslate, topClearanceMax);
    hudTray.style.transform = `translate3d(0, -${Math.round(safeOverlap)}px, 0)`;
    const trayRect = hudTray.getBoundingClientRect();
    hudTray.classList.toggle('hud-tray--open-down', trayRect.top < window.innerHeight * 0.45);
  };

  const scheduleHudFooterClamp = () => {
    if (hudFooterClampTicking) return;
    hudFooterClampTicking = true;
    requestAnimationFrame(() => {
      updateHudFooterClamp();
      hudFooterClampTicking = false;
    });
  };

  if (hudTray && footerElement && 'IntersectionObserver' in window) {
    const footerObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          footerIsIntersecting = entry.isIntersecting;
          scheduleHudFooterClamp();
        });
      },
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1.0] }
    );
    footerObserver.observe(footerElement);
    window.addEventListener('scroll', () => {
      if (footerIsIntersecting) scheduleHudFooterClamp();
    }, { passive: true });
    window.addEventListener('resize', scheduleHudFooterClamp, { passive: true });
  }

  // Auto-hide bottom-right HUD tray while 3D teardown stage is in view
  const teardownStageEl = document.getElementById('teardown-stage');
  if (hudTray && teardownStageEl && 'IntersectionObserver' in window) {
    const stageObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          hudTray.classList.toggle('is-stage-hidden', entry.isIntersecting);
        });
      },
      { threshold: 0.08 }
    );
    stageObserver.observe(teardownStageEl);
  }

  // Gotham Clock Sync for HUD
  const updateHudClock = () => {
    if (hudTime) {
      const now = new Date();
      const formatter = new Intl.DateTimeFormat('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });
      hudTime.textContent = `Gotham ${formatter.format(now)}`;
    }
  };
  updateHudClock();
  window.setInterval(updateHudClock, 1000);

  // Sync scroll depth in HUD (throttled via RAF with cached scroll height)
  let hudScrollTicking = false;
  let cachedMaxScroll = 0;
  const updateCachedMaxScroll = () => {
    cachedMaxScroll = document.documentElement.scrollHeight - window.innerHeight;
  };
  window.addEventListener('resize', updateCachedMaxScroll, { passive: true });
  updateCachedMaxScroll();

  window.addEventListener('scroll', () => {
    if (!hudScroll || hudScrollTicking) return;
    hudScrollTicking = true;
    requestAnimationFrame(() => {
      const maxScroll = cachedMaxScroll > 0 ? cachedMaxScroll : (document.documentElement.scrollHeight - window.innerHeight);
      const pct = maxScroll > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / maxScroll) * 100))) : 0;
      hudScroll.textContent = `${String(pct).padStart(2, '0')}%`;
      hudScrollTicking = false;
    });
  }, { passive: true });

  // Update HUD workload display
  window.addEventListener('workloadchange', (e) => {
    if (hudWorkload && e.detail && e.detail.name) {
      hudWorkload.textContent = `${e.detail.name} Profile`;
    }
  });

  // Animated Waveform Canvases (CPU / GPU)
  const cpuCanvas = document.getElementById('telemetry-cpu-canvas');
  const gpuCanvas = document.getElementById('telemetry-gpu-canvas');

  if (cpuCanvas && gpuCanvas && cpuCanvas.getContext) {
    const cpuCtx = cpuCanvas.getContext('2d');
    const gpuCtx = gpuCanvas.getContext('2d');
    let waveT = 0;
    let waveRaf = 0;

    const drawWaveforms = () => {
      const cw = cpuCanvas.width;
      const ch = cpuCanvas.height;
      cpuCtx.clearRect(0, 0, cw, ch);
      cpuCtx.strokeStyle = root.getAttribute('data-theme') === 'batcomputer' ? '#FF2A2A' : '#0071E3';
      cpuCtx.lineWidth = 1.5;
      cpuCtx.beginPath();
      for (let x = 0; x < cw; x += 4) {
        const y = (ch / 2) + Math.sin(x * 0.08 + waveT) * 7 + Math.cos(x * 0.16 + waveT * 1.5) * 4;
        if (x === 0) cpuCtx.moveTo(x, y);
        else cpuCtx.lineTo(x, y);
      }
      cpuCtx.stroke();

      const gw = gpuCanvas.width;
      const gh = gpuCanvas.height;
      gpuCtx.clearRect(0, 0, gw, gh);
      gpuCtx.strokeStyle = '#70aacc';
      gpuCtx.lineWidth = 1.5;
      gpuCtx.beginPath();
      for (let x = 0; x < gw; x += 4) {
        const y = (gh / 2) + Math.sin(x * 0.05 - waveT) * 8 + Math.sin(x * 0.18 + waveT) * 3;
        if (x === 0) gpuCtx.moveTo(x, y);
        else gpuCtx.lineTo(x, y);
      }
      gpuCtx.stroke();
    };

    const renderWaveforms = () => {
      waveRaf = 0;
      if (!hudOpen || !motionEnabled || prefersReducedMotion() || document.hidden) return;
      waveT += 0.06;
      drawWaveforms();
      waveRaf = requestAnimationFrame(renderWaveforms);
    };

    syncHudWaveforms = () => {
      if (hudOpen && !document.hidden) {
        drawWaveforms();
        if (motionEnabled && !prefersReducedMotion() && !waveRaf) {
          waveRaf = requestAnimationFrame(renderWaveforms);
        }
      } else if (waveRaf) {
        cancelAnimationFrame(waveRaf);
        waveRaf = 0;
      }
    };

    document.addEventListener('visibilitychange', syncHudWaveforms);
    window.addEventListener('motionchange', syncHudWaveforms);
    window.addEventListener('realityModeChange', () => {
      if (hudOpen) drawWaveforms();
    });
  }

  /* ----------------------------------------------------------------------
     Stat Counter & Benchmark Bar Interpolations
  ---------------------------------------------------------------------- */
  const countElements = document.querySelectorAll('[data-count]');
  if ('IntersectionObserver' in window && countElements.length) {
    const counterObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        counterObserver.unobserve(el);

        const targetStr = el.dataset.count;
        const targetVal = parseFloat(targetStr);
        if (isNaN(targetVal)) return;

        if (!motionEnabled || prefersReducedMotion()) {
          el.childNodes[0].nodeValue = targetStr;
          return;
        }

        const isFloat = targetStr.includes('.');
        const duration = 1200;
        const startTime = performance.now();

        const animateCount = (now) => {
          const progress = Math.min(1, (now - startTime) / duration);
          const ease = 1 - Math.pow(1 - progress, 3);
          const current = (targetVal * ease).toFixed(isFloat ? 1 : 0);
          el.childNodes[0].nodeValue = current;

          if (progress < 1) requestAnimationFrame(animateCount);
          else el.childNodes[0].nodeValue = targetStr;
        };
        requestAnimationFrame(animateCount);
      });
    }, { threshold: 0.2 });

    countElements.forEach((el) => counterObserver.observe(el));
  }

  // Audio click on buttons and interactive navigation
  document.querySelectorAll('.btn, .specs__print, .menu-toggle, .nav__link, .hud-quicknav a, .footer__nav a').forEach((btn) => {
    btn.addEventListener('click', () => {
      wayneAudio.play('click');
      triggerHaptic(12);
    });
  });

  /* ----------------------------------------------------------------------
     Wayne Applied Sciences — Acoustic Terminal (Original Web Audio Ambience)
     Zero external samples: pure procedural oscillators, noise, IR reverb, FFT
  ---------------------------------------------------------------------- */
  const AMBIENCE_PRESETS = [
    {
      id: 'shell',
      title: 'SUB-LEVEL 04 // FANLESS DRONE',
      artist: '55 Hz + 82.5 Hz · Low-Pass Noise Bed',
      tempo: 50
    },
    {
      id: 'screen',
      title: 'XDR // CRYSTALLINE FIELD',
      artist: '900 Hz Shimmer Pad · Detuned Harmonics',
      tempo: 66
    },
    {
      id: 'exploded',
      title: 'M4 DIE // TEARDOWN PULSE',
      artist: '1.2 s Sub-Bass Pulse · Radar Ticks',
      tempo: 50
    },
    {
      id: 'edge',
      title: 'EDGE // TELEMETRY PINGS',
      artist: 'Stereo Telemetry Pings · High Cutoff',
      tempo: 78
    }
  ];

  let currentTrackIndex = 0;
  let isAmbienceActive = false;
  let ambienceVolume = 0.4;
  let isAmbienceMuted = false;

  const triggerEl = document.getElementById('soundtrack-trigger');
  const drawerEl = document.getElementById('soundtrack-drawer');
  const backdropEl = document.getElementById('soundtrack-backdrop');
  const closeBtn = document.getElementById('soundtrack-close');
  const playBtn = document.getElementById('soundtrack-play');
  const prevBtn = document.getElementById('soundtrack-prev');
  const nextBtn = document.getElementById('soundtrack-next');
  const volumeSlider = document.getElementById('soundtrack-volume');
  const volumeValEl = document.getElementById('soundtrack-volume-val');
  const volumeMuteBtn = document.getElementById('soundtrack-volume-mute');
  const currentTitleEl = document.getElementById('soundtrack-current-title');
  const currentArtistEl = document.getElementById('soundtrack-current-artist');
  const eqStateEl = document.getElementById('soundtrack-eq-state');
  const trackCards = document.querySelectorAll('.soundtrack-track-card');
  const visualizerCanvas = document.getElementById('soundtrack-canvas');

  class WayneAmbienceEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.modeFilter = null;
      this.compressor = null;
      this.analyser = null;
      this.reverbConvolver = null;
      this.reverbSend = null;
      this.delayNode = null;
      this.delayFeedback = null;
      this.noiseBuffer = null;
      this.irBuffer = null;
      this.activeNodes = [];
      this.turbineOsc = null;
      this.turbineGain = null;
      this.turbineFilter = null;
      this.presetId = 'shell';
      this.mode = this.readMode();
      this.playing = false;
      this.volume = 0.4;
      this.muted = false;
      this.schedulerTimer = 0;
      this.nextTickTime = 0;
      this.nextPulseTime = 0;
      this.nextAlertTime = 0;
      this.tickStep = 0;
    }

    readMode() {
      if (window.M4Router && window.M4Router.route && window.M4Router.route.mode) {
        return window.M4Router.route.mode === 'batcomputer' ? 'batcomputer' : 'apple';
      }
      if (window.macbookBridge && typeof window.macbookBridge.getState === 'function') {
        const m = window.macbookBridge.getState().mode;
        if (m === 'batcomputer' || m === 'apple') return m;
      }
      return root.getAttribute('data-theme') === 'batcomputer' ? 'batcomputer' : 'apple';
    }

    ensureGraph() {
      if (!wayneAudio.initialized) wayneAudio.init();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!this.ctx) {
        this.ctx = wayneAudio.ctx || (AudioCtx ? new AudioCtx() : null);
      }
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.masterGain) {
        const ctx = this.ctx;
        this.masterGain = ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);

        this.modeFilter = ctx.createBiquadFilter();
        this.modeFilter.type = 'lowpass';
        this.modeFilter.frequency.setValueAtTime(this.mode === 'batcomputer' ? 680 : 12000, ctx.currentTime);
        this.modeFilter.Q.setValueAtTime(0.7, ctx.currentTime);

        this.compressor = ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-18, ctx.currentTime);
        this.compressor.knee.setValueAtTime(24, ctx.currentTime);
        this.compressor.ratio.setValueAtTime(4, ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.005, ctx.currentTime);
        this.compressor.release.setValueAtTime(0.25, ctx.currentTime);

        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.78;

        this.masterGain.connect(this.modeFilter);
        this.modeFilter.connect(this.compressor);
        this.compressor.connect(this.analyser);
        this.analyser.connect(ctx.destination);

        // Runtime-generated pink-brown noise buffer (created once and reused)
        const noiseLen = Math.floor(ctx.sampleRate * 2.5);
        this.noiseBuffer = ctx.createBuffer(2, noiseLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const data = this.noiseBuffer.getChannelData(ch);
          let last = 0;
          for (let i = 0; i < noiseLen; i++) {
            const white = Math.random() * 2 - 1;
            last = (last + 0.03 * white) / 1.03;
            data[i] = last * 3.0;
          }
        }

        // Runtime-generated impulse response buffer for reverb (no downloads)
        const irLen = Math.floor(ctx.sampleRate * 1.8);
        this.irBuffer = ctx.createBuffer(2, irLen, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const chData = this.irBuffer.getChannelData(ch);
          for (let i = 0; i < irLen; i++) {
            const env = Math.pow(1 - i / irLen, 2.8);
            chData[i] = (Math.random() * 2 - 1) * env * 0.45;
          }
        }

        this.reverbConvolver = ctx.createConvolver();
        this.reverbConvolver.buffer = this.irBuffer;
        this.reverbSend = ctx.createGain();
        this.reverbSend.gain.setValueAtTime(0.28, ctx.currentTime);
        this.reverbSend.connect(this.reverbConvolver);
        this.reverbConvolver.connect(this.masterGain);

        this.delayNode = ctx.createDelay(1.0);
        this.delayNode.delayTime.setValueAtTime(0.36, ctx.currentTime);
        this.delayFeedback = ctx.createGain();
        this.delayFeedback.gain.setValueAtTime(0.26, ctx.currentTime);
        const delayOut = ctx.createGain();
        delayOut.gain.setValueAtTime(0.24, ctx.currentTime);
        this.delayNode.connect(this.delayFeedback);
        this.delayFeedback.connect(this.delayNode);
        this.delayNode.connect(delayOut);
        delayOut.connect(this.masterGain);
        delayOut.connect(this.reverbSend);
      }

      return true;
    }

    clearNodes() {
      if (this.schedulerTimer) {
        clearTimeout(this.schedulerTimer);
        this.schedulerTimer = 0;
      }
      this.activeNodes.forEach((node) => {
        try {
          if (typeof node.stop === 'function') node.stop();
        } catch {}
        try {
          if (typeof node.disconnect === 'function') node.disconnect();
        } catch {}
      });
      this.activeNodes = [];
      this.turbineOsc = null;
      this.turbineGain = null;
      this.turbineFilter = null;
    }

    syncMasterGain() {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const target = this.playing && !this.muted ? Math.max(0.0001, this.volume * 0.52) : 0.0001;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(target, now, 0.06);
    }

    applyBatcomputerLayer() {
      if (!this.ctx || !this.playing) return;
      const now = this.ctx.currentTime;
      const isBat = this.mode === 'batcomputer';
      if (this.modeFilter) {
        const cutoff = isBat ? 640 : 12000;
        this.modeFilter.frequency.setTargetAtTime(cutoff, now, 0.12);
      }
      if (this.turbineGain && this.turbineOsc) {
        const rpm = window.macbookBridge && typeof window.macbookBridge.getState === 'function'
          ? (window.macbookBridge.getState().turbineRpm || 1850)
          : (isBat ? 5400 : 1850);
        const whineFreq = 88 + ((rpm - 1850) / 3550) * 140;
        this.turbineOsc.frequency.setTargetAtTime(Math.max(70, Math.min(280, whineFreq)), now, 0.15);
        this.turbineGain.gain.setTargetAtTime(isBat ? 0.055 : 0.0001, now, 0.15);
      }
    }

    scheduleNote(freq, startTime, dur, gainVal, type = 'sine', pan = 0, sendWet = true) {
      if (!this.ctx || !this.playing) return;
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(gainVal, startTime + Math.min(0.02, dur * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(pan, startTime);
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.masterGain);
        if (sendWet && this.reverbSend) panner.connect(this.reverbSend);
        if (sendWet && this.delayNode) panner.connect(this.delayNode);
      } else {
        osc.connect(gain);
        gain.connect(this.masterGain);
        if (sendWet && this.reverbSend) gain.connect(this.reverbSend);
      }

      osc.start(startTime);
      osc.stop(startTime + dur + 0.04);
    }

    scheduleSubPulse(startTime, baseFreq, endFreq, dur, gainVal) {
      if (!this.ctx || !this.playing) return;
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, startTime);
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + dur);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(gainVal, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.04);
    }

    runLookaheadScheduler() {
      if (!this.playing || !this.ctx) return;
      const now = this.ctx.currentTime;
      const lookahead = now + 0.25;

      // Preset-specific lookahead events
      if (this.presetId === 'screen') {
        while (this.nextTickTime < lookahead) {
          const freqs = [2640, 3520, 1980, 2970];
          const f = freqs[this.tickStep % freqs.length];
          const pan = ((this.tickStep % 2) === 0 ? -0.35 : 0.35);
          this.scheduleNote(f, this.nextTickTime, 0.24, 0.028, 'sine', pan, true);
          this.tickStep++;
          this.nextTickTime += 1.45;
        }
      } else if (this.presetId === 'exploded') {
        while (this.nextPulseTime < lookahead) {
          this.scheduleSubPulse(this.nextPulseTime, 58, 36, 0.45, 0.22);
          this.nextPulseTime += 1.2;
        }
        while (this.nextTickTime < lookahead) {
          const isSweep = (this.tickStep % 4) === 2;
          if (isSweep) {
            // Faint radar sweep feel
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            const f = this.ctx.createBiquadFilter();
            f.type = 'bandpass';
            f.frequency.setValueAtTime(420, this.nextTickTime);
            f.frequency.exponentialRampToValueAtTime(980, this.nextTickTime + 0.22);
            f.Q.setValueAtTime(2.5, this.nextTickTime);
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(420, this.nextTickTime);
            osc.frequency.exponentialRampToValueAtTime(920, this.nextTickTime + 0.22);
            g.gain.setValueAtTime(0.0001, this.nextTickTime);
            g.gain.linearRampToValueAtTime(0.045, this.nextTickTime + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, this.nextTickTime + 0.25);
            osc.connect(f);
            f.connect(g);
            g.connect(this.masterGain);
            if (this.reverbSend) g.connect(this.reverbSend);
            osc.start(this.nextTickTime);
            osc.stop(this.nextTickTime + 0.28);
          } else {
            const mf = (this.tickStep % 2) === 0 ? 1480 : 2210;
            this.scheduleNote(mf, this.nextTickTime, 0.07, 0.032, 'triangle', -0.2, true);
          }
          this.tickStep++;
          this.nextTickTime += 0.6;
        }
      } else if (this.presetId === 'edge') {
        while (this.nextTickTime < lookahead) {
          const pings = [1320, 1760, 2093, 1568];
          const panSeq = [-0.55, 0.55, -0.35, 0.45];
          const pf = pings[this.tickStep % pings.length];
          const pan = panSeq[this.tickStep % panSeq.length];
          this.scheduleNote(pf, this.nextTickTime, 0.28, 0.042, 'sine', pan, true);
          this.tickStep++;
          this.nextTickTime += 0.85;
        }
      }

      // Batcomputer subtle red-alert sub-pulse + RPM whine tracking
      if (this.mode === 'batcomputer') {
        while (this.nextAlertTime < lookahead) {
          this.scheduleSubPulse(this.nextAlertTime, 76, 44, 0.35, 0.14);
          this.nextAlertTime += 2.4;
        }
        this.applyBatcomputerLayer();
      }

      this.schedulerTimer = setTimeout(() => this.runLookaheadScheduler(), 180);
    }

    startAmbience(presetId) {
      const id = AMBIENCE_PRESETS.some((p) => p.id === presetId) ? presetId : (AMBIENCE_PRESETS[currentTrackIndex]?.id || 'shell');
      if (!this.ensureGraph()) return false;
      this.clearNodes();
      this.presetId = id;
      this.playing = true;

      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Helper to register nodes for clean stop/cleanup
      const track = (node) => {
        this.activeNodes.push(node);
        return node;
      };

      // Continuous low-level turbine layer (modulated by batcomputer mode & turbineRpm)
      this.turbineOsc = track(ctx.createOscillator());
      this.turbineOsc.type = 'triangle';
      this.turbineFilter = track(ctx.createBiquadFilter());
      this.turbineFilter.type = 'bandpass';
      this.turbineFilter.frequency.setValueAtTime(180, now);
      this.turbineFilter.Q.setValueAtTime(3.2, now);
      this.turbineGain = track(ctx.createGain());
      this.turbineGain.gain.setValueAtTime(0.0001, now);
      this.turbineOsc.connect(this.turbineFilter);
      this.turbineFilter.connect(this.turbineGain);
      this.turbineGain.connect(this.masterGain);
      this.turbineOsc.start(now);

      // Shared procedural noise bed
      const noiseSrc = track(ctx.createBufferSource());
      noiseSrc.buffer = this.noiseBuffer;
      noiseSrc.loop = true;

      const noiseFilter = track(ctx.createBiquadFilter());
      const noiseGain = track(ctx.createGain());

      if (id === 'shell') {
        // 1. Sub-Level 04 // Fanless Drone: ~55 Hz + 82.5 Hz + ~320 Hz LP noise bed
        noiseFilter.type = 'lowpass';
        noiseFilter.frequency.setValueAtTime(320, now);
        noiseFilter.Q.setValueAtTime(0.9, now);
        noiseGain.gain.setValueAtTime(0.16, now);

        const lfo = track(ctx.createOscillator());
        const lfoGain = track(ctx.createGain());
        lfo.frequency.setValueAtTime(0.07, now);
        lfoGain.gain.setValueAtTime(55, now);
        lfo.connect(lfoGain);
        lfoGain.connect(noiseFilter.frequency);
        lfo.start(now);

        const osc1 = track(ctx.createOscillator());
        const g1 = track(ctx.createGain());
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(55, now);
        g1.gain.setValueAtTime(0.14, now);
        osc1.connect(g1);
        g1.connect(this.masterGain);
        osc1.start(now);

        const osc2 = track(ctx.createOscillator());
        const g2 = track(ctx.createGain());
        osc2.type = 'triangle';
        osc2.frequency.setValueAtTime(82.5, now);
        g2.gain.setValueAtTime(0.06, now);
        osc2.connect(g2);
        g2.connect(this.masterGain);
        if (this.reverbSend) g2.connect(this.reverbSend);
        osc2.start(now);
      } else if (id === 'screen') {
        // 2. XDR // Crystalline Field: raised pad (~900 Hz), LFO sweep, detuned shimmer
        noiseFilter.type = 'lowpass';
        noiseFilter.frequency.setValueAtTime(900, now);
        noiseFilter.Q.setValueAtTime(1.1, now);
        noiseGain.gain.setValueAtTime(0.11, now);

        const padFilter = track(ctx.createBiquadFilter());
        padFilter.type = 'lowpass';
        padFilter.frequency.setValueAtTime(900, now);
        padFilter.Q.setValueAtTime(1.4, now);

        const lfo = track(ctx.createOscillator());
        const lfoGain = track(ctx.createGain());
        lfo.frequency.setValueAtTime(0.12, now);
        lfoGain.gain.setValueAtTime(340, now);
        lfo.connect(lfoGain);
        lfoGain.connect(padFilter.frequency);
        lfo.start(now);

        const padBus = track(ctx.createGain());
        padBus.gain.setValueAtTime(0.12, now);
        padBus.connect(padFilter);
        padFilter.connect(this.masterGain);
        if (this.reverbSend) padFilter.connect(this.reverbSend);

        [
          { f: 110, detune: 0, type: 'sine', g: 0.5 },
          { f: 164.81, detune: 0, type: 'triangle', g: 0.32 },
          { f: 220, detune: 5, type: 'sine', g: 0.25 },
          { f: 220, detune: -6, type: 'sine', g: 0.25 }
        ].forEach((voice) => {
          const osc = track(ctx.createOscillator());
          const vg = track(ctx.createGain());
          osc.type = voice.type;
          osc.frequency.setValueAtTime(voice.f, now);
          osc.detune.setValueAtTime(voice.detune, now);
          vg.gain.setValueAtTime(voice.g, now);
          osc.connect(vg);
          vg.connect(padBus);
          osc.start(now);
        });
      } else if (id === 'exploded') {
        // 3. M4 Die // Teardown Pulse: 1.2s sub pulse + radar sweep + metallic ticks
        noiseFilter.type = 'lowpass';
        noiseFilter.frequency.setValueAtTime(420, now);
        noiseFilter.Q.setValueAtTime(1.0, now);
        noiseGain.gain.setValueAtTime(0.14, now);

        const bedOsc = track(ctx.createOscillator());
        const bedGain = track(ctx.createGain());
        bedOsc.type = 'sine';
        bedOsc.frequency.setValueAtTime(65.4, now);
        bedGain.gain.setValueAtTime(0.08, now);
        bedOsc.connect(bedGain);
        bedGain.connect(this.masterGain);
        bedOsc.start(now);
      } else {
        // 4. Edge // Telemetry Pings: higher cutoff minimal bed + sparse stereo pings
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.setValueAtTime(1400, now);
        noiseFilter.Q.setValueAtTime(0.8, now);
        noiseGain.gain.setValueAtTime(0.045, now);

        const thinOsc = track(ctx.createOscillator());
        const thinGain = track(ctx.createGain());
        thinOsc.type = 'sine';
        thinOsc.frequency.setValueAtTime(220, now);
        thinGain.gain.setValueAtTime(0.03, now);
        thinOsc.connect(thinGain);
        thinGain.connect(this.masterGain);
        if (this.reverbSend) thinGain.connect(this.reverbSend);
        thinOsc.start(now);
      }

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.masterGain);
      noiseSrc.start(now);

      this.nextTickTime = now + 0.05;
      this.nextPulseTime = now + 0.05;
      this.nextAlertTime = now + 0.4;
      this.tickStep = 0;

      this.applyBatcomputerLayer();
      this.syncMasterGain();
      this.runLookaheadScheduler();
      return true;
    }

    stopAmbience() {
      this.playing = false;
      this.syncMasterGain();
      this.clearNodes();
    }

    setAmbienceVolume(value) {
      const v = Number(value);
      this.volume = isNaN(v) ? 0.4 : Math.max(0, Math.min(1, v));
      this.syncMasterGain();
    }

    setAmbienceMuted(muted) {
      this.muted = Boolean(muted);
      this.syncMasterGain();
    }

    setAmbienceMode(mode) {
      this.mode = mode === 'batcomputer' ? 'batcomputer' : 'apple';
      this.applyBatcomputerLayer();
    }

    isAmbiencePlaying() {
      return this.playing;
    }

    getAnalyser() {
      return this.analyser;
    }
  }

  const wayneAmbience = new WayneAmbienceEngine();
  window.wayneAmbience = wayneAmbience;
  // Also extend window.wayneAudio with ambience methods
  wayneAudio.startAmbience = (presetId) => wayneAmbience.startAmbience(presetId);
  wayneAudio.stopAmbience = () => wayneAmbience.stopAmbience();
  wayneAudio.setAmbienceVolume = (val) => wayneAmbience.setAmbienceVolume(val);
  wayneAudio.setAmbienceMuted = (muted) => wayneAmbience.setAmbienceMuted(muted);
  wayneAudio.setAmbienceMode = (mode) => wayneAmbience.setAmbienceMode(mode);
  wayneAudio.isAmbiencePlaying = () => wayneAmbience.isAmbiencePlaying();
  wayneAudio.getAnalyser = () => wayneAmbience.getAnalyser();

  function syncAmbienceUI(playing) {
    isAmbienceActive = playing;
    if (playBtn) {
      const iconPlay = playBtn.querySelector('.icon-play');
      const iconPause = playBtn.querySelector('.icon-pause');
      if (iconPlay) iconPlay.style.display = playing ? 'none' : 'block';
      if (iconPause) iconPause.style.display = playing ? 'block' : 'none';
      playBtn.setAttribute('aria-label', playing ? 'Pause ambience' : 'Play ambience');
    }

    if (drawerEl) drawerEl.classList.toggle('is-playing', playing);
    if (triggerEl) triggerEl.classList.toggle('is-playing', playing);
    if (eqStateEl) eqStateEl.textContent = playing ? 'SYNTHESIZING' : 'STANDBY';
  }

  function startCurrentAmbience() {
    const preset = AMBIENCE_PRESETS[currentTrackIndex] || AMBIENCE_PRESETS[0];
    wayneAmbience.setAmbienceMode(wayneAmbience.readMode());
    wayneAmbience.setAmbienceVolume(ambienceVolume);
    wayneAmbience.setAmbienceMuted(isAmbienceMuted);
    const ok = wayneAmbience.startAmbience(preset.id);
    syncAmbienceUI(ok);
  }

  function stopCurrentAmbience() {
    wayneAmbience.stopAmbience();
    syncAmbienceUI(false);
  }

  function selectAmbiencePreset(index, autoPlay = true) {
    if (index < 0) index = AMBIENCE_PRESETS.length - 1;
    if (index >= AMBIENCE_PRESETS.length) index = 0;
    currentTrackIndex = index;
    const preset = AMBIENCE_PRESETS[index];

    if (currentTitleEl) currentTitleEl.textContent = preset.title;
    if (currentArtistEl) currentArtistEl.textContent = preset.artist;

    trackCards.forEach((card, idx) => {
      const isActive = idx === index;
      card.classList.toggle('is-active', isActive);
      card.setAttribute('aria-checked', String(isActive));
    });

    if (autoPlay) {
      startCurrentAmbience();
    }
  }

  // Drawer Open / Close / Accessibility (Smooth CSS Transform, zero display:none snap)
  if (drawerEl && !drawerEl.classList.contains('is-open')) {
    drawerEl.inert = true;
  }

  let syncVisualizerLoop = () => {};

  function openSoundtrackDrawer() {
    if (!drawerEl || !backdropEl || !triggerEl) return;
    drawerEl.removeAttribute('hidden');
    drawerEl.inert = false;
    drawerEl.classList.add('is-open');
    backdropEl.classList.add('is-open');
    document.documentElement.classList.add('soundtrack-open');
    if (window.M4Lenis && typeof window.M4Lenis.stop === 'function') {
      window.M4Lenis.stop();
    }
    drawerEl.setAttribute('aria-hidden', 'false');
    triggerEl.setAttribute('aria-expanded', 'true');
    wayneAudio.play('chirp');
    triggerHaptic('medium');
    syncVisualizerLoop();

    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function closeSoundtrackDrawer() {
    if (!drawerEl || !backdropEl || !triggerEl) return;
    drawerEl.classList.remove('is-open');
    backdropEl.classList.remove('is-open');
    document.documentElement.classList.remove('soundtrack-open');
    if (window.M4Lenis && typeof window.M4Lenis.start === 'function') {
      window.M4Lenis.start();
    }
    drawerEl.setAttribute('aria-hidden', 'true');
    drawerEl.inert = true;
    triggerEl.setAttribute('aria-expanded', 'false');
    wayneAudio.play('click');
    triggerHaptic('micro');
    syncVisualizerLoop();
    triggerEl.focus();
  }

  if (drawerEl) {
    drawerEl.addEventListener('wheel', (e) => {
      e.stopPropagation();
    }, { passive: false });
    drawerEl.addEventListener('touchmove', (e) => {
      e.stopPropagation();
    }, { passive: true });
  }

  if (triggerEl) {
    triggerEl.addEventListener('click', () => {
      const isOpen = drawerEl && drawerEl.classList.contains('is-open');
      if (isOpen) closeSoundtrackDrawer();
      else openSoundtrackDrawer();
    });
  }

  if (closeBtn) closeBtn.addEventListener('click', closeSoundtrackDrawer);
  if (backdropEl) backdropEl.addEventListener('click', closeSoundtrackDrawer);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawerEl && drawerEl.classList.contains('is-open')) {
      closeSoundtrackDrawer();
    }
  });

  // Sync with global audio state and Batcomputer reality mode
  window.addEventListener('audiostatechange', (e) => {
    if (e && e.detail && e.detail.enabled === false) {
      stopCurrentAmbience();
    }
  });

  window.addEventListener('realityModeChange', (e) => {
    const mode = e && e.detail && e.detail.mode ? e.detail.mode : wayneAmbience.readMode();
    wayneAmbience.setAmbienceMode(mode);
  });

  if (window.M4Router) {
    window.M4Router.on((route) => {
      if (route && route.mode) {
        wayneAmbience.setAmbienceMode(route.mode);
      }
    });
  }

  // Transport Controls (explicit user action only)
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      if (isAmbienceActive) {
        stopCurrentAmbience();
        wayneAudio.play('click');
        triggerHaptic(14);
      } else {
        if (!wayneAudio.isEnabled()) {
          wayneAudio.toggle();
        }
        startCurrentAmbience();
        wayneAudio.play('click');
        triggerHaptic(14);
      }
    });
  }

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (!wayneAudio.isEnabled()) wayneAudio.toggle();
      wayneAudio.play('click');
      triggerHaptic(12);
      selectAmbiencePreset(currentTrackIndex - 1, true);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (!wayneAudio.isEnabled()) wayneAudio.toggle();
      wayneAudio.play('click');
      triggerHaptic(12);
      selectAmbiencePreset(currentTrackIndex + 1, true);
    });
  }

  trackCards.forEach((card, index) => {
    card.addEventListener('click', () => {
      if (!wayneAudio.isEnabled()) wayneAudio.toggle();
      wayneAudio.play('click');
      triggerHaptic(12);
      selectAmbiencePreset(index, true);
    });
  });

  // Volume & Mute Controls
  if (volumeSlider) {
    volumeSlider.addEventListener('input', (e) => {
      const val = parseInt(e.target.value, 10);
      const pct = isNaN(val) ? 40 : Math.max(0, Math.min(100, val));
      ambienceVolume = pct / 100;
      if (volumeValEl) volumeValEl.textContent = `${pct}%`;

      if (isAmbienceMuted && pct > 0) {
        isAmbienceMuted = false;
        if (volumeMuteBtn) {
          volumeMuteBtn.classList.remove('is-muted');
          volumeMuteBtn.setAttribute('aria-label', 'Mute ambience');
        }
        wayneAmbience.setAmbienceMuted(false);
      }

      wayneAmbience.setAmbienceVolume(ambienceVolume);
    });
  }

  if (volumeMuteBtn) {
    volumeMuteBtn.addEventListener('click', () => {
      isAmbienceMuted = !isAmbienceMuted;
      wayneAudio.play('click');
      triggerHaptic(12);

      if (isAmbienceMuted) {
        volumeMuteBtn.classList.add('is-muted');
        volumeMuteBtn.setAttribute('aria-label', 'Unmute ambience');
        if (volumeValEl) volumeValEl.textContent = 'MUTED';
        wayneAmbience.setAmbienceMuted(true);
      } else {
        volumeMuteBtn.classList.remove('is-muted');
        volumeMuteBtn.setAttribute('aria-label', 'Mute ambience');
        if (volumeValEl) volumeValEl.textContent = `${Math.round(ambienceVolume * 100)}%`;
        wayneAmbience.setAmbienceMuted(false);
        wayneAmbience.setAmbienceVolume(ambienceVolume);
      }
    });
  }

  /* ----------------------------------------------------------------------
     Wayne Applied Sciences — 32-Bar Acoustic Spectrum & Oscilloscope
     Driven by live Web Audio AnalyserNode frequency & time-domain data
  ---------------------------------------------------------------------- */
  if (visualizerCanvas && visualizerCanvas.getContext) {
    const vCtx = visualizerCanvas.getContext('2d');
    const NUM_BARS = 32;
    const barHeights = new Float32Array(NUM_BARS);
    const peakCaps = new Float32Array(NUM_BARS);
    let freqData = null;
    let timeData = null;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displayW = 340;
    const displayH = 88;
    visualizerCanvas.width = displayW * dpr;
    visualizerCanvas.height = displayH * dpr;
    vCtx.scale(dpr, dpr);

    const barWidth = 7;
    const barGap = 3.5;
    const totalW = NUM_BARS * barWidth + (NUM_BARS - 1) * barGap;
    const startX = (displayW - totalW) / 2;
    const baselineY = 70;

    let vStartTime = performance.now();
    let visualizerRaf = 0;

    const drawVisualizerFrame = (timestamp) => {
      const elapsed = (timestamp - vStartTime) / 1000;
      const analyser = wayneAmbience.getAnalyser();
      if (analyser && isAmbienceActive) {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(analyser.frequencyBinCount);
          timeData = new Uint8Array(analyser.fftSize);
        }
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
      }

      vCtx.clearRect(0, 0, displayW, displayH);

      const volMult = isAmbienceMuted ? 0 : ambienceVolume;
      const isMotionActive = motionEnabled && !prefersReducedMotion();
      const isBatTheme = root.getAttribute('data-theme') === 'batcomputer';
      const peakHex = isBatTheme ? '#FF2A2A' : '#0071E3';
      const waveActiveColor = isBatTheme ? 'rgba(255, 42, 42, 0.55)' : 'rgba(0, 113, 227, 0.55)';

      for (let i = 0; i < NUM_BARS; i++) {
        let targetEnergy = 0;

        if (isAmbienceActive && isMotionActive && volMult > 0 && freqData) {
          const binIdx = Math.min(freqData.length - 1, Math.floor((i / NUM_BARS) * freqData.length * 0.75));
          const rawVal = freqData[binIdx] / 255;
          targetEnergy = Math.max(0.05, Math.min(1, rawVal * 1.35 + 0.04));
        } else if (isMotionActive) {
          targetEnergy = Math.sin(elapsed * 1.5 + i * 0.25) * 0.03 + 0.05;
        } else {
          targetEnergy = 0.06 + 0.08 * Math.sin((i / NUM_BARS) * Math.PI);
        }

        const targetH = Math.max(2, targetEnergy * 56);
        barHeights[i] = barHeights[i] * 0.72 + targetH * 0.28;

        if (barHeights[i] >= peakCaps[i]) {
          peakCaps[i] = barHeights[i];
        } else {
          peakCaps[i] = Math.max(2, peakCaps[i] - (isMotionActive ? 0.7 : 0.05));
        }

        const bx = startX + i * (barWidth + barGap);
        const bh = barHeights[i];
        const by = baselineY - bh;

        const grad = vCtx.createLinearGradient(0, baselineY, 0, by);
        if (isBatTheme) {
          grad.addColorStop(0, 'rgba(255, 235, 235, 0.22)');
          grad.addColorStop(0.6, 'rgba(255, 245, 245, 0.72)');
          grad.addColorStop(1, '#ffffff');
        } else {
          // Apple mode: the spectrum card is white, so the bars read black.
          grad.addColorStop(0, 'rgba(13, 15, 18, 0.28)');
          grad.addColorStop(0.6, 'rgba(13, 15, 18, 0.82)');
          grad.addColorStop(1, '#05070a');
        }

        vCtx.fillStyle = grad;
        vCtx.fillRect(bx, by, barWidth, bh);

        const peakY = baselineY - peakCaps[i] - 2;
        vCtx.fillStyle = peakHex;
        vCtx.fillRect(bx, peakY, barWidth, 2);
      }

      vCtx.beginPath();
      const waveY = 79;
      vCtx.moveTo(startX, waveY);

      for (let x = 0; x <= totalW; x += 3) {
        let oscOffset = 0;
        if (isAmbienceActive && isMotionActive && volMult > 0 && timeData) {
          const sampleIdx = Math.min(timeData.length - 1, Math.floor((x / totalW) * timeData.length));
          const normalized = (timeData[sampleIdx] - 128) / 128;
          oscOffset = normalized * 12;
        } else if (isMotionActive) {
          oscOffset = Math.sin(x * 0.03 + elapsed * 1.2) * 0.8;
        }
        vCtx.lineTo(startX + x, waveY + oscOffset);
      }

      vCtx.strokeStyle = isAmbienceActive
        ? waveActiveColor
        : (isBatTheme ? 'rgba(230, 237, 241, 0.2)' : 'rgba(13, 15, 18, 0.28)');
      vCtx.lineWidth = 1.2;
      vCtx.stroke();
    };

    const renderVisualizer = (timestamp) => {
      visualizerRaf = 0;
      const isOpen = drawerEl && drawerEl.classList.contains('is-open');
      if (!isOpen || document.hidden || !motionEnabled || prefersReducedMotion()) return;
      drawVisualizerFrame(timestamp);
      visualizerRaf = requestAnimationFrame(renderVisualizer);
    };

    syncVisualizerLoop = () => {
      const isOpen = drawerEl && drawerEl.classList.contains('is-open');
      if (isOpen && !document.hidden) {
        drawVisualizerFrame(performance.now());
        if (motionEnabled && !prefersReducedMotion() && !visualizerRaf) {
          visualizerRaf = requestAnimationFrame(renderVisualizer);
        }
      } else if (visualizerRaf) {
        cancelAnimationFrame(visualizerRaf);
        visualizerRaf = 0;
      }
    };

    document.addEventListener('visibilitychange', syncVisualizerLoop);
    window.addEventListener('motionchange', syncVisualizerLoop);
    window.addEventListener('realityModeChange', () => {
      if (drawerEl && drawerEl.classList.contains('is-open')) {
        drawVisualizerFrame(performance.now());
      }
    });
  }

  /* ----------------------------------------------------------------------
     Wayne Applied Sciences — Arkham City Hero Atmospheric VFX
     Fixed global snowfall (40 mobile / 80 desktop), subtle thermal embers,
     scroll wind dynamics, and 3D cursor parallax (2D searchlights removed)
  ---------------------------------------------------------------------- */
  const arkhamCanvas = document.getElementById('arkham-canvas');
  const heroSection = document.getElementById('hero');
  const arkhamPerch = document.querySelector('.arkham-perch');
  const arkhamSkyline = document.querySelector('.arkham-skyline');

  if (arkhamCanvas && arkhamCanvas.getContext) {
    const aCtx = arkhamCanvas.getContext('2d');
    let cWidth = window.innerWidth;
    let cHeight = window.innerHeight;

    const resizeArkhamCanvas = () => {
      cWidth = window.innerWidth;
      cHeight = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      arkhamCanvas.width = cWidth * dpr;
      arkhamCanvas.height = cHeight * dpr;
      aCtx.setTransform(1, 0, 0, 1, 0, 0);
      aCtx.scale(dpr, dpr);
    };

    resizeArkhamCanvas();
    window.addEventListener('resize', resizeArkhamCanvas, { passive: true });

    // Snowflakes capped at 20 on mobile and 40 on desktop (batch-rendered for 60fps locked)
    const isMobileVfx = window.innerWidth < 768;
    const MAX_SNOW = isMobileVfx ? 20 : 40;
    const getActiveSnowCount = () => (window.innerWidth < 768 ? 20 : 40);
    const snowflakes = [];
    for (let i = 0; i < MAX_SNOW; i++) {
      snowflakes.push({
        x: Math.random() * (cWidth || 1200),
        y: Math.random() * (cHeight || 800),
        radius: Math.random() * 0.9 + 0.5,
        alpha: Math.random() * 0.35 + 0.15,
        speedY: Math.random() * 0.35 + 0.22,
        windDrift: Math.random() * 0.35 + 0.1,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: Math.random() * 1.1 + 0.5
      });
    }

    // Ash Embers (8 on desktop, 4 on mobile)
    const NUM_EMBERS = isMobileVfx ? 4 : 8;
    const embers = [];
    for (let i = 0; i < NUM_EMBERS; i++) {
      embers.push({
        x: Math.random() * (cWidth || 1200),
        y: (cHeight || 800) + Math.random() * 120,
        radius: Math.random() * 1.3 + 0.6,
        speedY: -(Math.random() * 0.55 + 0.25),
        speedX: (Math.random() - 0.5) * 0.4,
        alpha: Math.random() * 0.45 + 0.15,
        maxLife: Math.random() * 240 + 120,
        life: Math.random() * 120
      });
    }

    // Mouse Parallax coordinates (smoothed with spring interpolation)
    let currentMx = 0;
    let currentMy = 0;
    let targetMx = 0;
    let targetMy = 0;
    let lastAppliedMx = NaN;
    let lastAppliedMy = NaN;

    window.addEventListener('mousemove', (e) => {
      targetMx = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMy = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });

    // Scroll Velocity Wind Draft & Scroll Jitter Throttling
    let lastScrollY = window.scrollY || window.pageYOffset || 0;
    let scrollVelocity = 0;
    let isUserScrolling = false;
    let userScrollTimer = null;

    window.addEventListener('scroll', () => {
      const currentY = window.scrollY || window.pageYOffset || 0;
      scrollVelocity = currentY - lastScrollY;
      lastScrollY = currentY;
      isUserScrolling = true;
      if (userScrollTimer) clearTimeout(userScrollTimer);
      userScrollTimer = setTimeout(() => {
        isUserScrolling = false;
      }, 100);
    }, { passive: true });

    let vfxStartTime = performance.now();
    let vfxRaf = 0;

    const drawArkhamVFXFrame = (timestamp) => {
      const isMotionActive = motionEnabled && !prefersReducedMotion();

      if (Math.abs(targetMx - currentMx) < 0.002) currentMx = targetMx;
      else currentMx += (targetMx - currentMx) * 0.22;

      if (Math.abs(targetMy - currentMy) < 0.002) currentMy = targetMy;
      else currentMy += (targetMy - currentMy) * 0.22;

      scrollVelocity *= 0.91;
      const scrollDraft = Math.max(-3, Math.min(5, scrollVelocity * 0.08));

      if (isMotionActive && (currentMx !== lastAppliedMx || currentMy !== lastAppliedMy)) {
        lastAppliedMx = currentMx;
        lastAppliedMy = currentMy;
        if (arkhamPerch) {
          arkhamPerch.style.transform = `translate3d(${(currentMx * -10).toFixed(2)}px, ${(currentMy * -6).toFixed(2)}px, 0) rotateY(${(currentMx * 2).toFixed(2)}deg) rotateX(${(currentMy * -1.5).toFixed(2)}deg)`;
        }
        if (arkhamSkyline) {
          arkhamSkyline.style.transform = `translate3d(${(currentMx * 8).toFixed(2)}px, ${(currentMy * 3).toFixed(2)}px, 0)`;
        }
      }

      aCtx.clearRect(0, 0, cWidth, cHeight);

      const elapsed = (timestamp - vfxStartTime) / 1000;
      const activeSnow = getActiveSnowCount();

      // Batch all snowflakes into a single path for 1 draw call
      aCtx.beginPath();
      for (let i = 0; i < activeSnow; i++) {
        const s = snowflakes[i];
        if (isMotionActive) {
          s.y += s.speedY + scrollDraft;
          s.x += Math.sin(elapsed * s.swaySpeed + s.swayPhase) * s.windDrift + (scrollDraft * 0.15);
          if (s.y > cHeight + 10) {
            s.y = -10;
            s.x = Math.random() * cWidth;
          } else if (s.y < -10) {
            s.y = cHeight + 10;
            s.x = Math.random() * cWidth;
          }
          if (s.x > cWidth + 10) s.x = -10;
          else if (s.x < -10) s.x = cWidth + 10;
        }
        aCtx.moveTo(s.x + s.radius, s.y);
        aCtx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      }
      aCtx.fillStyle = 'rgba(230, 237, 241, 0.35)';
      aCtx.fill();

      // Batch all embers into a single path for 1 draw call
      const isBatTheme = root.getAttribute('data-theme') === 'batcomputer';
      const activeEmbers = Math.min(embers.length, isMobileVfx ? 4 : 8);
      aCtx.beginPath();
      for (let i = 0; i < activeEmbers; i++) {
        const em = embers[i];
        if (isMotionActive) {
          em.y += em.speedY - (scrollDraft * 0.25);
          em.x += em.speedX + Math.sin(elapsed * 2 + i) * 0.25;
          em.life++;

          if (em.life > em.maxLife || em.y < 0) {
            em.y = cHeight + Math.random() * 40;
            em.x = Math.random() * cWidth;
            em.life = 0;
            em.maxLife = Math.random() * 240 + 120;
          } else if (em.y > cHeight + 60) {
            em.y = 0;
            em.x = Math.random() * cWidth;
          }
        }
        aCtx.moveTo(em.x + em.radius, em.y);
        aCtx.arc(em.x, em.y, em.radius, 0, Math.PI * 2);
      }
      aCtx.fillStyle = isBatTheme ? 'rgba(255, 42, 42, 0.45)' : 'rgba(0, 113, 227, 0.30)';
      aCtx.fill();
    };

    let lastVfxDrawMs = 0;
    let isHeroVisible = true;

    const renderArkhamVFX = (timestamp) => {
      vfxRaf = 0;
      if (document.hidden || !motionEnabled || prefersReducedMotion() || !isHeroVisible) return;
      if (isUserScrolling) {
        vfxRaf = requestAnimationFrame(renderArkhamVFX);
        return;
      }
      if (cWidth < 768 && timestamp - lastVfxDrawMs < 33) {
        vfxRaf = requestAnimationFrame(renderArkhamVFX);
        return;
      }
      lastVfxDrawMs = timestamp;
      drawArkhamVFXFrame(timestamp);
      vfxRaf = requestAnimationFrame(renderArkhamVFX);
    };

    const syncArkhamVFX = () => {
      if (!document.hidden && motionEnabled && !prefersReducedMotion() && isHeroVisible) {
        if (!vfxRaf) vfxRaf = requestAnimationFrame(renderArkhamVFX);
      } else {
        if (vfxRaf) {
          cancelAnimationFrame(vfxRaf);
          vfxRaf = 0;
        }
        if (!document.hidden && isHeroVisible) drawArkhamVFXFrame(performance.now());
      }
    };

    const heroElForVfx = document.getElementById('hero');
    if (heroElForVfx && 'IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          isHeroVisible = entries.some((entry) => entry.isIntersecting);
          syncArkhamVFX();
        },
        { threshold: 0.01, rootMargin: '100px 0px' }
      ).observe(heroElForVfx);
    }

    document.addEventListener('visibilitychange', syncArkhamVFX);
    window.addEventListener('motionchange', syncArkhamVFX);
    window.addEventListener('realityModeChange', () => {
      if (!vfxRaf && !document.hidden) drawArkhamVFXFrame(performance.now());
    });
    syncArkhamVFX();
  }

  /* ----------------------------------------------------------------------
     Wayne Applied Sciences — Arkham City Menu Controller
     Laser reticle tracking, chromatic glitch, audio chime, and soundtrack sync
  ---------------------------------------------------------------------- */
  const arkhamMenu = document.querySelector('.arkham-menu');
  const arkhamReticle = document.getElementById('arkham-reticle');
  const arkhamMenuItems = document.querySelectorAll('.arkham-menu__item');

  if (arkhamMenu && arkhamReticle && arkhamMenuItems.length > 0) {
    const positionReticle = (item) => {
      if (!item) {
        arkhamReticle.classList.remove('is-visible');
        return;
      }
      const itemTop = item.offsetTop;
      const itemHeight = item.offsetHeight;
      arkhamReticle.style.transform = `translateY(${itemTop}px)`;
      arkhamReticle.style.height = `${itemHeight}px`;
      arkhamReticle.classList.add('is-visible');
    };

    // Position on active item initially
    const activeInitial = arkhamMenu.querySelector('.arkham-menu__item.is-active') || arkhamMenuItems[0];
    if (activeInitial) {
      setTimeout(() => positionReticle(activeInitial), 100);
    }

    arkhamMenuItems.forEach((item) => {
      // Hover interaction
      item.addEventListener('mouseenter', () => {
        positionReticle(item);
        wayneAudio.play('click');
        triggerHaptic(10);
        item.classList.add('is-glitching');
        setTimeout(() => item.classList.remove('is-glitching'), 280);
      });

      // Keyboard focus
      item.addEventListener('focus', () => {
        positionReticle(item);
        wayneAudio.play('click');
        triggerHaptic(10);
        item.classList.add('is-glitching');
        setTimeout(() => item.classList.remove('is-glitching'), 280);
      });

      // Click: trigger tactical chime and haptic
      item.addEventListener('click', () => {
        wayneAudio.play('chirp');
        triggerHaptic(16);

        arkhamMenuItems.forEach((m) => m.classList.remove('is-active'));
        item.classList.add('is-active');
      });
    });

    // When mouse leaves menu container, return reticle to active item
    arkhamMenu.addEventListener('mouseleave', () => {
      const currentActive = arkhamMenu.querySelector('.arkham-menu__item.is-active');
      if (currentActive) positionReticle(currentActive);
    });
  }

  /* ----------------------------------------------------------------------
     Desktop Pointer Microinteractions: Magnetic Triggers & Cursor Reticle
     Strictly enabled on (pointer: fine) & non-reduced-motion
  ---------------------------------------------------------------------- */
  if (window.matchMedia('(pointer: fine)').matches && !prefersReducedMotion()) {
    const magneticSelectors = '.wayne-cli-chip, #reality-mode-toggle, .brand';
    document.querySelectorAll(magneticSelectors).forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        if (!motionEnabled || e.pointerType === 'touch') return;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const relX = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
        const relY = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
        const pullX = Math.max(-6, Math.min(6, relX * 6));
        const pullY = Math.max(-6, Math.min(6, relY * 6));
        el.style.transform = `translate3d(${pullX.toFixed(2)}px, ${pullY.toFixed(2)}px, 0)`;
      });
      el.addEventListener('pointerleave', () => {
        el.style.transform = '';
      });
    });

    const reticleEl = document.createElement('div');
    reticleEl.className = 'cursor-reticle';
    reticleEl.setAttribute('aria-hidden', 'true');
    reticleEl.innerHTML = '<span class="cursor-reticle__dot"></span><span class="cursor-reticle__ring"></span>';
    document.body.appendChild(reticleEl);

    const dotEl = reticleEl.querySelector('.cursor-reticle__dot');
    const ringEl = reticleEl.querySelector('.cursor-reticle__ring');

    let targetX = -100;
    let targetY = -100;
    let ringX = -100;
    let ringY = -100;
    let reticleVisible = false;
    let reticleRaf = 0;

    const renderReticle = () => {
      if (!motionEnabled || !reticleVisible) {
        reticleRaf = 0;
        return;
      }
      const dx = targetX - ringX;
      const dy = targetY - ringY;
      ringX += dx * 0.22;
      ringY += dy * 0.22;
      if (dotEl) dotEl.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;
      if (ringEl) ringEl.style.transform = `translate3d(${ringX.toFixed(1)}px, ${ringY.toFixed(1)}px, 0)`;

      // Idle sleep when ring settles on cursor
      if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) {
        ringX = targetX;
        ringY = targetY;
        reticleRaf = 0;
        return;
      }
      reticleRaf = requestAnimationFrame(renderReticle);
    };

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !motionEnabled) return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!reticleVisible) {
        ringX = targetX;
        ringY = targetY;
        reticleVisible = true;
        reticleEl.classList.add('is-visible');
      }
      const interactiveTarget = e.target && e.target.closest('a, button, input, [role="button"], .chip-col-trigger, .model[data-weight]');
      reticleEl.classList.toggle('is-interactive', Boolean(interactiveTarget));
      if (!reticleRaf) reticleRaf = requestAnimationFrame(renderReticle);
    }, { passive: true });

    document.addEventListener('mouseleave', () => {
      reticleVisible = false;
      reticleEl.classList.remove('is-visible');
    });
  }

  /* ----------------------------------------------------------------------
     Footer year
  ---------------------------------------------------------------------- */
  const yearNode = document.getElementById('year');
  if (yearNode) yearNode.textContent = String(new Date().getFullYear());

  /* ----------------------------------------------------------------------
     Kinetic Cipher Scramble (Igloo.inc / Awwwards Style)
     Playwright & A11y Safe:
     - Targets ONLY decorative display spans, .arkham-sec-tag, .h2 display spans,
       and [data-scramble] labels on reveal/hover.
     - NEVER scrambles .chip-col-trigger, #fit-name, or critical test selectors.
     - Preserves aria-label with the exact canonical text for screen readers.
     - Respects prefers-reduced-motion.
  ---------------------------------------------------------------------- */
  const CIPHER_GLYPHS = '0123456789ABCDEF/\\_<>[]{}*+=~-';

  function scrambleElement(el, durationMs = 360) {
    if (!el || prefersReducedMotion()) return;
    if (el.dataset.isScrambling === 'true') return;

    // Strict safety guard: NEVER scramble forbidden selectors
    if (
      el.closest('.chip-col-trigger') ||
      el.closest('#fit-name') ||
      el.closest('.model__select') ||
      el.closest('#telemetry-workload-name')
    ) {
      return;
    }

    const originalText = el.getAttribute('data-original-text') || el.textContent.trim();
    if (!originalText) return;
    if (!el.hasAttribute('data-original-text')) {
      el.setAttribute('data-original-text', originalText);
    }
    // Maintain accessible name for screen readers
    if (!el.hasAttribute('aria-label')) {
      el.setAttribute('aria-label', originalText);
    }

    el.dataset.isScrambling = 'true';
    const startTime = performance.now();
    const len = originalText.length;

    function frame(now) {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const resolveIdx = Math.floor(progress * len);

      let scrambled = '';
      for (let i = 0; i < len; i++) {
        const origChar = originalText[i];
        if (origChar === ' ' || origChar === '\u00A0' || origChar === '\n' || origChar === '/') {
          scrambled += origChar;
        } else if (i < resolveIdx) {
          scrambled += origChar;
        } else {
          scrambled += CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
        }
      }

      el.textContent = scrambled;

      if (progress < 1) {
        requestAnimationFrame(frame);
      } else {
        el.textContent = originalText;
        el.dataset.isScrambling = 'false';
      }
    }

    requestAnimationFrame(frame);
  }

  function initCipherScramble() {
    const scrambleTargets = document.querySelectorAll(
      '.arkham-sec-tag, [data-scramble], .h2 > em, .label__no'
    );

    scrambleTargets.forEach((target) => {
      if (
        target.closest('.chip-col-trigger') ||
        target.closest('#fit-name') ||
        target.closest('.model__select') ||
        target.closest('#telemetry-workload-name')
      ) {
        return;
      }
      target.setAttribute('data-original-text', target.textContent.trim());

      target.addEventListener('pointerenter', () => {
        scrambleElement(target, 300);
      }, { passive: true });
    });

    if ('IntersectionObserver' in window && !prefersReducedMotion()) {
      const scrambleObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const target = entry.target;
            scrambleElement(target, 380);
            scrambleObserver.unobserve(target);
          });
        },
        { threshold: 0.2 }
      );

      scrambleTargets.forEach((t) => scrambleObserver.observe(t));
    }
  }

  initCipherScramble();

  /* ----------------------------------------------------------------------
     Cryo-Vault Unseal Intro Curtain (0.85s vault reveal)
  ---------------------------------------------------------------------- */
  function initCryoIntro() {
    const introEl = document.getElementById('cryo-intro');
    if (!introEl) return;

    const pctEl = document.getElementById('cryo-intro-pct');
    const fillEl = document.getElementById('cryo-intro-fill');

    if (prefersReducedMotion() || !motionEnabled) {
      introEl.classList.add('is-unsealed', 'is-done');
      return;
    }

    const duration = 820;
    const start = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const pct = Math.round(eased * 100);
      if (pctEl) pctEl.textContent = `${String(pct).padStart(2, '0')}%`;
      if (fillEl) fillEl.style.width = `${pct}%`;

      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        introEl.classList.add('is-unsealed');
        setTimeout(() => {
          introEl.classList.add('is-done');
        }, 560);
      }
    }

    requestAnimationFrame(step);
  }

  initCryoIntro();

  /* ----------------------------------------------------------------------
     Floating Classified Note // Non-Commercial Fair Use Disclaimer
  ---------------------------------------------------------------------- */
  const noteEl = document.getElementById('classified-disclaimer-note');
  const noteHeader = document.getElementById('classified-note-header');
  const noteToggle = document.getElementById('classified-note-toggle');
  const noteBody = document.getElementById('classified-note-body');
  const noteClose = document.getElementById('classified-note-close');
  const headerNoteTrigger = document.getElementById('header-note-trigger');

  if (noteEl && noteHeader) {
    // Note is visible by default so users always find the disclaimer and 30-sec tour
    noteEl.hidden = false;
    noteEl.classList.remove('is-dismissed');

    // Header NOTE button toggles or restores the disclaimer note
    if (headerNoteTrigger) {
      headerNoteTrigger.addEventListener('click', () => {
        document.body.classList.remove('note-dismissed');
        if (noteEl.hidden || noteEl.classList.contains('is-dismissed')) {
          noteEl.hidden = false;
          noteEl.classList.remove('is-dismissed');
          if (noteBody) {
            noteBody.hidden = false;
            noteEl.classList.add('is-expanded');
            if (noteToggle) noteToggle.setAttribute('aria-expanded', 'true');
          }
          headerNoteTrigger.setAttribute('aria-expanded', 'true');
        } else if (noteBody) {
          const isExpanded = !noteBody.hidden;
          noteBody.hidden = isExpanded;
          noteEl.classList.toggle('is-expanded', !isExpanded);
          if (noteToggle) noteToggle.setAttribute('aria-expanded', String(!isExpanded));
          headerNoteTrigger.setAttribute('aria-expanded', String(!isExpanded));
        }
        noteEl.classList.remove('note-highlight-pulse');
        void noteEl.offsetWidth;
        noteEl.classList.add('note-highlight-pulse');
        setTimeout(() => noteEl.classList.remove('note-highlight-pulse'), 1200);
        if (window.wayneAudio) window.wayneAudio.play('click');
      });
    }

    // Expand / Collapse details
    if (noteToggle && noteBody) {
      noteToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isExpanded = !noteBody.hidden;
        noteBody.hidden = isExpanded;
        noteEl.classList.toggle('is-expanded', !isExpanded);
        noteToggle.setAttribute('aria-expanded', String(!isExpanded));
        if (headerNoteTrigger) headerNoteTrigger.setAttribute('aria-expanded', String(!isExpanded));
        if (window.wayneAudio) window.wayneAudio.play('click');
      });
    }

    // Dismiss / Close
    if (noteClose) {
      noteClose.addEventListener('click', (e) => {
        e.stopPropagation();
        noteEl.classList.add('is-dismissed');
        document.body.classList.add('note-dismissed');
        try {
          localStorage.setItem('m4_disclaimer_dismissed', '1');
        } catch (_) {}
        if (headerNoteTrigger) headerNoteTrigger.setAttribute('aria-expanded', 'false');
        if (window.wayneAudio) window.wayneAudio.play('chirp');
        setTimeout(() => {
          noteEl.hidden = true;
        }, 320);
      });
    }

      // Smooth pointer dragging with viewport boundary clamping
      let isDragging = false;
      let startPointerX = 0;
      let startPointerY = 0;
      let initialLeft = 0;
      let initialTop = 0;

      const onPointerMove = (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startPointerX;
        const dy = e.clientY - startPointerY;
        const noteWidth = noteEl.offsetWidth || 320;
        const noteHeight = noteEl.offsetHeight || 50;
        const maxLeft = Math.max(0, window.innerWidth - noteWidth - 8);
        const maxTop = Math.max(0, window.innerHeight - noteHeight - 8);

        const newLeft = Math.min(Math.max(8, initialLeft + dx), maxLeft);
        const newTop = Math.min(Math.max(8, initialTop + dy), maxTop);

        noteEl.style.left = `${Math.round(newLeft)}px`;
        noteEl.style.top = `${Math.round(newTop)}px`;
        noteEl.style.right = 'auto';
        noteEl.style.bottom = 'auto';
      };

      const onPointerUp = (e) => {
        if (!isDragging) return;
        isDragging = false;
        noteEl.classList.remove('is-dragging');
        try {
          noteHeader.releasePointerCapture(e.pointerId);
        } catch (_) {}
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };

      noteHeader.addEventListener('pointerdown', (e) => {
        if (e.target.closest('#classified-note-toggle') || e.target.closest('#classified-note-close') || e.target.closest('#hero-tour-trigger')) return;
        isDragging = true;
        noteEl.classList.add('is-dragging');
        startPointerX = e.clientX;
        startPointerY = e.clientY;
        const rect = noteEl.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;

        try {
          noteHeader.setPointerCapture(e.pointerId);
        } catch (_) {}

        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
      });
    }

  /* ----------------------------------------------------------------------
     Interactive Arrow Guide // 30-Second Scroll-Based Tour Engine
  ---------------------------------------------------------------------- */
  const tourTrigger = document.getElementById('hero-tour-trigger');
  const tourPulse = document.getElementById('hero-tour-pulse');
  const tourContainer = document.getElementById('guided-tour-callout');
  const tourBeacon = document.getElementById('tour-guide-beacon');
  const tourCard = document.getElementById('tour-guide-card');
  const tourArrow = document.getElementById('tour-guide-arrow');
  const tourBadge = document.getElementById('tour-guide-step-badge');
  const tourClose = document.getElementById('tour-guide-close');
  const tourTitle = document.getElementById('tour-guide-title');
  const tourDesc = document.getElementById('tour-guide-desc');
  const tourSeenBtn = document.getElementById('tour-guide-seen');
  const tourSkipBtn = document.getElementById('tour-guide-skip');
  const tourJumpBtn = document.getElementById('tour-guide-jump');
  const tourNextBtn = document.getElementById('tour-guide-next');

  if (tourTrigger && tourContainer && tourCard) {
    let currentStepIndex = 0;
    let tourActive = false;
    let autoTourActive = false;
    let idleTimer = null;

    const tourSteps = [
      {
        id: 'reality',
        badge: 'STEP 1 OF 3',
        title: 'Tactical Reality Switch',
        desc: 'Press <strong>[T]</strong> or tap the header switch to engage Batcomputer mode with custom WebGL die lighting and procedural audio.',
        targetSelector: '#reality-mode-toggle',
        arrowDir: 'top',
        jump: () => {
          const realityBtn = document.getElementById('reality-mode-toggle') || document.getElementById('hero-reality-cta');
          if (realityBtn) realityBtn.click();
        }
      },
      {
        id: 'soundstage',
        badge: 'STEP 2 OF 3',
        title: 'Soundstage Audio Synthesizer',
        desc: 'Slide out the flank soundstage to mix zero-asset Web Audio ambient drones, acoustic turbine filters, and live frequency analysis.',
        targetSelector: '#soundtrack-trigger',
        arrowDir: 'right',
        jump: () => {
          openSoundtrackDrawer();
        }
      },
      {
        id: 'teardown-orbit',
        badge: 'STEP 3 OF 3',
        title: 'Interactive 3D Teardown & 360° Orbit',
        desc: 'Switch ON <strong>360° ORBIT</strong> to unlock free 3D rotation! Drag to rotate, Ctrl/⌘+wheel or spread/pinch to zoom, and click 01–04 to morph shapes. Plain scroll / swipe still moves on to the rest of the page.',
        targetSelector: '#teardown-orbit-toggle',
        arrowDir: 'bottom',
        jump: () => {
          const stage = document.getElementById('teardown-stage');
          if (stage) {
            stage.scrollIntoView({ behavior: 'smooth' });
            setTimeout(() => {
              const orbitBtn = document.getElementById('teardown-orbit-toggle');
              if (orbitBtn && orbitBtn.getAttribute('aria-pressed') !== 'true') {
                orbitBtn.click();
              }
              const scrubExploded = document.querySelector('.teardown-scrubber__btn[data-target-stage="teardown"]');
              if (scrubExploded) scrubExploded.click();
            }, 600);
          }
        }
      }
    ];

    const hasSeenTour = () => {
      try {
        return localStorage.getItem('m4_tour_seen') === '1';
      } catch (_) {
        return false;
      }
    };

    const hasSkippedTour = () => {
      try {
        return sessionStorage.getItem('m4_tour_skipped') === '1';
      } catch (_) {
        return false;
      }
    };

    const markTourSeen = () => {
      try {
        localStorage.setItem('m4_tour_seen', '1');
      } catch (_) {}
    };

    const markTourSkipped = () => {
      try {
        sessionStorage.setItem('m4_tour_skipped', '1');
      } catch (_) {}
    };

    // Idle hint pulse after ~5s
    const resetIdleHint = () => {
      if (idleTimer) clearTimeout(idleTimer);
      if (!hasSeenTour() && !tourActive) {
        idleTimer = setTimeout(() => {
          if (!hasSeenTour() && !tourActive) {
            tourTrigger.classList.add('has-idle-pulse');
          }
        }, 5000);
      }
    };

    ['mousemove', 'keydown', 'touchstart', 'scroll'].forEach((evt) => {
      window.addEventListener(evt, resetIdleHint, { passive: true, once: false });
    });
    resetIdleHint();

    const positionGuide = (step) => {
      let targetEl = document.querySelector(step.targetSelector);
      if (!targetEl) targetEl = tourTrigger;

      const rect = targetEl.getBoundingClientRect();
      const targetCenterX = rect.left + rect.width / 2;
      const targetCenterY = rect.top + rect.height / 2;

      // Position beacon dot
      if (tourBeacon) {
        tourBeacon.style.left = `${Math.round(targetCenterX)}px`;
        tourBeacon.style.top = `${Math.round(targetCenterY)}px`;
      }

      // Position callout card
      const cardWidth = Math.min(360, window.innerWidth - 32);
      const isMobile = window.innerWidth <= 640;

      if (!isMobile) {
        let cardLeft = targetCenterX - cardWidth / 2;
        cardLeft = Math.max(16, Math.min(cardLeft, window.innerWidth - cardWidth - 16));

        let cardTop = targetCenterY + 24;
        let arrowClass = 'tour-guide__arrow--top';

        if (step.arrowDir === 'bottom' || (rect.bottom + 220 > window.innerHeight && rect.top > 240)) {
          cardTop = Math.max(16, targetCenterY - 240);
          arrowClass = 'tour-guide__arrow--bottom';
        } else if (step.arrowDir === 'right' && rect.right > window.innerWidth - 380) {
          cardLeft = Math.max(16, targetCenterX - cardWidth - 36);
          cardTop = Math.max(16, targetCenterY - 60);
          arrowClass = 'tour-guide__arrow--right';
        }

        tourCard.style.left = `${Math.round(cardLeft)}px`;
        tourCard.style.top = `${Math.round(cardTop)}px`;

        if (tourArrow) {
          tourArrow.className = 'tour-guide__arrow ' + arrowClass;
          if (arrowClass === 'tour-guide__arrow--top' || arrowClass === 'tour-guide__arrow--bottom') {
            const arrowX = Math.max(16, Math.min(cardWidth - 24, targetCenterX - cardLeft));
            tourArrow.style.left = `${Math.round(arrowX)}px`;
            tourArrow.style.top = '';
          } else if (arrowClass === 'tour-guide__arrow--right' || arrowClass === 'tour-guide__arrow--left') {
            const arrowY = Math.max(16, Math.min(180, targetCenterY - cardTop));
            tourArrow.style.top = `${Math.round(arrowY)}px`;
            tourArrow.style.left = '';
          }
        }
      }
    };

    const renderStep = (idx) => {
      if (idx < 0 || idx >= tourSteps.length) return;
      currentStepIndex = idx;
      const step = tourSteps[idx];

      if (tourBadge) tourBadge.textContent = step.badge;
      if (tourTitle) tourTitle.textContent = step.title;
      if (tourDesc) tourDesc.innerHTML = step.desc;

      if (tourNextBtn) {
        tourNextBtn.textContent = idx === tourSteps.length - 1 ? 'Finish' : 'Next →';
      }

      positionGuide(step);
    };

    const openTour = (startIdx = 0, auto = false) => {
      tourActive = true;
      autoTourActive = auto;
      tourTrigger.classList.remove('has-idle-pulse');
      tourTrigger.setAttribute('aria-expanded', 'true');
      tourContainer.removeAttribute('hidden');
      renderStep(startIdx);
      if (window.wayneAudio) window.wayneAudio.play('chirp');
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic('medium');

      // Scroll target into view if far offscreen
      const step = tourSteps[startIdx];
      const targetEl = step ? document.querySelector(step.targetSelector) : null;
      if (targetEl && !auto) {
        const rect = targetEl.getBoundingClientRect();
        if (rect.top < 60 || rect.bottom > window.innerHeight - 60) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }

      if (tourCard && !auto) {
        tourCard.setAttribute('tabindex', '-1');
        tourCard.focus({ preventScroll: true });
      }
    };

    const closeTour = (permanent = false) => {
      tourActive = false;
      autoTourActive = false;
      tourContainer.setAttribute('hidden', '');
      tourTrigger.setAttribute('aria-expanded', 'false');
      if (permanent) markTourSeen();
      if (window.wayneAudio) window.wayneAudio.play('click');
      tourTrigger.focus({ preventScroll: true });
    };

    // Trigger button
    tourTrigger.addEventListener('click', () => {
      if (tourActive) closeTour(false);
      else openTour(currentStepIndex, false);
    });

    // Close button
    if (tourClose) {
      tourClose.addEventListener('click', () => closeTour(false));
    }

    // Skip button
    if (tourSkipBtn) {
      tourSkipBtn.addEventListener('click', () => {
        markTourSkipped();
        closeTour(false);
      });
    }

    // Seen it button
    if (tourSeenBtn) {
      tourSeenBtn.addEventListener('click', () => {
        markTourSeen();
        closeTour(true);
      });
    }

    // Jump button
    if (tourJumpBtn) {
      tourJumpBtn.addEventListener('click', () => {
        const step = tourSteps[currentStepIndex];
        if (step && typeof step.jump === 'function') {
          step.jump();
          if (window.wayneAudio) window.wayneAudio.play('lock');
        }
      });
    }

    // Next button
    if (tourNextBtn) {
      tourNextBtn.addEventListener('click', () => {
        if (currentStepIndex < tourSteps.length - 1) {
          renderStep(currentStepIndex + 1);
          const nextStep = tourSteps[currentStepIndex];
          const targetEl = nextStep ? document.querySelector(nextStep.targetSelector) : null;
          if (targetEl) {
            targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        } else {
          markTourSeen();
          closeTour(true);
        }
      });
    }

    // Escape key closes tour
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && tourActive) {
        closeTour(false);
      }
    });

    // Reposition guide on resize / scroll
    window.addEventListener('resize', () => {
      if (tourActive) renderStep(currentStepIndex);
    }, { passive: true });

    let tourScrollTicking = false;
    window.addEventListener('scroll', () => {
      if (tourActive && !tourScrollTicking) {
        tourScrollTicking = true;
        requestAnimationFrame(() => {
          const step = tourSteps[currentStepIndex];
          if (step) positionGuide(step);
          tourScrollTicking = false;
        });
      }
    }, { passive: true });

    // First-time scroll discovery (activates once on initial pass if never seen or skipped)
    if (!hasSeenTour() && !hasSkippedTour() && 'IntersectionObserver' in window) {
      let scrollTourVisited = false;
      const teardownStage = document.getElementById('teardown-stage');

      const discoveryObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !scrollTourVisited && !hasSeenTour() && !hasSkippedTour()) {
            if (entry.target === teardownStage && !tourActive) {
              scrollTourVisited = true;
              openTour(2, true); // Point directly to 360° orbit teardown controls
            }
          }
        });
      }, { threshold: 0.25 });

      window.addEventListener('scroll', () => {
        if (!scrollTourVisited && !hasSeenTour() && !hasSkippedTour() && teardownStage) {
          discoveryObserver.observe(teardownStage);
        }
      }, { once: true, passive: true });
    }
  }

  /* ----------------------------------------------------------------------
     Reduced-motion changes follow the OS when no explicit preference is set
  ---------------------------------------------------------------------- */
  const onReduceChange = (event) => {
    if (event.matches) setMotion(false, { persist: false });
  };

  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onReduceChange);
  else reduceQuery.addListener(onReduceChange);

  /* ----------------------------------------------------------------------
     Back to top — the #top anchor points at the fixed header, so the router
     resolved it to the current position. Scroll the document itself to 0.
  ---------------------------------------------------------------------- */
  /* ----------------------------------------------------------------------
     Drawer shortcut to the soundtrack drawer (phones hide the edge handle)
  ---------------------------------------------------------------------- */
  document.querySelectorAll('[data-open-soundtrack]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      if (root.classList.contains('nav-open') || menuOpen) {
        closeMenu({ restoreFocus: false });
      }
      openSoundtrackDrawer();
    });
  });

  let topScrollRaf = 0;
  const topLinks = document.querySelectorAll('a[href="#top"], [data-scroll-top]');
  topLinks.forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const lenis = window.M4Lenis;
      const startY = window.scrollY || window.pageYOffset || 0;

      const finishRouteReset = () => {
        if (window.ScrollTrigger && typeof window.ScrollTrigger.update === 'function') {
          window.ScrollTrigger.update();
        }
        window.dispatchEvent(new Event('scroll'));
        if (window.M4Router) {
          window.M4Router.navigate({ section: null, scene: null, step: null, component: null }, { replace: true, emitChange: false, source: 'top' });
        } else if (window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      };

      const syncLenisPos = (y) => {
        if (!lenis) return;
        if (typeof lenis.scrollTo === 'function') lenis.scrollTo(y, { immediate: true });
        try {
          if ('targetScroll' in lenis) lenis.targetScroll = y;
        } catch (err) {}
      };

      if (topScrollRaf) {
        cancelAnimationFrame(topScrollRaf);
        topScrollRaf = 0;
      }

      if (startY <= 2 || prefersReducedMotion() || !motionEnabled) {
        window.scrollTo(0, 0);
        syncLenisPos(0);
        finishRouteReset();
        return;
      }

      if (lenis && typeof lenis.stop === 'function') lenis.stop();
      const duration = 720;
      const startTime = performance.now();
      let cancelled = false;

      const cancelOnUserInput = () => {
        cancelled = true;
        if (topScrollRaf) {
          cancelAnimationFrame(topScrollRaf);
          topScrollRaf = 0;
        }
        window.removeEventListener('wheel', cancelOnUserInput);
        window.removeEventListener('touchstart', cancelOnUserInput);
        syncLenisPos(window.scrollY || 0);
        if (lenis && typeof lenis.start === 'function') lenis.start();
      };

      window.addEventListener('wheel', cancelOnUserInput, { passive: true, once: true });
      window.addEventListener('touchstart', cancelOnUserInput, { passive: true, once: true });

      const step = (now) => {
        if (cancelled) return;
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const y = Math.round(startY * (1 - eased));
        window.scrollTo(0, y);
        syncLenisPos(y);
        if (window.ScrollTrigger && typeof window.ScrollTrigger.update === 'function') {
          window.ScrollTrigger.update();
        }

        if (t < 1) {
          topScrollRaf = requestAnimationFrame(step);
        } else {
          topScrollRaf = 0;
          window.removeEventListener('wheel', cancelOnUserInput);
          window.removeEventListener('touchstart', cancelOnUserInput);
          window.scrollTo(0, 0);
          syncLenisPos(0);
          if (lenis && typeof lenis.start === 'function') lenis.start();
          finishRouteReset();
        }
      };

      topScrollRaf = requestAnimationFrame(step);
    });
  });
})();
