/**
 * terminal.js
 * Phase 3 of M4 After Dark:
 * Interactive WayneTech Command-Line Terminal + Real Hardware Telemetry Engine
 * - Detects real GPU, CPU threads, RAM, live Hz, and Battery status
 * - Updates WAYNE APPLIED SCIENCES // HUD-M4 telemetry drawer
 * - Embedded section + Cmd/Ctrl+K floating modal + clickable quick-command chips
 * - Typewriter streaming output + Web Audio keystroke chirps
 */
(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // 1. Real Hardware Detection Engine
  // --------------------------------------------------------------------------
  const dpr = window.devicePixelRatio || 1;
  const hostSpecs = {
    gpu: 'APPLE / WEBGL GPU',
    cores: navigator.hardwareConcurrency || 'ACTIVE',
    memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : 'ENCRYPTED // PRIVACY SHIELD',
    memoryNumeric: navigator.deviceMemory || 8,
    hz: 60,
    resolution: `${Math.round(window.screen.width * dpr)}×${Math.round(window.screen.height * dpr)}`,
    battery: 'AC POWER // PROTECTED'
  };

  function detectGPU() {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) return 'APPLE / WEBGL GPU';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (!dbg) return 'APPLE / WEBGL GPU';
      let raw = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'APPLE / WEBGL GPU';
      // Strip verbose ANGLE (...) wrappers
      const angleMatch = raw.match(/ANGLE\s*\((?:[^,]+,\s*)?([^,)]+)/i);
      if (angleMatch && angleMatch[1]) {
        raw = angleMatch[1].trim();
      }
      raw = raw.replace(/\s*\(0x[0-9a-fA-F]+\)/g, '').trim();
      return raw ? raw.slice(0, 46) : 'APPLE / WEBGL GPU';
    } catch (e) {
      return 'APPLE / WEBGL GPU';
    }
  }

  function measureRefreshRate() {
    return new Promise((resolve) => {
      let frames = 0;
      let start = 0;
      const targetFrames = 30;
      function step(now) {
        if (frames === 0) {
          start = now;
          frames = 1;
          requestAnimationFrame(step);
          return;
        }
        frames++;
        if (frames > targetFrames) {
          const avgMs = (now - start) / targetFrames;
          if (document.hidden || avgMs > 40) {
            resolve(60);
            return;
          }
          const measured = Math.min(120, Math.max(30, Math.round(1000 / Math.max(1, avgMs))));
          resolve(measured);
        } else {
          requestAnimationFrame(step);
        }
      }
      requestAnimationFrame(step);
    });
  }

  async function isBravePrivacyBrowser() {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      try {
        if (await navigator.brave.isBrave()) return true;
      } catch (e) {}
    }
    if (navigator.userAgentData && Array.isArray(navigator.userAgentData.brands)) {
      if (navigator.userAgentData.brands.some((b) => /brave/i.test(b.brand))) return true;
    }
    return false;
  }

  async function detectBattery() {
    if (typeof navigator.getBattery !== 'function') {
      return 'TELEMETRY RESTRICTED';
    }
    try {
      const bat = await navigator.getBattery();
      const braveDetected = await isBravePrivacyBrowser();
      if (braveDetected && bat.level === 1 && bat.charging === true) {
        return 'SHIELDED // PRIVACY SPOOF';
      }
      const pct = Math.round(bat.level * 100);
      const state = bat.charging ? 'CHARGING' : 'DISCHARGING';
      return `${pct}% (${state})`;
    } catch (e) {
      return 'TELEMETRY RESTRICTED';
    }
  }

  function calculateThreatAssessment() {
    const coreRatio = Math.min(1, (Number(hostSpecs.cores) || 4) / 10);
    const memRatio = Math.min(1, (Number(hostSpecs.memoryNumeric) || 8) / 24);
    const score = Math.round((coreRatio * 0.55 + memRatio * 0.45) * 100);
    return Math.max(4, Math.min(120, score));
  }

  function syncTelemetryDrawer() {
    const gpuEl = document.getElementById('hud-host-gpu');
    const cpuEl = document.getElementById('hud-host-cpu');
    const ramEl = document.getElementById('hud-host-ram');
    const hzEl = document.getElementById('hud-host-hz');
    const resEl = document.getElementById('hud-host-res');
    const batEl = document.getElementById('hud-host-bat');

    if (gpuEl) gpuEl.textContent = hostSpecs.gpu || 'APPLE / WEBGL GPU';
    if (cpuEl) cpuEl.textContent = typeof hostSpecs.cores === 'number' ? `${hostSpecs.cores} THREADS` : 'ACTIVE';
    if (ramEl) ramEl.textContent = hostSpecs.memory;
    if (hzEl) hzEl.textContent = `${hostSpecs.hz} HZ`;
    if (resEl) resEl.textContent = hostSpecs.resolution;
    if (batEl) batEl.textContent = hostSpecs.battery;

    const proofSpecEl = document.getElementById('proof-host-spec');
    const proofDeltaEl = document.getElementById('proof-host-delta');
    const proofBarEl = document.getElementById('proof-host-bar');
    if (proofSpecEl) {
      proofSpecEl.textContent = `${hostSpecs.gpu} · ${hostSpecs.cores} Threads · ${hostSpecs.hz} Hz`;
    }
    const threat = calculateThreatAssessment();
    if (proofDeltaEl) {
      proofDeltaEl.textContent = `${threat}% SPEC MATCH`;
    }
    if (proofBarEl) {
      proofBarEl.style.width = `${Math.min(100, threat)}%`;
    }
  }

  // --------------------------------------------------------------------------
  // 2. Zero-Asset Web Audio Keystroke Chirps (Respects Audio: Off/On)
  // --------------------------------------------------------------------------
  let cliAudioCtx = null;

  function isAudioOn() {
    const btn = document.querySelector('#audio-toggle, [data-audio-toggle]');
    if (!btn) return false;
    return btn.getAttribute('aria-pressed') === 'true';
  }

  function playKeystrokeChirp(pitch = 1100) {
    if (!isAudioOn()) return;
    try {
      if (window.__wayneAudioCtx) {
        cliAudioCtx = window.__wayneAudioCtx;
      }
      if (!cliAudioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          cliAudioCtx = new Ctx();
          window.__wayneAudioCtx = cliAudioCtx;
        }
      }
      if (!cliAudioCtx) return;
      if (cliAudioCtx.state === 'suspended') cliAudioCtx.resume().catch(() => {});

      const now = cliAudioCtx.currentTime;
      const osc = cliAudioCtx.createOscillator();
      const gain = cliAudioCtx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(pitch + Math.random() * 140, now);

      gain.gain.setValueAtTime(0.015, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

      osc.connect(gain);
      gain.connect(cliAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    } catch (e) {}
  }

  // --------------------------------------------------------------------------
  // 3. Terminal Output & Typewriter Streaming Engine
  // --------------------------------------------------------------------------
  function getOutputs() {
    return Array.from(document.querySelectorAll('.wayne-cli-output'));
  }

  // Only let Lenis skip page scrolling while the terminal actually has
  // somewhere to scroll. Empty/short output hands the wheel/touch back to the page.
  function syncOutputScrollCapture(el) {
    let lastTouchY = 0;

    const update = (delta) => {
      const scrollable = el.scrollHeight > el.clientHeight + 1;
      if (!scrollable) {
        el.removeAttribute('data-lenis-prevent');
        return;
      }
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      const needsScroll = delta > 0 ? !atBottom : delta < 0 ? !atTop : true;
      if (needsScroll) el.setAttribute('data-lenis-prevent', '');
      else el.removeAttribute('data-lenis-prevent');
    };

    el.addEventListener('wheel', (e) => update(e.deltaY), { capture: true, passive: true });
    el.addEventListener('touchstart', (e) => {
      lastTouchY = e.touches[0]?.clientY || 0;
    }, { capture: true, passive: true });
    el.addEventListener('touchmove', (e) => {
      const y = e.touches[0]?.clientY || lastTouchY;
      update(lastTouchY - y);
      lastTouchY = y;
    }, { capture: true, passive: true });
    el.addEventListener('touchend', () => el.removeAttribute('data-lenis-prevent'), { capture: true, passive: true });
  }

  function initOutputScrollCapture() {
    getOutputs().forEach(syncOutputScrollCapture);
  }

  function scrollOutputsToBottom() {
    getOutputs().forEach((el) => {
      el.scrollTop = el.scrollHeight;
    });
  }

  function appendLine(text, className = 'cli-line') {
    getOutputs().forEach((out) => {
      const div = document.createElement('div');
      div.className = className;
      div.textContent = text;
      out.appendChild(div);
    });
    scrollOutputsToBottom();
  }

  function appendHTML(html, className = 'cli-line') {
    getOutputs().forEach((out) => {
      const div = document.createElement('div');
      div.className = className;
      div.innerHTML = html;
      out.appendChild(div);
    });
    scrollOutputsToBottom();
  }

  function streamLines(lines, intervalMs = 55, onDone) {
    let idx = 0;
    const timer = setInterval(() => {
      if (idx >= lines.length) {
        clearInterval(timer);
        if (onDone) onDone();
        return;
      }
      const item = lines[idx++];
      if (typeof item === 'string') {
        appendLine(item);
      } else if (item && item.html) {
        appendHTML(item.html, item.cls || 'cli-line');
      } else if (item) {
        appendLine(item.text, item.cls || 'cli-line');
      }
      playKeystrokeChirp(950);
    }, intervalMs);
  }

  // --------------------------------------------------------------------------
  // 4. Command Implementations
  // --------------------------------------------------------------------------
  let isBusy = false;

  const COMMANDS = {
    help() {
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('HELP', [
          '[T] REALITY SWITCH // [CMD+K] MODAL',
          'ORACLE | BATCAVE | OVERRIDE | GOTHAM',
          'SPECS  | THERMAL | DEPLOY   | CLEAR',
          'BATMOBILE <-> APPLE MODE TOGGLE'
        ]);
      }
      streamLines([
        { text: 'WAYNE APPLIED SCIENCES OS v4.16 // PROTOCOLS:', cls: 'cli-line cli-line--accent' },
        '  oracle     — Clocktower uplink: 3x 6K feeds, Neural Engine & signal ops',
        '  batcave    — Sub-Level 04 schematic: M4 Air 3nm die & virtual CAD RPM',
        '  override   — Lucius Fox tactical thermal override (5,400 RPM + CAD)',
        '  gotham     — Live Gotham City grid, Wonder Tower & ACE Chem telemetry',
        '  specs      — Compare The Scout, Operative & Batcomputer M4 Air profiles',
        '  thermal    — 2.0s live host hardware & thermal capacity diagnostic',
        '  batmobile  — Engage Batcomputer Mode (5,400 RPM, Signal Red #FF2A2A)',
        '  apple      — Restore Apple Mode (0 dB, Apple Blue #0071E3)',
        '  solid      — Switch 3D view to solid shell',
        '  xray       — Switch 3D view to skeleton / x-ray',
        '  deploy     — Inspect Draco GLB + GSAP + Surge Edge architecture',
        '  scene <s>  — rest | xdr | teardown | edge',
        '  inspect id — m4-die | cad-array | retina-panel | chassis',
        '  profile p  — everyday | professional | extreme',
        '  mode m     — apple | batcomputer',
        '  share      — copy the current deep link',
        '  clear      — Purge terminal buffer',
        { text: 'SHORTCUTS: [T] Reality Switch  |  [Cmd/Ctrl + K] Floating CLI Modal', cls: 'cli-line cli-line--muted' }
      ], 40);
    },

    oracle() {
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('ORACLE // UPLINK', [
          'CLOCKTOWER NODE: BARBARA GORDON',
          'DISPLAY BUS: 2x 6K RETINA @ 120 GB/S',
          '16-CORE NEURAL ENGINE // DECRYPTING',
          'ZERO DROPPED FRAMES // SIGNAL LOCK'
        ], '#0071E3');
      }
      streamLines([
        { text: '>>> CLOCKTOWER UPLINK ESTABLISHED // OPERATOR: ORACLE', cls: 'cli-line cli-line--accent' },
        '  PIPELINE   : Two Thunderbolt 4 channels @ 40 Gb/s sustained',
        '  OPTIC ARRAY: Driving 2x 6K external surveillance feeds + 13.6" Retina',
        '  INFERENCE  : 16-core Neural Engine decrypting GCPD & Arkham bands (3x+)',
        { text: '  STATUS     : M4 Air (The Operative) // 120 GB/s bus nominal', cls: 'cli-line cli-line--accent' }
      ], 45);
    },

    batcave() {
      const isBat = document.documentElement.getAttribute('data-theme') === 'batcomputer';
      const rpm = isBat ? '5,400 RPM (VIRTUAL CAD)' : '0 dB (FANLESS STEALTH)';
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('BATCAVE // SUB-04', [
          'APPLE M4 3NM DIE // 10C CPU / 10C GPU',
          `ACOUSTIC STATE: ${rpm}`,
          'UNIFIED BUS: 120 GB/S // 32 GB MAX',
          'REQUISITION: LUCIUS FOX // R&D'
        ], isBat ? '#FF2A2A' : '#0071E3');
      }
      streamLines([
        { text: 'WAYNE APPLIED SCIENCES // SUB-LEVEL 04 SCHEMATIC:', cls: 'cli-line cli-line--accent' },
        '  CORE DIE   : Apple M4 (3nm) — 4P+6E CPU / 10-Core Ray-Trace GPU',
        '  THERMAL    : Fanless solid-state aluminum chassis (0 dB physical)',
        `  ACOUSTICS  : ${rpm}`,
        '  CHASSIS    : 30.41 x 21.5 x 1.13 cm anodized aluminum (1.24 kg)',
        { text: '  APPROVAL   : Lucius Fox — "Built for zero decibels."', cls: 'cli-line cli-line--muted' }
      ], 45);
    },

    override() {
      appendLine('>>> LUCIUS FOX PROTOCOL: AUTHORIZING TACTICAL THERMAL OVERRIDE...', 'cli-line cli-line--warn');
      if (typeof window.triggerHaptic === 'function') {
        window.triggerHaptic('heavy');
      }
      if (window.RealitySwitch && document.documentElement.getAttribute('data-theme') !== 'batcomputer') {
        window.RealitySwitch.toggle();
      } else if (window.RealitySwitch) {
        window.RealitySwitch.setMode('batcomputer');
      }
      if (window.macbook3D && typeof window.macbook3D.setTurbineBoost === 'function') {
        window.macbook3D.setTurbineBoost(true);
      }
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('OVERRIDE // 5400 RPM', [
          'LUCIUS FOX VIRTUAL OVERRIDE',
          'CAD TURBINES: 5,400 RPM',
          'WIREFRAME + RED UNDERGLOW ON',
          'M4 120 GB/S CORE UNTHROTTLED'
        ], '#FF2A2A');
      }
      document.querySelectorAll('.wayne-cli-card').forEach((card) => {
        card.classList.add('is-overdrive');
        setTimeout(() => card.classList.remove('is-overdrive'), 3000);
      });
      streamLines([
        { text: '  [OVERRIDE] NIGHT PROTOCOL ENGAGED — SIGNAL RED #FF2A2A', cls: 'cli-line cli-line--warn' },
        { text: '  [OVERRIDE] VIRTUAL CAD TURBINES LOCKED AT 5,400 RPM', cls: 'cli-line cli-line--warn' },
        '  [OK] CAD WIREFRAME + CHASSIS UNDERGLOW ACTIVE',
        '  [OK] 120 GB/S UNIFIED MEMORY FABRIC UNTHROTTLED'
      ], 50);
    },

    gotham() {
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('GOTHAM // GRID', [
          'WONDER TOWER BEACON: PULSING',
          'ACE CHEM AMBIENT: -4C // SNOW',
          'GCPD SCANNER: 12MS LATENCY',
          'WAYNE GRID: 18 HR RESERVE'
        ]);
      }
      streamLines([
        { text: 'GOTHAM CITY METROPOLITAN TELEMETRY:', cls: 'cli-line cli-line--accent' },
        '  WONDER TOWER : Beacon nominal // 1005m spire relay online',
        '  ACE CHEMICAL : -4°C light snowfall // thermal plume stable',
        '  GCPD DISPATCH: Encrypted VHF bridge // 12ms packet latency',
        '  POWER RESERVE: 53.8 Wh Li-Po // up to 18 hr field autonomy'
      ], 45);
    },

    apple() {
      appendLine('>>> RESTORING DAY / APPLE MODE (0 dB FANLESS PROFILE)...', 'cli-line cli-line--accent');
      if (window.RealitySwitch && document.documentElement.getAttribute('data-theme') === 'batcomputer') {
        window.RealitySwitch.toggle();
      } else if (window.RealitySwitch) {
        window.RealitySwitch.setMode('apple');
      }

      if (window.macbook3D && typeof window.macbook3D.setTurbineBoost === 'function') {
        window.macbook3D.setTurbineBoost(false);
      }

      if (window.macbookBridge) {
        const viewLine = document.documentElement.getAttribute('data-view') === 'solid'
          ? '3D VIEW: SOLID SHELL'
          : '3D VIEW: X-RAY SKELETON';
        window.macbookBridge.pushScreenEvent('APPLE // 0 DB', [
          'APPLE MODE // APPLE BLUE #0071E3',
          viewLine,
          'ACOUSTICS: 0 DB FANLESS STEALTH',
          'EXECUTIVE COVER NOMINAL'
        ], '#0071E3');
      }

      streamLines([
        { text: '  [OK] APPLE MODE RESTORED (#0071E3 APPLE BLUE)', cls: 'cli-line cli-line--accent' },
        '  [OK] FANLESS STEALTH COVER RESTORED (0 dB)'
      ], 50);
    },

    thermal() {
      if (isBusy) return;
      isBusy = true;
      appendLine('INITIATING 2.0s HOST HARDWARE & THERMAL DIAGNOSTIC...', 'cli-line cli-line--accent');
      playKeystrokeChirp(1350);

      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('THERMAL // SCANNING', [
          `GPU: ${hostSpecs.gpu}`,
          `CPU: ${hostSpecs.cores} THREADS // ${hostSpecs.hz} HZ`,
          'PROBING M4 AIR THERMAL MATRIX...',
          'STAND BY...'
        ]);
      }

      setTimeout(() => {
        appendLine('[ OK ] PROBING WEBGL RENDERER & CONCURRENCY THREADS...', 'cli-line cli-line--muted');
        playKeystrokeChirp(1180);
      }, 650);

      setTimeout(() => {
        appendLine('[ OK ] SAMPLING DISPLAY REFRESH & POWER SUBSYSTEM...', 'cli-line cli-line--muted');
        playKeystrokeChirp(1260);
      }, 1300);

      setTimeout(() => {
        const threat = calculateThreatAssessment();
        if (window.macbookBridge) {
          window.macbookBridge.pushScreenEvent('THERMAL', [
            `HOST GPU: ${hostSpecs.gpu}`,
            `HOST: ${hostSpecs.cores}C | ${hostSpecs.memory} | ${hostSpecs.hz}HZ`,
            'M4 AIR: 0 dB FANLESS // 18 HR',
            `SPEC MATCH: ${threat}% OF M4 AIR`
          ]);
        }
        streamLines([
          { text: '--- HOST TELEMETRY DETECTED ---', cls: 'cli-line cli-line--accent' },
          `  GPU RENDERER : ${hostSpecs.gpu}`,
          `  CPU THREADS  : ${hostSpecs.cores}`,
          `  SYSTEM RAM   : ${hostSpecs.memory}`,
          `  DISPLAY RATE : ${hostSpecs.hz} Hz (${hostSpecs.resolution})`,
          `  BATTERY      : ${hostSpecs.battery}`,
          { text: '--- M4 AIR TARGET BENCHMARK ---', cls: 'cli-line cli-line--accent' },
          '  ACOUSTICS    : 0 dB FANLESS (DAY) / VIRTUAL 5,400 RPM CAD (NIGHT)',
          '  TARGET SPEC  : 10-CORE CPU / 10-CORE GPU / 24 GB / 120 GB/s',
          { text: `  HOST SPEC MATCH: ${threat}% OF M4 AIR SPEC`, cls: 'cli-line cli-line--warn' }
        ], 45, () => {
          isBusy = false;
        });
      }, 2000);
    },

    specs() {
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('SPECS', [
          'SCOUT       : M4 AIR 0 dB / 18 HR',
          'OPERATIVE   : M4 AIR DUAL 6K / 4K',
          'BATCOMPUTER : M4 AIR 10C/10C OVERDRIVE',
          'DISPLAY     : 13.6" LIQUID RETINA'
        ]);
      }
      streamLines([
        { text: 'WAYNE APPLIED SCIENCES // M4 AIR PROFILES:', cls: 'cli-line cli-line--accent' },
        '+-------------+------------+------------+--------------------------+',
        '| PROFILE     | CPU / GPU  | BUS        | DESIGNATION              |',
        '+-------------+------------+------------+--------------------------+',
        '| 01 Recon    | 6E + 4P    | 120 GB/s   | The Scout (0 dB)         |',
        '| 02 Creative | 10C / 10C  | 120 GB/s   | The Operative (Oracle)   |',
        '| 03 Overdrive| 10C / 10C  | 120 GB/s   | The Batcomputer (Fox)    |',
        '+-------------+------------+------------+--------------------------+'
      ], 45);
    },

    batmobile() {
      appendLine('>>> OVERRIDE AUTHORIZED: ENGAGING BATCOMPUTER PROTOCOL (5,400 RPM)...', 'cli-line cli-line--warn');

      // Switch into Batcomputer Mode if not already active
      if (window.RealitySwitch && document.documentElement.getAttribute('data-theme') !== 'batcomputer') {
        window.RealitySwitch.toggle();
      } else if (window.RealitySwitch) {
        window.RealitySwitch.setMode('batcomputer');
      }

      // Spin up 3D cooling fans to max RPM
      if (window.macbook3D && typeof window.macbook3D.setTurbineBoost === 'function') {
        window.macbook3D.setTurbineBoost(true);
      }

      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('BATMOBILE', [
          'NIGHT MODE // SIGNAL RED #FF2A2A',
          '3D RADIAL TURBINES: 5,400 RPM',
          'COORDS: 40.7128 N, 74.0060 W',
          'SUB-LEVEL 04 // TUMBLER-01 STANDBY'
        ], '#FF2A2A');
      }

      // Pulse Signal Red border on terminal
      document.querySelectorAll('.wayne-cli-card').forEach((card) => {
        card.classList.add('is-overdrive');
        setTimeout(() => card.classList.remove('is-overdrive'), 3000);
      });

      streamLines([
        { text: '  [ACTIVE] SIGNAL RED WIREFRAME CAD ENGAGED', cls: 'cli-line cli-line--warn' },
        { text: '  [ACTIVE] 3D RADIAL TURBINES LOCKED AT 5,400 RPM', cls: 'cli-line cli-line--warn' },
        '  ENCRYPTED COORDS: 40.7128° N, 74.0060° W // SUB-LEVEL 04',
        '  VEHICLE LINK: TUMBLER-01 STANDBY'
      ], 55);
    },

    deploy() {
      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent('DEPLOY', [
          'STACK: HTML5 + THREE.JS + GSAP + LENIS',
          'ASSET: DRACO GLB + PROCEDURAL CORE',
          'HOST : MAC4.EMBARKO.APP',
          'URL  : EMBARKO.AI/CHALLENGE'
        ]);
      }
      streamLines([
        { text: 'DEPLOYMENT ARCHITECTURE // M4 AFTER DARK:', cls: 'cli-line cli-line--accent' },
        '  STACK   : Static HTML5 + Three.js r128 WebGL + GSAP ScrollTrigger + Lenis',
        '  ASSET   : Draco-compressed GLB (macbook_air_m4.glb) + procedural M4 core',
        '  TARGET  : https://mac4.embarko.app (Embarko Edge)',
        {
          html: '  CHALLENGE: <a href="https://embarko.ai/challenge" target="_blank" rel="noopener noreferrer" class="cli-link">https://embarko.ai/challenge ↗</a>',
          cls: 'cli-line'
        }
      ], 50);
    },

    scene(name) {
      const step = String(name || '').toLowerCase();
      if (!['rest', 'xdr', 'teardown', 'edge'].includes(step)) {
        appendLine('ERR: STAGE MUST BE rest | xdr | teardown | edge', 'cli-line cli-line--warn');
        return;
      }
      if (window.macbook3D && typeof window.macbook3D.setStage === 'function') {
        window.macbook3D.setStage(step);
      }
      if (window.M4Router) {
        window.M4Router.navigate(
          { scene: 'teardown-stage', step, component: null },
          { push: true, source: 'cli' }
        );
      }
      if (window.wayneAudio) window.wayneAudio.play('scene-enter');
      streamLines([
        { text: `>>> 3D STAGE LOCKED: ${step.toUpperCase()}`, cls: 'cli-line cli-line--accent' },
        '  URL STATE SYNCHRONIZED // BACK BUTTON ARMED'
      ], 40);
    },

    inspect(id) {
      const component = String(id || '').toLowerCase();
      if (!window.macbook3D || typeof window.macbook3D.selectComponent !== 'function') {
        appendLine('ERR: 3D INSPECTOR NOT READY', 'cli-line cli-line--warn');
        return;
      }
      if (!window.macbook3D.selectComponent(component)) {
        appendLine(`ERR: UNKNOWN COMPONENT "${component}"`, 'cli-line cli-line--warn');
        return;
      }
      if (window.M4Router) {
        window.M4Router.navigate(
          { scene: 'teardown-stage', step: 'teardown', component },
          { push: true, source: 'cli' }
        );
      }
      if (window.wayneAudio) window.wayneAudio.play('component-lock');
      streamLines([
        { text: `>>> COMPONENT LINK: ${component.toUpperCase()}`, cls: 'cli-line cli-line--accent' },
        '  SHAREABLE DEEP LINK WRITTEN TO URL'
      ], 40);
    },

    profile(name) {
      const key = String(name || '').toLowerCase();
      const profiles = (window.M4_CONFIG && window.M4_CONFIG.profiles) || {};
      if (!Object.prototype.hasOwnProperty.call(profiles, key)) {
        appendLine('ERR: PROFILE MUST BE everyday | professional | extreme', 'cli-line cli-line--warn');
        return;
      }
      if (typeof window.selectHardwareProfile === 'function') {
        window.selectHardwareProfile(key, { userInitiated: true, syncUrl: true });
      }
      streamLines([
        { text: `>>> PROFILE SYNCED: ${profiles[key].name.toUpperCase()}`, cls: 'cli-line cli-line--accent' }
      ], 40);
    },

    mode(name) {
      const next = String(name || '').toLowerCase();
      if (!['apple', 'batcomputer'].includes(next)) {
        appendLine('ERR: MODE MUST BE apple | batcomputer', 'cli-line cli-line--warn');
        return;
      }
      const current = document.documentElement.getAttribute('data-theme') === 'batcomputer' ? 'batcomputer' : 'apple';
      if (window.RealitySwitch) {
        if (current !== next) window.RealitySwitch.toggle();
        else window.RealitySwitch.setMode(next);
      }
      streamLines([
        { text: `>>> REALITY MODE: ${next.toUpperCase()}`, cls: 'cli-line cli-line--accent' }
      ], 40);
    },

    solid() {
      COMMANDS.view('solid');
    },

    xray() {
      COMMANDS.view('skeleton');
    },

    view(name) {
      const next = String(name || '').toLowerCase();
      if (next !== 'solid' && next !== 'xray' && next !== 'skeleton') {
        appendLine('ERR: VIEW MUST BE solid | xray', 'cli-line cli-line--warn');
        return;
      }
      const normalized = next === 'solid' ? 'solid' : 'skeleton';
      if (window.RealitySwitch) {
        window.RealitySwitch.setView(normalized);
      }
      streamLines([
        { text: `>>> 3D VIEW: ${normalized === 'solid' ? 'SOLID SHELL' : 'X-RAY SKELETON'}`, cls: 'cli-line cli-line--accent' }
      ], 40);
    },

    share() {
      const url = window.location.href;
      const done = () => streamLines([
        { text: '>>> SHAREABLE STATE URL COPIED', cls: 'cli-line cli-line--accent' },
        `  ${url}`
      ], 25);

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(() => {
          appendLine(`COPY FAILED — SELECT MANUALLY: ${url}`, 'cli-line cli-line--warn');
        });
      } else {
        appendLine(`COPY UNAVAILABLE — SELECT MANUALLY: ${url}`, 'cli-line cli-line--warn');
      }
    },

    clear() {
      getOutputs().forEach((out) => {
        out.innerHTML = '';
      });
      appendLine('BUFFER PURGED. TYPE "help" FOR PROTOCOLS.', 'cli-line cli-line--muted');
    }
  };

  function runCommand(rawCmd) {
    const clean = (rawCmd || '').trim();
    if (!clean) return;
    const parts = clean.toLowerCase().split(/\s+/);
    const cmd = parts[0];
    const arg = parts.slice(1).join(' ');

    appendLine(`wayne@batcomputer:~$ ${clean.toLowerCase()}`, 'cli-line cli-line--prompt');
    playKeystrokeChirp(1250);
    if (typeof window.triggerHaptic === 'function') {
      window.triggerHaptic('heavy');
    }
    if (window.macbookBridge) {
      window.macbookBridge.pulseKeys(8);
    }

    if (Object.prototype.hasOwnProperty.call(COMMANDS, cmd)) {
      COMMANDS[cmd](arg, parts.slice(1));
    } else {
      appendLine(`ERR: UNKNOWN PROTOCOL "${cmd}". TYPE "help" FOR COMMANDS.`, 'cli-line cli-line--warn');
    }
  }

  // --------------------------------------------------------------------------
  // 5. Floating Modal Control (Cmd/Ctrl+K & Header Button)
  // --------------------------------------------------------------------------
  function toggleModal(forceState) {
    const modal = document.getElementById('wayne-cli-modal');
    if (!modal) return;
    const isHidden = modal.hasAttribute('hidden');
    const shouldOpen = typeof forceState === 'boolean' ? forceState : isHidden;

    if (shouldOpen) {
      modal.removeAttribute('hidden');
      if (typeof window.triggerHaptic === 'function') {
        window.triggerHaptic('medium');
      }
      const input = modal.querySelector('.wayne-cli-input');
      if (input) setTimeout(() => input.focus(), 40);
    } else {
      modal.setAttribute('hidden', '');
    }
  }

  // --------------------------------------------------------------------------
  // 6. Boot & Event Wiring
  // --------------------------------------------------------------------------
  function init() {
    hostSpecs.gpu = detectGPU();
    syncTelemetryDrawer();
    initOutputScrollCapture();

    measureRefreshRate().then((hz) => {
      hostSpecs.hz = hz;
      syncTelemetryDrawer();
    });

    detectBattery().then((bat) => {
      hostSpecs.battery = bat;
      syncTelemetryDrawer();
    });

    // Wire inputs & keycap reaction
    document.querySelectorAll('.wayne-cli-input').forEach((input) => {
      input.addEventListener('input', () => {
        if (window.macbookBridge) {
          window.macbookBridge.pulseKeys(2);
        }
      });
    });

    document.querySelectorAll('.wayne-cli-form').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = form.querySelector('.wayne-cli-input');
        if (!input) return;
        const val = input.value;
        input.value = '';
        runCommand(val);
      });
    });

    // Wire quick-command chips
    document.querySelectorAll('[data-cli-cmd]').forEach((chip) => {
      chip.addEventListener('click', () => {
        runCommand(chip.getAttribute('data-cli-cmd'));
      });
    });

    // Wire HUD CLI trigger & Modal close
    const hudBtn = document.getElementById('hud-cli-trigger');
    const modalClose = document.getElementById('wayne-cli-modal-close');
    const modalBackdrop = document.getElementById('wayne-cli-modal');
    const copyScoreBtn = document.getElementById('copy-host-score');

    if (copyScoreBtn) {
      copyScoreBtn.addEventListener('click', () => {
        const threat = calculateThreatAssessment();
        const summary = `M4 After Dark — My Device: ${hostSpecs.gpu} (${hostSpecs.cores} threads, ${hostSpecs.hz} Hz) = ${threat}% of MacBook Air M4 (10C/10C/24GB).`;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(summary).catch(() => {});
        }
        copyScoreBtn.textContent = 'COPIED ✓';
        if (window.wayneAudio) window.wayneAudio.play('click');
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic('micro');
        setTimeout(() => {
          copyScoreBtn.textContent = 'COMPUTE INDEX';
        }, 1800);
      });
    }

    if (hudBtn) hudBtn.addEventListener('click', () => toggleModal(true));
    if (modalClose) modalClose.addEventListener('click', () => toggleModal(false));
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', (e) => {
        if (e.target === modalBackdrop) toggleModal(false);
      });
    }

    // Cmd+K / Ctrl+K shortcut + Escape to close modal
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        toggleModal();
      } else if (e.key === 'Escape') {
        toggleModal(false);
      }
    });

    // Sync dynamic batmobile <-> apple quick-command chip state
    function syncModeChip(mode) {
      const isBat = mode === 'batcomputer';
      document.querySelectorAll('.wayne-cli-chip--mode').forEach((chip) => {
        if (isBat) {
          chip.setAttribute('data-cli-cmd', 'apple');
          chip.textContent = 'apple';
          chip.classList.add('is-apple-chip');
        } else {
          chip.setAttribute('data-cli-cmd', 'batmobile');
          chip.textContent = 'batmobile';
          chip.classList.remove('is-apple-chip');
        }
      });
    }

    syncModeChip(document.documentElement.getAttribute('data-theme') === 'batcomputer' ? 'batcomputer' : 'apple');
    window.addEventListener('realityModeChange', (e) => {
      syncModeChip(e.detail && e.detail.mode);
    });

    // Wire 07 Pick Your Weight Class interactive selector cards (delegates to unified main.js dispatcher)
    const modelCards = Array.from(document.querySelectorAll('.model[data-weight]'));
    function selectWeightClass(weightKey) {
      if (typeof window.selectHardwareProfile === 'function') {
        window.selectHardwareProfile(weightKey, { userInitiated: true, syncUrl: true });
        return;
      }
      const radio = document.querySelector(`input[name="workload"][value="${weightKey}"]`);
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    modelCards.forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('a.model__link')) return;
        selectWeightClass(card.getAttribute('data-weight'));
      });
      card.addEventListener('keydown', (e) => {
        if (e.target.closest('a.model__link') || e.target.closest('button.model__select')) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectWeightClass(card.getAttribute('data-weight'));
        }
      });
    });

    // Initial boot banner
    appendLine('WAYNE OS // CLI INITIALIZED. TYPE OR TAP A COMMAND BELOW.', 'cli-line cli-line--muted');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
