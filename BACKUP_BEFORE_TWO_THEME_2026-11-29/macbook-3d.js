/**
 * macbook-3d.js
 * Hardware-Accurate 13.6" MacBook Air M4 Upgrade of M4 After Dark:
 * - True 13.6" Air Proportions: 3.041w × 2.150d × 0.113h (1.13 cm thickness)
 * - MagSafe 3 + 2x Thunderbolt 4 ports, 3.5 mm audio jack, fanless unibody
 * - Wayne Applied Sciences Core: The Scout (M4 Air 10C/10C silicon die)
 * - Crystalline EdgesGeometry shards + iridescent Fresnel glass around silicon core (locked 60 FPS mobile)
 * - Cursor-reactive particle field with velocity vector inertia and atmospheric drift
 * - 60+ FPS locked: DPR <= 1.5, shadowMap disabled, IntersectionObserver pause
 * - Mobile <768px responsive camera distance (1.55x) & touch-action: pan-y
 */
(function () {
  'use strict';

  // Safe Bridge Queueing before Three.js scene finishes initializing
  const queuedScreenEvents = [];
  let bridgeImpl = null;

  window.macbookBridge = {
    pushScreenEvent: function (command, lines, alertColor) {
      if (bridgeImpl) {
        bridgeImpl.pushScreenEvent(command, lines, alertColor);
      } else {
        queuedScreenEvents.push({ command, lines, alertColor });
      }
      console.log('[BRIDGE] 3D XDR Screen Linked');
    },
    pulseKeys: function (count) {
      if (bridgeImpl) {
        bridgeImpl.pulseKeys(count);
      }
    },
    getState: function () {
      if (bridgeImpl && typeof bridgeImpl.getState === 'function') {
        return bridgeImpl.getState();
      }
      return { glbLoaded: false, fallbackActive: true, hingeDeg: 0, explodeFactor: 0, wireframe: false, turbineRpm: 1850, mode: 'apple' };
    }
  };

  function createRoundedRectShape(w, d, r) {
    const shape = new THREE.Shape();
    const hw = w / 2;
    const hd = d / 2;
    shape.moveTo(-hw + r, -hd);
    shape.lineTo(hw - r, -hd);
    shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
    shape.lineTo(hw, hd - r);
    shape.quadraticCurveTo(hw, hd, hw - r, hd);
    shape.lineTo(-hw + r, hd);
    shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
    shape.lineTo(-hw, -hd + r);
    shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
    return shape;
  }

  function createRoundedBoxGeometry(w, h, d, r) {
    const shape = createRoundedRectShape(w, d, r);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
      curveSegments: 10
    });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, h / 2, 0);
    return geo;
  }

  function createSpeakerTexture() {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#111317';
    ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = '#030405';
    for (let y = 6; y < 250; y += 6) {
      for (let x = 6; x < 58; x += 6) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  function boot() {
    const stageEl = document.getElementById('teardown-stage');
    const canvasEl = document.getElementById('macbook-canvas');
    if (!stageEl || !canvasEl) return;

    if (typeof THREE === 'undefined' || typeof gsap === 'undefined' || typeof ScrollTrigger === 'undefined') {
      console.warn('macbook-3d: Three.js, GSAP, or ScrollTrigger not available.');
      return;
    }

    gsap.registerPlugin(ScrollTrigger);
    if (typeof ScrollTrigger.clearScrollMemory === 'function') {
      ScrollTrigger.clearScrollMemory('manual');
    }

    // ------------------------------------------------------------------------
    // 1. Lenis Smooth Scroll Synchronization (Desktop Only, Native on Touch)
    // ------------------------------------------------------------------------
    let lenis = null;
    const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) || window.innerWidth < 1024;
    if (typeof Lenis !== 'undefined' && !isTouch) {
      lenis = new Lenis({
        lerp: 0.10,
        smoothWheel: true,
        wheelMultiplier: 1.15,
        touchMultiplier: 0,
        syncTouch: false
      });
      if (window.location.hash === '#wayne-terminal-section') {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch (e) {}
      }
      if (!window.location.hash) {
        lenis.scrollTo(0, { immediate: true });
      }
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((time) => lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(500, 33);
      window.M4Lenis = lenis;
    }

    let isUserScrolling = false;
    let userScrollTimer = null;
    window.addEventListener('scroll', () => {
      isUserScrolling = true;
      if (userScrollTimer) clearTimeout(userScrollTimer);
      userScrollTimer = setTimeout(() => {
        isUserScrolling = false;
      }, 120);
    }, { passive: true });

    // WebGL Capability Gate
    function webglAvailable() {
      try {
        const c = document.createElement('canvas');
        return Boolean(
          window.WebGLRenderingContext &&
            (c.getContext('webgl') || c.getContext('experimental-webgl'))
        );
      } catch (e) {
        return false;
      }
    }

    if (!webglAvailable()) {
      const loaderText = document.getElementById('teardown-loader-text');
      if (loaderText) {
        loaderText.textContent = '3D TEARDOWN UNAVAILABLE — ENABLE WEBGL TO INSPECT THE CHASSIS';
      }
      const loaderWrap = document.getElementById('teardown-loader');
      if (loaderWrap) loaderWrap.classList.add('is-done');
      return;
    }

    // ------------------------------------------------------------------------
    // 2. Three.js Scene, Camera & Renderer Setup (Quality Tier + DPR <= 1.5)
    // ------------------------------------------------------------------------
    const scene = new THREE.Scene();
    const isNarrow = () => window.innerWidth < 768;

    function detectQualityTier() {
      if (isNarrow()) return 'low';
      if (typeof navigator !== 'undefined') {
        if (typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4) return 'low';
        if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4) return 'low';
      }
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
        if (gl) {
          const dbg = gl.getExtension('WEBGL_debug_renderer_info');
          const rendererStr = dbg
            ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
            : String(gl.getParameter(gl.RENDERER) || '');
          if (/Mali|Adreno|PowerVR|Apple A/i.test(rendererStr)) {
            return 'low';
          }
        }
      } catch (e) {}
      return 'high';
    }

    const qualityTier = detectQualityTier();
    const isLowTier = qualityTier === 'low' || isNarrow();
    let effectsReduced = isLowTier;

    const camera = new THREE.PerspectiveCamera(
      isNarrow() ? 50 : 36,
      window.innerWidth / window.innerHeight,
      0.1,
      100
    );

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: !isLowTier,
      alpha: true,
      powerPreference: isLowTier ? 'default' : 'high-performance'
    });
    const maxDpr = isLowTier ? 1.0 : (window.innerWidth < 1024 ? 1.15 : 1.35);
    let adaptiveDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    let slowFrames = 0;

    function applyQualityEffects() {
      if (typeof ashParticles !== 'undefined' && ashParticles) {
        ashParticles.visible = !effectsReduced;
      }
      if (typeof shardGroup !== 'undefined' && shardGroup) {
        shardGroup.visible = !effectsReduced;
      }
    }

    function governDpr(dt) {
      if (dt > 0.024) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);

      if (slowFrames > 20) {
        if (adaptiveDpr > 1) {
          adaptiveDpr = Math.max(1, adaptiveDpr - 0.25);
          renderer.setPixelRatio(adaptiveDpr);
          slowFrames = 0;
        } else if (!effectsReduced) {
          effectsReduced = true;
          applyQualityEffects();
          slowFrames = 0;
        }
      }
    }

    renderer.setPixelRatio(adaptiveDpr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;

    // ------------------------------------------------------------------------
    // 3. Static Studio Lighting (Ice-Blue Rim, Soft Neutral Fill, Bat Underglow)
    // ------------------------------------------------------------------------
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.45);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe2e8f0, 1.2);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    const neutralFill = new THREE.DirectionalLight(0x1e293b, 0.95);
    neutralFill.position.set(-3, -2, 4);
    scene.add(neutralFill);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 2.4);
    rimLight.position.set(-4.5, 5.0, -4.5);
    scene.add(rimLight);

    const batUnderglow = new THREE.PointLight(0xff2a2a, 0, 9, 1.4);
    batUnderglow.position.set(0, -1.65, 0.45);
    scene.add(batUnderglow);

    // ------------------------------------------------------------------------
    // 4. Shared Materials (Refined Midnight Space Grey Unibody)
    // ------------------------------------------------------------------------
    const anodizedMat = new THREE.MeshStandardMaterial({
      color: 0x1c2432,
      metalness: 0.76,
      roughness: 0.24
    });

    const darkDeckMat = new THREE.MeshStandardMaterial({
      color: 0x0b0d10,
      metalness: 0.55,
      roughness: 0.45
    });

    const keycapMat = new THREE.MeshStandardMaterial({
      color: 0x07080a,
      metalness: 0.22,
      roughness: 0.62
    });

    const keyBacklightMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35
    });

    const portRecessMat = new THREE.MeshStandardMaterial({
      color: 0x030405,
      metalness: 0.9,
      roughness: 0.2
    });

    const rubberFootMat = new THREE.MeshStandardMaterial({
      color: 0x050506,
      metalness: 0.05,
      roughness: 0.92
    });

    const lidEmblemMat = new THREE.MeshPhysicalMaterial({
      color: 0x05070a,
      metalness: 0.95,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04
    });

    const lidEmblemRimMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45
    });

    const speakerMat = new THREE.MeshStandardMaterial({
      map: createSpeakerTexture(),
      metalness: 0.65,
      roughness: 0.4
    });

    const pcbMat = new THREE.MeshStandardMaterial({
      color: 0x0b1512,
      metalness: 0.35,
      roughness: 0.55
    });

    const fanBladeMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      metalness: 0.75,
      roughness: 0.3
    });

    const dieMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      metalness: 0.9,
      roughness: 0.15
    });

    const traceMat = new THREE.LineBasicMaterial({
      color: 0xd4af37,
      transparent: true,
      opacity: 0.7
    });

    const signalPathMat = new THREE.LineBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.85
    });

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xc87533,
      emissive: 0x5c2408,
      emissiveIntensity: 0.65,
      metalness: 0.88,
      roughness: 0.24
    });

    // ------------------------------------------------------------------------
    // 5. Dynamic HTML5 Canvas Texture for Liquid Retina XDR Display + Bezel
    // ------------------------------------------------------------------------
    const xdrCanvas = document.createElement('canvas');
    xdrCanvas.width = 512;
    xdrCanvas.height = 320;
    const xdrCtx = xdrCanvas.getContext('2d');
    const xdrTexture = new THREE.CanvasTexture(xdrCanvas);
    xdrTexture.minFilter = THREE.LinearFilter;

    // Mesh 6 UVs in macbook_air_m4.glb align upright with standard flipY = true
    const glbXdrTexture = new THREE.CanvasTexture(xdrCanvas);
    glbXdrTexture.minFilter = THREE.LinearFilter;
    glbXdrTexture.flipY = true;

    const screenMat = new THREE.MeshStandardMaterial({
      map: xdrTexture,
      emissiveMap: xdrTexture,
      color: 0x020305,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.0,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.08
    });

    const glbScreenMat = new THREE.MeshStandardMaterial({
      map: glbXdrTexture,
      emissiveMap: glbXdrTexture,
      color: 0x020305,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.0,
      roughness: 0.12,
      metalness: 0.05
    });

    let radarAngle = 0;
    let isBatMode = document.documentElement.getAttribute('data-theme') === 'batcomputer';
    const glbEmblemMat = new THREE.MeshPhysicalMaterial({
      color: isBatMode ? 0x1a0303 : 0x05070a,
      metalness: 0.96,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      emissive: new THREE.Color(isBatMode ? 0xff2a2a : 0x000000),
      emissiveIntensity: isBatMode ? 1.35 : 0
    });
    // ------------------------------------------------------------------------
    // Batcomputer finish: blacked-out chassis + signal-red lid bat emblem.
    // Apple Mode restores every captured material color exactly.
    // ------------------------------------------------------------------------
    const BAT_BLACK = 0x020304;
    const originalColors = new WeakMap();

    function stashMaterialColor(mat) {
      if (!mat || !mat.color || originalColors.has(mat)) return;
      originalColors.set(mat, mat.color.clone());
    }

    function paintMaterialBlack(mat) {
      if (!mat || !mat.color) return;
      stashMaterialColor(mat);
      mat.color.setHex(BAT_BLACK);
    }

    function restoreMaterialColor(mat) {
      const original = mat && originalColors.get(mat);
      if (original) mat.color.copy(original);
    }

    function createBatDecalTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext('2d');
      const path = new Path2D(
        'M50 6C47.5 10 44 12 39 12L30 15L10 24L24 24L16 40L32 29L36 43L43 31L50 36L57 31L64 43L68 29L84 40L76 24L90 24L70 15L61 12C56 12 52.5 10 50 6Z'
      );
      ctx.scale(5.12, 5.12);
      ctx.shadowColor = '#FF2A2A';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#FF2A2A';
      ctx.fill(path);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FF6B6B';
      ctx.globalAlpha = 0.55;
      ctx.fill(path);
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    }

    const batDecalTexture = createBatDecalTexture();
    const batDecalMat = new THREE.MeshBasicMaterial({
      map: batDecalTexture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });

    function computeObjectLocalBox(obj) {
      const localBox = new THREE.Box3();
      if (!obj) return localBox;
      const inverse = new THREE.Matrix4().copy(obj.matrixWorld).invert();
      const tmp = new THREE.Box3();
      obj.traverse((child) => {
        if (!child.isMesh || !child.geometry) return;
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        const matrix = new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld);
        tmp.copy(child.geometry.boundingBox).applyMatrix4(matrix);
        localBox.union(tmp);
      });
      return localBox;
    }

    function createEmblemBatDecal(geometry, parent, material) {
      if (!geometry || !geometry.attributes || !geometry.attributes.position) return null;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      const center = box.getCenter(new THREE.Vector3());
      const normals = geometry.attributes.normal;
      const normal = new THREE.Vector3(0, 0, -1);
      if (normals && normals.count) {
        normal.set(0, 0, 0);
        for (let i = 0; i < normals.count; i++) {
          normal.x += normals.getX(i);
          normal.y += normals.getY(i);
          normal.z += normals.getZ(i);
        }
        normal.normalize();
      }
      if (normal.lengthSq() < 0.5) normal.set(0, 0, -1);

      // Keep the bat upright: project the mesh's local +Y onto the face plane.
      const up = new THREE.Vector3(0, 1, 0);
      up.addScaledVector(normal, -up.dot(normal));
      if (up.lengthSq() < 0.01) up.set(0, 0, 1).addScaledVector(normal, -normal.z);
      up.normalize();
      const right = new THREE.Vector3().crossVectors(up, normal).normalize();

      let minR = Infinity, maxR = -Infinity;
      let minU = Infinity, maxU = -Infinity;
      let minN = Infinity, maxN = -Infinity;
      const corner = new THREE.Vector3();
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            corner.set(
              ix ? box.max.x : box.min.x,
              iy ? box.max.y : box.min.y,
              iz ? box.max.z : box.min.z
            );
            const dr = corner.dot(right);
            const du = corner.dot(up);
            const dn = corner.dot(normal);
            minR = Math.min(minR, dr); maxR = Math.max(maxR, dr);
            minU = Math.min(minU, du); maxU = Math.max(maxU, du);
            minN = Math.min(minN, dn); maxN = Math.max(maxN, dn);
          }
        }
      }
      const shellBox = computeObjectLocalBox(parent);
      let shellMaxN = maxN;
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            corner.set(
              ix ? shellBox.max.x : shellBox.min.x,
              iy ? shellBox.max.y : shellBox.min.y,
              iz ? shellBox.max.z : shellBox.min.z
            );
            shellMaxN = Math.max(shellMaxN, corner.dot(normal));
          }
        }
      }
      const width = Math.max(0.01, maxR - minR) * 0.96;
      const height = Math.max(0.01, maxU - minU) * 0.52;
      const offset = shellMaxN - center.dot(normal) + 0.006;
      const rCenter = (minR + maxR) / 2;
      const uCenter = (minU + maxU) / 2;

      const positions = [];
      const uvs = [];
      const corners = [
        [-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]
      ];
      corners.forEach(([sx, sy, u, v]) => {
        const p = center.clone()
          .addScaledVector(right, rCenter + sx * width / 2)
          .addScaledVector(up, uCenter + sy * height / 2)
          .addScaledVector(normal, offset);
        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();
      const decal = new THREE.Mesh(geo, material);
      decal.visible = false;
      return decal;
    }

    let screenEvent = null;
    let screenDirty = true;
    let lastScreenDrawMs = 0;

    function drawXdrRadar(power, nowMs) {
      const w = xdrCanvas.width;
      const h = xdrCanvas.height;
      xdrCtx.fillStyle = isBatMode ? '#090103' : '#020305';
      xdrCtx.fillRect(0, 0, w, h);

      if (power > 0.02) {
        // Check if Live Terminal Output View is active (8-second window)
        const hasEvent = screenEvent && nowMs < screenEvent.expiresAt;
        if (screenEvent && !hasEvent) {
          screenEvent = null;
        }

        if (hasEvent) {
          const remaining = screenEvent.expiresAt - nowMs;
          const fadeAlpha = remaining < 900 ? Math.max(0, remaining / 900) : 1;
          const color = screenEvent.alertColor || (isBatMode ? '#FF2A2A' : '#38BDF8');
          const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.008);

          xdrCtx.save();
          xdrCtx.globalAlpha = fadeAlpha;

          // Subtle grid
          xdrCtx.strokeStyle = isBatMode ? 'rgba(255,42,42,0.14)' : 'rgba(56,189,248,0.14)';
          xdrCtx.lineWidth = 1;
          for (let x = 0; x < w; x += 32) {
            xdrCtx.beginPath();
            xdrCtx.moveTo(x, 0);
            xdrCtx.lineTo(x, h);
            xdrCtx.stroke();
          }

          // Pulsing alert border
          xdrCtx.strokeStyle = color;
          xdrCtx.lineWidth = 2.5;
          xdrCtx.globalAlpha = fadeAlpha * pulse;
          xdrCtx.strokeRect(10, 10, w - 20, h - 20);
          xdrCtx.globalAlpha = fadeAlpha;

          // Command Header
          xdrCtx.fillStyle = color;
          xdrCtx.font = 'bold 16px monospace';
          xdrCtx.fillText(`> EXEC: ${String(screenEvent.command || '').toUpperCase()}`, 26, 44);

          xdrCtx.fillStyle = 'rgba(255,255,255,0.2)';
          xdrCtx.fillRect(26, 56, w - 52, 1);

          // Up to 4 crisp monospace lines
          xdrCtx.fillStyle = '#F8FAFC';
          xdrCtx.font = '14px monospace';
          (screenEvent.lines || []).slice(0, 4).forEach((line, i) => {
            xdrCtx.fillText(String(line).slice(0, 48), 26, 94 + i * 36);
          });

          // Footer status
          xdrCtx.fillStyle = color;
          xdrCtx.font = '11px monospace';
          xdrCtx.fillText('WAYNE OS // LIVE XDR TELEMETRY SYNC', 26, h - 26);
          xdrCtx.restore();

          screenDirty = true;
          return;
        }

        const primary = isBatMode ? '#FF2A2A' : '#38BDF8';
        const secondary = isBatMode ? 'rgba(255,42,42,0.22)' : 'rgba(56,189,248,0.20)';

        xdrCtx.strokeStyle = secondary;
        xdrCtx.lineWidth = 1;
        for (let x = 0; x < w; x += 32) {
          xdrCtx.beginPath();
          xdrCtx.moveTo(x, 0);
          xdrCtx.lineTo(x, h);
          xdrCtx.stroke();
        }
        for (let y = 0; y < h; y += 32) {
          xdrCtx.beginPath();
          xdrCtx.moveTo(0, y);
          xdrCtx.lineTo(w, y);
          xdrCtx.stroke();
        }

        const cx = w * 0.5;
        const cy = h * 0.50;
        const radius = 92;

        [0.35, 0.68, 1.0].forEach((r) => {
          xdrCtx.beginPath();
          xdrCtx.arc(cx, cy, radius * r, 0, Math.PI * 2);
          xdrCtx.strokeStyle = secondary;
          xdrCtx.stroke();
        });

        xdrCtx.save();
        xdrCtx.translate(cx, cy);
        xdrCtx.rotate(radarAngle);
        const grad = xdrCtx.createRadialGradient(0, 0, 4, 0, 0, radius);
        grad.addColorStop(0, isBatMode ? 'rgba(255,42,42,0.55)' : 'rgba(56,189,248,0.55)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        xdrCtx.fillStyle = grad;
        xdrCtx.beginPath();
        xdrCtx.moveTo(0, 0);
        xdrCtx.arc(0, 0, radius, 0, 0.65);
        xdrCtx.closePath();
        xdrCtx.fill();

        xdrCtx.beginPath();
        xdrCtx.moveTo(0, 0);
        xdrCtx.lineTo(radius, 0);
        xdrCtx.strokeStyle = primary;
        xdrCtx.lineWidth = 2;
        xdrCtx.stroke();
        xdrCtx.restore();

        xdrCtx.fillStyle = primary;
        xdrCtx.font = 'bold 12px monospace';
        xdrCtx.fillText(isBatMode ? 'WAYNETECH // BATCOMPUTER OS' : 'MACBOOK AIR // APPLE M4', 18, 26);

        xdrCtx.fillStyle = 'rgba(241, 245, 249, 0.85)';
        xdrCtx.font = '11px monospace';
        xdrCtx.fillText('10-CORE CPU  |  10-CORE GPU  |  120 GB/S', 18, h - 26);
        xdrCtx.fillText('GOTHAM SECTOR 04', w - 135, 26);
      }

      screenDirty = true;
    }

    // Bezel wordmark canvas ("MacBook Air" along bottom bezel)
    function createBezelWordmarkTexture() {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 32;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 32);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.font = '500 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MacBook Air', 128, 16);
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      return tex;
    }

    // ------------------------------------------------------------------------
    // 6. Build the 5 Articulated Procedural 3D Hardware Groups (13.6" MacBook Air M4 Ratio)
    //    Calibrated to 3.041 × 2.150 × 0.113 (base 0.075, lid 0.038)
    // ------------------------------------------------------------------------
    const laptopRoot = new THREE.Group();
    scene.add(laptopRoot);

    const W = 3.041;
    const D = 2.150;
    const BASE_H = 0.075;
    const LID_H = 0.038;

    const proceduralShellMeshes = [];
    let procBatDecal = null;

    // --- GROUP 1: Unibody Bottom Chassis (0.075 base, Rounded 0.10, 4 Feet, Ports) ---
    const bottomChassisGroup = new THREE.Group();
    const baseGeo = createRoundedBoxGeometry(W, BASE_H, D, 0.10);
    const baseMesh = new THREE.Mesh(baseGeo, anodizedMat);
    bottomChassisGroup.add(baseMesh);
    proceduralShellMeshes.push(baseMesh);

    // 4 Bottom Rubber Feet
    const footGeo = new THREE.CylinderGeometry(0.09, 0.10, 0.008, 16);
    [
      [-W / 2 + 0.24, -D / 2 + 0.24],
      [W / 2 - 0.24, -D / 2 + 0.24],
      [-W / 2 + 0.24, D / 2 - 0.24],
      [W / 2 - 0.24, D / 2 - 0.24]
    ].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, rubberFootMat);
      foot.position.set(fx, -0.008, fz);
      bottomChassisGroup.add(foot);
      proceduralShellMeshes.push(foot);
    });

    // Left Side Ports (MagSafe 3 + 2x Thunderbolt 4)
    [-0.48, -0.26, -0.08].forEach((zPos, i) => {
      const portW = i === 0 ? 0.11 : 0.070;
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, portW), portRecessMat);
      port.position.set(-W / 2 - 0.003, BASE_H * 0.52, zPos);
      bottomChassisGroup.add(port);
      proceduralShellMeshes.push(port);
    });

    // Right Side Port (3.5 mm High-Impedance Headphone Jack)
    const audioJack = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.020, 16), portRecessMat);
    audioJack.rotation.z = Math.PI / 2;
    audioJack.position.set(W / 2 + 0.003, BASE_H * 0.52, -0.28);
    bottomChassisGroup.add(audioJack);
    proceduralShellMeshes.push(audioJack);
    laptopRoot.add(bottomChassisGroup);

    // --- GROUP 2: Internal Logic Board, Apple M4 Silicon Die & Fanless Thermal Heat Spreader ---
    const logicBoardGroup = new THREE.Group();
    const pcbMesh = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.020, D * 0.58), pcbMat);
    pcbMesh.position.set(0, 0.022, -0.22);
    logicBoardGroup.add(pcbMesh);

    // Gold PCB Traces
    const tracePts = [];
    for (let i = -5; i <= 5; i++) {
      tracePts.push(new THREE.Vector3(i * 0.18, 0.035, -0.72));
      tracePts.push(new THREE.Vector3(i * 0.10, 0.035, -0.22));
      tracePts.push(new THREE.Vector3(i * 0.10, 0.035, -0.22));
      tracePts.push(new THREE.Vector3(i * 0.20, 0.035, 0.28));
    }
    logicBoardGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tracePts), traceMat));

    // Glowing Apple M4 Silicon Die (Center) — The Scout (10-Core CPU / 10-Core GPU)
    const dieSubstrate = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.028, 0.50), darkDeckMat);
    dieSubstrate.position.set(0, 0.038, -0.22);
    logicBoardGroup.add(dieSubstrate);

    const dieCore = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.32), dieMat);
    dieCore.position.set(0, 0.044, -0.22);
    logicBoardGroup.add(dieCore);

    // Fanless Aluminum Heat Spreader & Vapor Diffusion Architecture (0 dB Acoustic Stealth)
    const heatSpreader = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.016, 0.32), copperMat);
    heatSpreader.position.set(0, 0.042, -0.22);
    logicBoardGroup.add(heatSpreader);

    [-0.78, 0.78].forEach((xPos) => {
      const vaporShield = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.014, 0.20), anodizedMat);
      vaporShield.position.set(xPos * 0.55, 0.046, -0.22);
      logicBoardGroup.add(vaporShield);
    });

    const sigPts = [
      new THREE.Vector3(-0.8, 0.046, -0.22), new THREE.Vector3(0.8, 0.046, -0.22),
      new THREE.Vector3(0, 0.046, -0.66), new THREE.Vector3(0, 0.046, 0.20)
    ];
    logicBoardGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sigPts), signalPathMat));

    // --- Crystalline EdgesGeometry Shards + Iridescent Fresnel ShaderMaterial (Igloo Aesthetic) ---
    // Zero multi-pass transmission overhead for locked 60 FPS on mobile
    const shardGroup = new THREE.Group();
    shardGroup.position.set(0, 0.048, -0.22);

    const shardShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        uBaseColor: { value: new THREE.Color(isBatMode ? 0x220505 : 0x071524) },
        uFresnelColor: { value: new THREE.Color(isBatMode ? 0xff2a2a : 0x38bdf8) },
        uFresnelBias: { value: 0.08 },
        uFresnelScale: { value: 0.92 },
        uFresnelPower: { value: 2.2 },
        uOpacity: { value: 0.45 }
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = -mvPos.xyz;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uBaseColor;
        uniform vec3 uFresnelColor;
        uniform float uFresnelBias;
        uniform float uFresnelScale;
        uniform float uFresnelPower;
        uniform float uOpacity;
        varying vec3 vNormal;
        varying vec3 vViewPosition;
        void main() {
          vec3 viewDir = normalize(vViewPosition);
          vec3 norm = normalize(vNormal);
          float fresnel = uFresnelBias + uFresnelScale * pow(1.0 - abs(dot(viewDir, norm)), uFresnelPower);
          fresnel = clamp(fresnel, 0.0, 1.0);
          vec3 col = mix(uBaseColor, uFresnelColor, fresnel);
          gl_FragColor = vec4(col, clamp(uOpacity + fresnel * 0.45, 0.0, 0.95));
        }
      `,
      transparent: true,
      depthWrite: false
    });

    const shardEdgeMat = new THREE.LineBasicMaterial({
      color: isBatMode ? 0xff4d4d : 0x7dd3fc,
      transparent: true,
      opacity: 0.8
    });

    const shardMeshes = [];
    // 8 Faceted crystalline shards surrounding the M4 silicon die
    const shardGeos = [
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.TetrahedronGeometry(0.13, 0),
      new THREE.ConeGeometry(0.07, 0.16, 5),
      new THREE.OctahedronGeometry(0.09, 0),
      new THREE.TetrahedronGeometry(0.12, 0),
      new THREE.ConeGeometry(0.08, 0.15, 5),
      new THREE.OctahedronGeometry(0.10, 0),
      new THREE.TetrahedronGeometry(0.11, 0)
    ];

    const shardAngles = [0, 0.78, 1.57, 2.35, 3.14, 3.92, 4.71, 5.49];
    shardAngles.forEach((ang, idx) => {
      const dist = 0.38 + (idx % 3) * 0.06;
      const geo = shardGeos[idx % shardGeos.length];
      const shardMesh = new THREE.Mesh(geo, shardShaderMat);
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = ((idx % 2) - 0.5) * 0.03;
      shardMesh.position.set(bx, by, bz);
      shardMesh.rotation.set((idx * 0.4) % Math.PI, (idx * 0.8) % Math.PI, (idx * 0.5) % Math.PI);
      shardMesh.userData = {
        baseX: bx,
        baseY: by,
        baseZ: bz,
        rotSpeedX: 0.003 + (idx % 3) * 0.002,
        rotSpeedY: 0.004 + (idx % 2) * 0.003
      };

      // Crystalline EdgesGeometry for signature Igloo facet highlights
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 15), shardEdgeMat);
      shardMesh.add(edges);

      shardGroup.add(shardMesh);
      shardMeshes.push(shardMesh);
    });

    shardGroup.visible = !effectsReduced;
    logicBoardGroup.add(shardGroup);

    // Dual Virtual CAD Diagnostic Turbines (Tactical HUD Telemetry)
    const turbines = [];
    [-0.85, 0.85].forEach((xPos) => {
      const fanHousing = new THREE.Group();
      fanHousing.position.set(xPos, 0.042, -0.32);

      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.024, 20, 1, true), anodizedMat);
      fanHousing.add(ring);

      const rotor = new THREE.Group();
      for (let b = 0; b < 10; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.016, 0.028), fanBladeMat);
        const angle = (b / 10) * Math.PI * 2;
        blade.position.set(Math.cos(angle) * 0.13, 0, Math.sin(angle) * 0.13);
        blade.rotation.y = -angle + 0.35;
        rotor.add(blade);
      }
      fanHousing.add(rotor);
      turbines.push(rotor);
      logicBoardGroup.add(fanHousing);
    });
    laptopRoot.add(logicBoardGroup);

    // --- GROUP 3: Full-Width Keyboard Deck, 6x14 Keys, Speaker Grilles & 1.60x1.00 Trackpad ---
    const keyboardDeckGroup = new THREE.Group();
    const deckY = BASE_H + 0.004;

    // Full-width Recessed Keyboard Well (2.78 wide x 1.15 deep)
    const wellW = 2.78;
    const wellD = 1.15;
    const wellZ = -0.38;
    const well = new THREE.Mesh(new THREE.BoxGeometry(wellW, 0.012, wellD), darkDeckMat);
    well.position.set(0, deckY - 0.002, wellZ);
    keyboardDeckGroup.add(well);
    proceduralShellMeshes.push(well);

    // Subtle Ice-Blue Perimeter Backlighting Plane under Keys
    const backlightPlane = new THREE.Mesh(new THREE.PlaneGeometry(wellW - 0.08, wellD - 0.08), keyBacklightMat);
    backlightPlane.rotation.x = -Math.PI / 2;
    backlightPlane.position.set(0, deckY + 0.005, wellZ);
    keyboardDeckGroup.add(backlightPlane);
    proceduralShellMeshes.push(backlightPlane);

    // Left & Right Vertical Laser-Drilled Speaker Grilles (0.32 wide each)
    [-wellW / 2 - 0.20, wellW / 2 + 0.20].forEach((sx) => {
      const speaker = new THREE.Mesh(new THREE.PlaneGeometry(0.32, wellD), speakerMat);
      speaker.rotation.x = -Math.PI / 2;
      speaker.position.set(sx, deckY + 0.003, wellZ);
      keyboardDeckGroup.add(speaker);
      proceduralShellMeshes.push(speaker);
    });

    // Full 6-Row, 14-Column Keycap Grid (including Function row, wide spacebar, inverted-T arrows)
    const keycapStates = [];
    function registerKeycapMesh(mesh) {
      const mat = keycapMat.clone();
      mesh.material = mat;
      keycapStates.push({ mat, expiresAt: 0 });
      keyboardDeckGroup.add(mesh);
      proceduralShellMeshes.push(mesh);
    }

    const cols = 14;
    const rows = 6;
    const keyPitchX = (wellW - 0.14) / cols;
    const keyPitchZ = (wellD - 0.12) / rows;
    const startX = -((cols - 1) * keyPitchX) / 2;
    const startZ = wellZ - ((rows - 1) * keyPitchZ) / 2;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Bottom row (r === 5): wide spacebar across cols 4..8, inverted-T arrows at cols 11..13
        if (r === 5) {
          if (c >= 4 && c <= 8) {
            if (c === 6) {
              const spacebar = new THREE.Mesh(
                new THREE.BoxGeometry(keyPitchX * 4.85, 0.012, keyPitchZ * 0.82),
                keycapMat
              );
              spacebar.position.set(startX + 6 * keyPitchX, deckY + 0.008, startZ + r * keyPitchZ);
              registerKeycapMesh(spacebar);
            }
            continue;
          }
          // Arrow cluster (cols 11, 12, 13): split Up/Down in col 12
          if (c === 12) {
            const upArrow = new THREE.Mesh(
              new THREE.BoxGeometry(keyPitchX * 0.84, 0.012, keyPitchZ * 0.36),
              keycapMat
            );
            upArrow.position.set(startX + c * keyPitchX, deckY + 0.008, startZ + r * keyPitchZ - keyPitchZ * 0.21);
            registerKeycapMesh(upArrow);

            const downArrow = new THREE.Mesh(
              new THREE.BoxGeometry(keyPitchX * 0.84, 0.012, keyPitchZ * 0.36),
              keycapMat
            );
            downArrow.position.set(startX + c * keyPitchX, deckY + 0.008, startZ + r * keyPitchZ + keyPitchZ * 0.21);
            registerKeycapMesh(downArrow);
            continue;
          }
          if (c === 11 || c === 13) {
            const sideArrow = new THREE.Mesh(
              new THREE.BoxGeometry(keyPitchX * 0.84, 0.012, keyPitchZ * 0.38),
              keycapMat
            );
            sideArrow.position.set(startX + c * keyPitchX, deckY + 0.008, startZ + r * keyPitchZ + keyPitchZ * 0.20);
            registerKeycapMesh(sideArrow);
            continue;
          }
        }

        const key = new THREE.Mesh(
          new THREE.BoxGeometry(keyPitchX * 0.84, 0.012, keyPitchZ * 0.80),
          keycapMat
        );
        key.position.set(startX + c * keyPitchX, deckY + 0.008, startZ + r * keyPitchZ);
        registerKeycapMesh(key);
      }
    }

    // Centered Oversized Force Touch Trackpad (1.60 x 1.00)
    const trackpad = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.006, 1.00), darkDeckMat);
    trackpad.position.set(0, deckY + 0.002, 0.68);
    keyboardDeckGroup.add(trackpad);
    proceduralShellMeshes.push(trackpad);
    laptopRoot.add(keyboardDeckGroup);

    // --- GROUP 4: Hinged Liquid Retina XDR Display (0.06 Bezel, Notch, Glossy Lid Logo) ---
    const displayHingeGroup = new THREE.Group();
    displayHingeGroup.position.set(0, BASE_H, -D / 2 + 0.04);

    const lidGeo = createRoundedBoxGeometry(W, LID_H, D, 0.12);
    const lidMesh = new THREE.Mesh(lidGeo, anodizedMat);
    lidMesh.position.set(0, 0, D / 2 - 0.04);
    displayHingeGroup.add(lidMesh);
    proceduralShellMeshes.push(lidMesh);

    // Crisp 2D Bitten-Apple Silhouette (width: 0.28, height: 0.34, concave right bite + 45° tilted leaf)
    const emblemShape = new THREE.Shape();
    // Main body starting at top-center dip
    emblemShape.moveTo(0, 0.095);
    emblemShape.bezierCurveTo(0.045, 0.125, 0.115, 0.115, 0.132, 0.055);
    // Concave right bite cutout
    emblemShape.bezierCurveTo(0.082, 0.032, 0.082, -0.048, 0.138, -0.068);
    // Lower right curve to bottom dip
    emblemShape.bezierCurveTo(0.118, -0.135, 0.068, -0.168, 0.032, -0.165);
    emblemShape.bezierCurveTo(0.012, -0.162, 0.005, -0.152, 0, -0.152);
    emblemShape.bezierCurveTo(-0.005, -0.152, -0.012, -0.162, -0.032, -0.165);
    // Left side symmetry
    emblemShape.bezierCurveTo(-0.072, -0.168, -0.128, -0.115, -0.140, -0.015);
    emblemShape.bezierCurveTo(-0.148, 0.068, -0.095, 0.125, -0.045, 0.122);
    emblemShape.bezierCurveTo(-0.018, 0.120, -0.008, 0.102, 0, 0.095);

    const emblemGeo = new THREE.ExtrudeGeometry(emblemShape, {
      depth: 0.003,
      bevelEnabled: false,
      curveSegments: 20
    });
    emblemGeo.rotateX(-Math.PI / 2);
    const lidEmblem = new THREE.Mesh(emblemGeo, lidEmblemMat);
    lidEmblem.position.set(0, LID_H + 0.002, D / 2 - 0.04);
    displayHingeGroup.add(lidEmblem);
    proceduralShellMeshes.push(lidEmblem);

    // Tilted Elliptical Leaf floating above at 45°
    const leafShape = new THREE.Shape();
    leafShape.absellipse(0, 0, 0.022, 0.052, 0, Math.PI * 2, false, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.003,
      bevelEnabled: false,
      curveSegments: 16
    });
    leafGeo.rotateX(-Math.PI / 2);
    leafGeo.rotateY(-Math.PI / 4); // 45-degree tilt
    const lidLeaf = new THREE.Mesh(leafGeo, lidEmblemMat);
    lidLeaf.position.set(0.028, LID_H + 0.002, D / 2 - 0.04 - 0.155);
    displayHingeGroup.add(lidLeaf);
    proceduralShellMeshes.push(lidLeaf);

    // Emblem + Leaf Rim Outline (catches cold ice-blue or Batcomputer Signal Red)
    const emblemEdges = new THREE.LineSegments(new THREE.EdgesGeometry(emblemGeo), lidEmblemRimMat);
    emblemEdges.position.copy(lidEmblem.position);
    displayHingeGroup.add(emblemEdges);
    proceduralShellMeshes.push(emblemEdges);

    const leafEdges = new THREE.LineSegments(new THREE.EdgesGeometry(leafGeo), lidEmblemRimMat);
    leafEdges.position.copy(lidLeaf.position);
    displayHingeGroup.add(leafEdges);
    proceduralShellMeshes.push(leafEdges);

    // Bat Mode decal for the procedural fallback lid (Apple logo is hidden on toggle).
    const procBatGeo = new THREE.PlaneGeometry(0.34, 0.17);
    procBatGeo.rotateX(-Math.PI / 2);
    procBatDecal = new THREE.Mesh(procBatGeo, batDecalMat);
    procBatDecal.position.set(0, LID_H + 0.006, D / 2 - 0.04 - 0.075);
    procBatDecal.visible = false;
    displayHingeGroup.add(procBatDecal);

    // Slim 0.06-unit Black Bezel + Liquid Retina XDR Screen
    const bezelW = W - 0.04;
    const bezelD = D - 0.04;
    const bezelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(bezelW, bezelD),
      new THREE.MeshBasicMaterial({ color: 0x020304 })
    );
    bezelPlane.rotation.x = Math.PI / 2;
    bezelPlane.position.set(0, -0.002, D / 2 - 0.04);
    displayHingeGroup.add(bezelPlane);
    proceduralShellMeshes.push(bezelPlane);

    const screenW = bezelW - 0.12; // 0.06 left & right bezel
    const screenD = bezelD - 0.14; // 0.06 top + 0.08 bottom chin
    const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenD), screenMat);
    screenPlane.rotation.x = Math.PI / 2;
    screenPlane.position.set(0, -0.004, D / 2 - 0.05);
    displayHingeGroup.add(screenPlane);
    proceduralShellMeshes.push(screenPlane);

    // Centered Top Camera Notch
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.004, 0.075), keycapMat);
    notch.position.set(0, -0.005, D - 0.135);
    displayHingeGroup.add(notch);
    proceduralShellMeshes.push(notch);

    // "MacBook Air" Wordmark along Bottom Bezel
    const wordmarkMat = new THREE.MeshBasicMaterial({
      map: createBezelWordmarkTexture(),
      transparent: true
    });
    const wordmarkPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.08), wordmarkMat);
    wordmarkPlane.rotation.x = Math.PI / 2;
    wordmarkPlane.position.set(0, -0.005, 0.055);
    displayHingeGroup.add(wordmarkPlane);
    proceduralShellMeshes.push(wordmarkPlane);

    laptopRoot.add(displayHingeGroup);

    // ------------------------------------------------------------------------
    // 6B. Official Draco-Compressed GLB Asset Loader (./assets/models/macbook_air_m4.glb)
    // ------------------------------------------------------------------------
    let glbLoaded = false;
    let glbEmblemNode = null;
    let glbBatDecal = null;
    let glbLidPivot = null;
    let glbNode19 = null;
    let glbRestOpenRad = (111.8 * Math.PI) / 180;
    let glbBaseLidPivotY = 0;
    let glbBaseChassisY = 0;
    let glbLocalPerWorld = 1;
    const wireframeMeshes = [anodizedMat, darkDeckMat, keycapMat, pcbMat, fanBladeMat, copperMat];

    const loaderEl = document.getElementById('teardown-loader');
    const loaderTextEl = document.getElementById('teardown-loader-text');
    const dismissLoader = () => {
      if (loaderEl) loaderEl.classList.add('is-done');
    };

    if (typeof THREE.GLTFLoader === 'function' && typeof THREE.DRACOLoader === 'function') {
      const dracoLoader = new THREE.DRACOLoader();
      dracoLoader.setDecoderPath('assets/draco/');

      const gltfLoader = new THREE.GLTFLoader();
      gltfLoader.setDRACOLoader(dracoLoader);

      gltfLoader.load(
        './assets/models/macbook_air_m4.glb',
        (gltf) => {
          const glbScene = gltf.scene;
          glbScene.updateMatrixWorld(true);

          const node4 = glbScene.getObjectByName('aljtiWupdNemGeL'); // Display lid
          const node19 = glbScene.getObjectByName('vabLMAUcxMPEVQs'); // Lower unibody
          const mesh3Node = glbScene.getObjectByName('tBrMEMQZUdVwByI'); // Lid emblem (Mesh 3)
          glbEmblemNode = mesh3Node;
          const mesh6Node = glbScene.getObjectByName('rDFfyciWhHsbLaX'); // XDR Screen (Mesh 6)
          const node38 = glbScene.getObjectByName('nhleesIgxkWxxju'); // Keycaps

          // Measure base chassis bounding box to normalize width to 3.557 (3.56)
          const refObj = node19 || glbScene;
          const baseBox = new THREE.Box3().setFromObject(refObj);
          const baseSize = baseBox.getSize(new THREE.Vector3());
          const baseCenter = baseBox.getCenter(new THREE.Vector3());
          const normScale = baseSize.x > 0 ? 3.557 / baseSize.x : 1;

          const glbHolder = new THREE.Group();
          glbHolder.scale.setScalar(normScale);
          glbHolder.position.set(
            -baseCenter.x * normScale,
            -baseBox.min.y * normScale,
            -baseCenter.z * normScale
          );
          glbHolder.add(glbScene);
          glbHolder.updateMatrixWorld(true);

          // Set up rear-hinge pivot for Node 4 (aljtiWupdNemGeL)
          if (node4 && node4.parent) {
            const parent = node4.parent;
            const lidLocalBox = new THREE.Box3();
            const chassisLocalBox = new THREE.Box3();
            // Compute local bounds inside parent (FIJozvPBzQgumZw)
            const invParentMat = new THREE.Matrix4().copy(parent.matrixWorld).invert();
            const tmpBox = new THREE.Box3();
            node4.traverse((child) => {
              if (child.isMesh && child.geometry) {
                child.geometry.computeBoundingBox();
                const m = new THREE.Matrix4().multiplyMatrices(invParentMat, child.matrixWorld);
                tmpBox.copy(child.geometry.boundingBox).applyMatrix4(m);
                lidLocalBox.union(tmpBox);
              }
            });
            if (node19) {
              node19.traverse((child) => {
                if (child.isMesh && child.geometry) {
                  child.geometry.computeBoundingBox();
                  const m = new THREE.Matrix4().multiplyMatrices(invParentMat, child.matrixWorld);
                  tmpBox.copy(child.geometry.boundingBox).applyMatrix4(m);
                  chassisLocalBox.union(tmpBox);
                }
              });
            }

            const hingeY = isFinite(chassisLocalBox.max.y) ? chassisLocalBox.max.y * 0.45 : 0;
            const hingeZ = isFinite(lidLocalBox.max.z)
              ? Math.min(lidLocalBox.max.z, (isFinite(chassisLocalBox.min.z) ? chassisLocalBox.min.z : lidLocalBox.max.z) + 0.32)
              : -10.5;

            const dy = Math.max(0.1, lidLocalBox.max.y - hingeY);
            const dzRear = Math.max(0.1, hingeZ - lidLocalBox.min.z);
            glbRestOpenRad = Math.PI - Math.atan2(dy, dzRear);

            glbLidPivot = new THREE.Group();
            glbLidPivot.position.set(0, hingeY, hingeZ);
            parent.add(glbLidPivot);
            glbLidPivot.add(node4);
            node4.position.set(0, -hingeY, -hingeZ);
            glbBaseLidPivotY = hingeY;

            const parentWorldScale = new THREE.Vector3();
            parent.getWorldScale(parentWorldScale);
            glbLocalPerWorld = parentWorldScale.y > 0 ? 1 / parentWorldScale.y : 1;
          }

          if (node19) {
            glbNode19 = node19;
            glbBaseChassisY = node19.position.y;
          }

          // Map Mesh 6 (rDFfyciWhHsbLaX) with live HTML5 XDR canvas texture
          if (mesh6Node) {
            mesh6Node.traverse((child) => {
              if (child.isMesh) {
                child.material = glbScreenMat;
              }
            });
          }

          // Style Mesh 3 (tBrMEMQZUdVwByI) lid emblem (material prepared up front)
          if (mesh3Node) {
            mesh3Node.traverse((child) => {
              if (child.isMesh) {
                child.material = glbEmblemMat;
              }
            });
            if (mesh3Node.geometry && mesh3Node.parent) {
              glbBatDecal = createEmblemBatDecal(mesh3Node.geometry, mesh3Node.parent, batDecalMat);
              if (glbBatDecal) mesh3Node.parent.add(glbBatDecal);
            }
          }

          // Register Node 38 (nhleesIgxkWxxju) keycaps for pulseKeys()
          if (node38) {
            node38.traverse((child) => {
              if (child.isMesh && child.material) {
                const clonedMat = child.material.clone();
                child.material = clonedMat;
                keycapStates.push({ mat: clonedMat, expiresAt: 0 });
              }
            });
          }

          // Register all non-screen, non-emblem GLB materials for [T] wireframe toggle
          glbScene.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            if (mesh6Node && (child === mesh6Node || mesh6Node.children.includes(child))) return;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              if (!wireframeMeshes.includes(m)) {
                wireframeMeshes.push(m);
              }
            });
          });

          laptopRoot.add(glbHolder);
          glbLoaded = true;
          proceduralShellMeshes.forEach((m) => { m.visible = false; });
          if (isBatMode) syncRealityTheme('batcomputer');
          screenDirty = true;
          if (xdrTexture) xdrTexture.needsUpdate = true;
          if (glbXdrTexture) glbXdrTexture.needsUpdate = true;
          const prevLogicVis = logicBoardGroup.visible;
          logicBoardGroup.visible = true;
          if (typeof renderer.compile === 'function') {
            renderer.compile(scene, camera);
          }
          logicBoardGroup.visible = prevLogicVis;
          renderer.render(scene, camera);
          dismissLoader();
          replayPendingInitialRoute();
        },
        (xhr) => {
          if (loaderTextEl && xhr && xhr.total > 0) {
            const pct = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
            loaderTextEl.textContent = `LOADING 3D CHASSIS // ${pct}%`;
          }
        },
        (err) => {
          console.warn('macbook-3d: GLB load failed, retaining calibrated procedural shell fallback.', err);
          dismissLoader();
          replayPendingInitialRoute();
        }
      );
    } else {
      dismissLoader();
      replayPendingInitialRoute();
    }

    // --- GROUP 5: Floating Laser Caliper Callouts ---
    const calipersGroup = new THREE.Group();
    const caliperMaterials = [];

    function createCaliper(label, startVec, endVec, hexColor) {
      const lineMat = new THREE.LineBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 0
      });
      caliperMaterials.push(lineMat);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([startVec, endVec]);
      calipersGroup.add(new THREE.Line(lineGeo, lineMat));

      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(5, 7, 10, 0.88)';
      ctx.strokeStyle = hexColor === 0xff2a2a ? '#FF2A2A' : '#38BDF8';
      ctx.lineWidth = 2;
      ctx.fillRect(2, 8, 316, 48);
      ctx.strokeRect(2, 8, 316, 48);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 160, 32);

      const tex = new THREE.CanvasTexture(c);
      const spriteMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0
      });
      caliperMaterials.push(spriteMat);

      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.copy(endVec);
      sprite.scale.set(1.25, 0.25, 1);
      calipersGroup.add(sprite);
    }

    createCaliper('1.13 CM UNIBODY', new THREE.Vector3(-1.78, -0.7, 0.4), new THREE.Vector3(-2.55, -0.65, 0.4), 0x38bdf8);
    createCaliper('10-CORE GPU', new THREE.Vector3(0, -0.1, -0.26), new THREE.Vector3(2.2, 0.05, -0.26), 0xff2a2a);
    createCaliper('120 GB/S BUS', new THREE.Vector3(-0.3, -0.1, 0.1), new THREE.Vector3(-2.35, 0.15, 0.1), 0x38bdf8);
    createCaliper('FANLESS STEALTH', new THREE.Vector3(0.96, -0.1, -0.36), new THREE.Vector3(2.25, -0.45, -0.36), 0x38bdf8);

    laptopRoot.add(calipersGroup);

    // ------------------------------------------------------------------------
    // 7. Atmospheric Snow Particle Field (Cursor-Reactive with Velocity Inertia)
    // ------------------------------------------------------------------------
    const particleCount = isLowTier ? 16 : 80;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 14;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 8;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 10;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: isBatMode ? 0xff4d4d : 0xdbeafe,
      size: 0.024,
      transparent: true,
      opacity: 0.45
    });
    const ashParticles = new THREE.Points(pGeo, pMat);
    ashParticles.visible = !effectsReduced;
    scene.add(ashParticles);

    // ------------------------------------------------------------------------
    // 7B. Sub-Level 04 Obsidian Floor Grid
    // ------------------------------------------------------------------------
    const obsidianGrid = new THREE.GridHelper(16, isLowTier ? 14 : 28, 0xffffff, 0x334155);
    obsidianGrid.position.y = -0.82;
    obsidianGrid.material.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
    obsidianGrid.material.transparent = true;
    obsidianGrid.material.opacity = 0.20;
    scene.add(obsidianGrid);

    // Cursor velocity tracking for interactive particle dynamics
    const cursorVel = { x: 0, y: 0 };
    const targetCursorVel = { x: 0, y: 0 };
    let prevPointerX = null;
    let prevPointerY = null;
    let prevPointerTime = performance.now();

    window.addEventListener('pointermove', (e) => {
      const now = performance.now();
      const dt = Math.max(1, now - prevPointerTime) / 1000;
      if (prevPointerX !== null && prevPointerY !== null) {
        const dx = (e.clientX - prevPointerX) / window.innerWidth;
        const dy = (e.clientY - prevPointerY) / window.innerHeight;
        targetCursorVel.x = Math.max(-2.5, Math.min(2.5, (dx / dt) * 0.16));
        targetCursorVel.y = Math.max(-2.5, Math.min(2.5, (dy / dt) * 0.16));
      }
      prevPointerX = e.clientX;
      prevPointerY = e.clientY;
      prevPointerTime = now;
    }, { passive: true });

    // ------------------------------------------------------------------------
    // 8. Reality Switch Wireframe CAD Integration & Static Studio Underglow
    // ------------------------------------------------------------------------
    let turbineBoostOverride = false;
    let currentRpm = isBatMode ? 5400 : 1850;
    let targetRpm = isBatMode ? 5400 : 1850;

    function syncRealityTheme(mode) {
      isBatMode = mode === 'batcomputer';
      wireframeMeshes.forEach((m) => {
        m.wireframe = isBatMode;
        if ('emissive' in m && m.emissive) {
          m.emissive = new THREE.Color(isBatMode ? 0xff2a2a : 0x000000);
          m.emissiveIntensity = isBatMode ? 0.35 : 0;
        }
      });

      // Full blackout: exterior AND internals. Accent glows and the live screen
      // stay visible so the model does not collapse into a black silhouette.
      const blackoutMaterials = [
        anodizedMat, darkDeckMat, keycapMat, portRecessMat, rubberFootMat,
        speakerMat, pcbMat, fanBladeMat, copperMat,
        bezelPlane.material, wordmarkPlane.material
      ];
      wireframeMeshes.forEach((m) => {
        if (m !== glbEmblemMat && !blackoutMaterials.includes(m)) blackoutMaterials.push(m);
      });
      blackoutMaterials.forEach((m) => {
        if (isBatMode) paintMaterialBlack(m);
        else restoreMaterialColor(m);
      });
      traceMat.color.setHex(isBatMode ? 0x3a0808 : 0xd4af37);
      glbScreenMat.emissive.setHex(isBatMode ? 0xff3b3b : 0xffffff);
      screenMat.emissive.setHex(isBatMode ? 0xff3b3b : 0xffffff);
      screenDirty = true;

      // Swap the Apple lid emblem for the signal-red bat, GLB and fallback.
      if (glbEmblemNode) glbEmblemNode.visible = !isBatMode;
      if (glbBatDecal) glbBatDecal.visible = isBatMode;
      lidEmblem.visible = !isBatMode;
      lidLeaf.visible = !isBatMode;
      emblemEdges.visible = !isBatMode;
      leafEdges.visible = !isBatMode;
      if (procBatDecal) procBatDecal.visible = isBatMode;

      // Static studio lighting: Ice-Blue #38BDF8 top rim stays steady; Signal-Red underglow active ONLY in Batcomputer Mode
      rimLight.color.setHex(0x38bdf8);
      batUnderglow.intensity = isBatMode ? 2.4 : 0;
      dieMat.emissive.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
      keyBacklightMat.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
      lidEmblemRimMat.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
      lidEmblemRimMat.opacity = isBatMode ? 0.95 : 0.45;
      if (glbEmblemMat) {
        glbEmblemMat.color.setHex(isBatMode ? 0x1a0303 : 0x05070a);
        glbEmblemMat.emissive.setHex(isBatMode ? 0xff2a2a : 0x000000);
        glbEmblemMat.emissiveIntensity = isBatMode ? 1.35 : 0;
      }
      if (shardShaderMat) {
        shardShaderMat.uniforms.uBaseColor.value.setHex(isBatMode ? 0x220505 : 0x071524);
        shardShaderMat.uniforms.uFresnelColor.value.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
      }
      if (shardEdgeMat) {
        shardEdgeMat.color.setHex(isBatMode ? 0xff4d4d : 0x7dd3fc);
      }
      pMat.color.setHex(isBatMode ? 0xff4d4d : 0xdbeafe);
      pMat.opacity = 0.45;
      if (obsidianGrid && obsidianGrid.material) {
        obsidianGrid.material.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
      }
      targetRpm = (isBatMode || turbineBoostOverride) ? 5400 : 1850;
    }

    if (isBatMode) syncRealityTheme('batcomputer');
    window.addEventListener('realityModeChange', (e) => {
      syncRealityTheme(e.detail && e.detail.mode);
    });

    // ------------------------------------------------------------------------
    // 9. GSAP ScrollTrigger Choreography (Responsive Mobile 1.55x Distance)
    // ------------------------------------------------------------------------
    const baseDist = () => (isNarrow() ? 6.0 * 1.55 : 6.0);
    const animState = {
      hingeDeg: 0,
      screenPower: 0,
      explodeFactor: 0,
      camAzimuthDeg: 22,
      camElevation: 2.0,
      camDist: baseDist(),
      camTargetX: 0,
      camTargetY: 0.1,
      caliperOpacity: 0
    };
    const scrollState = { ...animState };

    let pendingInitialRoute = null;
    let stageLockedByCommand = false;
    let lastRoutedProgress = -1;
    let wasStageActive = false;
    let currentScrollProgress = 0;

    const STEP_PRESETS = {
      rest: {
        hingeDeg: 0, screenPower: 0, explodeFactor: 0,
        camAzimuthDeg: 22, camElevation: 2.0, camDist: () => baseDist(),
        camTargetX: 0, camTargetY: 0.10, caliperOpacity: 0
      },
      xdr: {
        hingeDeg: 110, screenPower: 1, explodeFactor: 0,
        camAzimuthDeg: 12, camElevation: 2.15,
        camDist: () => (isNarrow() ? 7.2 * 1.48 : 7.2),
        camTargetX: 0, camTargetY: 0.90, caliperOpacity: 0
      },
      teardown: {
        hingeDeg: 110, screenPower: 1, explodeFactor: 1,
        camAzimuthDeg: 47, camElevation: 2.35,
        camDist: () => (isNarrow() ? 8.8 * 1.48 : 8.8),
        camTargetX: 0, camTargetY: 1.15, caliperOpacity: 1
      },
      edge: {
        hingeDeg: 110, screenPower: 0.2, explodeFactor: 0.2,
        camAzimuthDeg: -72, camElevation: 0.75,
        camDist: () => (isNarrow() ? 4.4 * 1.50 : 4.4),
        camTargetX: -0.95, camTargetY: 0.55, caliperOpacity: 0
      }
    };

    function stepFromProgress(p) {
      if (p < 0.20) return 'rest';
      if (p < 0.45) return 'xdr';
      if (p < 0.80) return 'teardown';
      return 'edge';
    }

    let tl = null;

    function applyStage(id, { animate = true, keepOrbit = false } = {}) {
      const preset = STEP_PRESETS[id];
      if (!preset) return false;

      const target = {};
      Object.keys(preset).forEach((key) => {
        target[key] = typeof preset[key] === 'function' ? preset[key]() : preset[key];
      });

      const preserveFreeOrbit = freeOrbitActive || keepOrbit;
      if (preserveFreeOrbit) {
        delete target.camAzimuthDeg;
        delete target.camElevation;
        delete target.camDist;
        delete target.camTargetX;
        delete target.camTargetY;
      }

      gsap.killTweensOf(animState);

      if (animate) {
        gsap.to(animState, {
          ...target,
          duration: 0.9,
          ease: 'power3.inOut',
          onUpdate: () => { screenDirty = true; }
        });
      } else {
        Object.assign(animState, target);
      }

      const steps = (window.M4_CONFIG && window.M4_CONFIG.teardownSteps) || [
        { id: 'rest', label: '01 // STEALTH REST — SPACE BLACK' },
        { id: 'xdr', label: '02 // XDR DEPLOYMENT — 110° HINGE' },
        { id: 'teardown', label: '03 // M4 AIR SILICON TEARDOWN' },
        { id: 'edge', label: '04 // 1.13 CM THUNDERBOLT 4 EDGE' }
      ];
      const idx = steps.findIndex((s) => s.id === id);
      if (idx >= 0) {
        setStageLabel(steps[idx].label);
        syncScrubber(idx);
      }

      if (!preserveFreeOrbit) {
        // A command-driven stage owns the camera until the user physically scrolls.
        stageLockedByCommand = true;
      }
      screenDirty = true;
      return true;
    }

    const stageLabelEl = document.getElementById('teardown-stage-label');
    const inspectHintEl = document.getElementById('teardown-inspect-hint');
    const inspectHintFullEl = inspectHintEl ? inspectHintEl.querySelector('.teardown-inspect-hint__full') : null;
    const inspectHintCompactEl = inspectHintEl ? inspectHintEl.querySelector('.teardown-inspect-hint__compact') : null;
    const orbitToggleBtn = document.getElementById('teardown-orbit-toggle');
    const scrubberBtns = Array.from(document.querySelectorAll('.teardown-scrubber__btn'));
    const orbitOffset = { az: 0, el: 0 };

    const setInspectHint = (full, compact) => {
      if (inspectHintFullEl) inspectHintFullEl.textContent = full;
      if (inspectHintCompactEl) inspectHintCompactEl.textContent = compact;
    };

    const DEFAULT_HINT_TEXT = 'TAP COMPONENT TO INSPECT · 03 EXPLODED = INSIDE · T = APPLE/BAT · DRAG = ORBIT';
    const DEFAULT_HINT_COMPACT = 'TAP = INSPECT · 03 = INSIDE · T = MODE · DRAG = ORBIT';
    const FREE_ORBIT_HINT_TEXT = 'DRAG TO ORBIT · CTRL/⌘+WHEEL OR +/− TO ZOOM · ESC / DOUBLE-CLICK TO EXIT · SCROLL ↓ TO CONTINUE';
    const FREE_ORBIT_HINT_COMPACT = 'DRAG = ORBIT · +/− = ZOOM · ESC = EXIT';
    const FREE_ORBIT_HINT_TOUCH = 'DRAG ↔ TO ORBIT · PINCH TO ZOOM · SWIPE ↑↓ TO SCROLL · DOUBLE TAP TO EXIT';
    const FREE_ORBIT_HINT_TOUCH_COMPACT = 'DRAG = ORBIT · PINCH = ZOOM · SWIPE = SCROLL';

    let freeOrbitActive = false;
    let isReturningOrbit = false;
    let touchAxisLocked = false;
    let touchScrollIntent = false;
    let touchScrollStart = 0;
    const userOrbit = { az: 22, el: 18, dist: baseDist() };
    const orbitTarget = { az: 22, el: 18, dist: baseDist() };
    const orbitVelocity = { az: 0, el: 0 };

    function wrapDeg(deg) {
      return (((deg + 180) % 360) + 360) % 360 - 180;
    }

    function clampElDeg(deg) {
      return Math.max(-70, Math.min(80, deg));
    }

    function clampOrbitDist(dist) {
      return Math.max(2.6, Math.min(5.5, dist));
    }

    function setFreeOrbit(active) {
      const next = Boolean(active);
      if (next === freeOrbitActive) return;

      if (next) {
        isReturningOrbit = false;
        gsap.killTweensOf(animState);
        const startAz = animState.camAzimuthDeg + orbitOffset.az;
        const rawDist = Math.max(2.6, animState.camDist + inspectNudge.dist);
        const startDist = clampOrbitDist(rawDist);
        const curTargetY = animState.camTargetY + inspectNudge.y * 0.5;
        const curY = Math.max(0.15, animState.camElevation + orbitOffset.el + inspectNudge.y * 0.4) - curTargetY;
        const sinVal = Math.max(-0.94, Math.min(0.98, curY / rawDist));
        const startEl = clampElDeg((Math.asin(sinVal) * 180) / Math.PI);

        orbitTarget.az = startAz;
        orbitTarget.el = startEl;
        orbitTarget.dist = startDist;
        userOrbit.az = startAz;
        userOrbit.el = startEl;
        userOrbit.dist = startDist;
        orbitVelocity.az = 0;
        orbitVelocity.el = 0;

        freeOrbitActive = true;
        touchAxisLocked = false;
        touchScrollIntent = false;
        canvasEl.style.touchAction = 'none';
        const isTouchHint = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        setInspectHint(
          isTouchHint ? FREE_ORBIT_HINT_TOUCH : FREE_ORBIT_HINT_TEXT,
          isTouchHint ? FREE_ORBIT_HINT_TOUCH_COMPACT : FREE_ORBIT_HINT_COMPACT
        );
        if (inspectHintEl) inspectHintEl.classList.add('is-visible');
      } else {
        freeOrbitActive = false;
        touchAxisLocked = false;
        touchScrollIntent = false;
        canvasEl.style.touchAction = 'pan-y';
        orbitVelocity.az = 0;
        orbitVelocity.el = 0;
        setInspectHint(DEFAULT_HINT_TEXT, DEFAULT_HINT_COMPACT);
        if (inspectHintEl && !(currentScrollProgress >= 0.45 && currentScrollProgress <= 0.80 && !selectedComp)) {
          inspectHintEl.classList.remove('is-visible');
        }

        const stageGoal = stageLockedByCommand ? { ...animState } : { ...scrollState };
        const elRad = (userOrbit.el * Math.PI) / 180;
        animState.camAzimuthDeg = wrapDeg(userOrbit.az);
        animState.camElevation = Math.max(0.15, Math.sin(elRad) * userOrbit.dist + stageGoal.camTargetY);
        animState.camDist = userOrbit.dist;
        orbitOffset.az = 0;
        orbitOffset.el = 0;
        isReturningOrbit = true;
        gsap.killTweensOf(animState);
        gsap.to(animState, {
          camAzimuthDeg: stageGoal.camAzimuthDeg,
          camElevation: stageGoal.camElevation,
          camDist: stageGoal.camDist,
          camTargetX: stageGoal.camTargetX,
          camTargetY: stageGoal.camTargetY,
          duration: 0.75,
          ease: 'power3.out',
          onUpdate: () => { screenDirty = true; },
          onComplete: () => { isReturningOrbit = false; }
        });
      }

      if (orbitToggleBtn) {
        orbitToggleBtn.classList.toggle('is-active', freeOrbitActive);
        orbitToggleBtn.setAttribute('aria-pressed', String(freeOrbitActive));
      }
      if (typeof window.triggerHaptic === 'function') window.triggerHaptic('micro');
      if (window.wayneAudio) window.wayneAudio.play('click');
    }

    if (orbitToggleBtn) {
      orbitToggleBtn.addEventListener('click', () => {
        setFreeOrbit(!freeOrbitActive);
      });
    }

    function setStageLabel(text) {
      if (stageLabelEl && stageLabelEl.textContent !== text) {
        stageLabelEl.textContent = text;
      }
    }

    function syncScrubber(activeIdx) {
      scrubberBtns.forEach((btn, idx) => {
        const active = idx === activeIdx;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    }

    const stageIdList = ['rest', 'xdr', 'teardown', 'edge'];
    scrubberBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        if (stageLockedByCommand) {
          stageLockedByCommand = false;
          lastRoutedProgress = -1;
        }
        const targetProgress = parseFloat(btn.getAttribute('data-stage-progress') || '0');
        const stageTop = stageEl.getBoundingClientRect().top + window.scrollY;
        const scrollable = Math.max(1, stageEl.offsetHeight - window.innerHeight);
        const targetY = Math.round(stageTop + targetProgress * scrollable);
        gsap.to(orbitOffset, { az: 0, el: 0, duration: 0.45, ease: 'power2.out' });

        if (freeOrbitActive) {
          // While in 360° orbit, morph the model geometry (hinge, explode, screen, caliper)
          // immediately to the selected stage while preserving user's active 360° orbit camera!
          const targetStageId = stageIdList[idx] || 'rest';
          applyStage(targetStageId, { animate: true, keepOrbit: true });
          if (window.M4Router) {
            window.M4Router.navigate({ scene: 'teardown-stage', step: targetStageId }, { push: false, source: 'scrubber' });
          }
        } else {
          if (lenis && typeof lenis.scrollTo === 'function') {
            lenis.scrollTo(targetY, { duration: 0.9 });
          } else {
            window.scrollTo({ top: targetY, behavior: 'smooth' });
          }
        }
        if (typeof window.triggerHaptic === 'function') window.triggerHaptic('micro');
        if (window.wayneAudio) window.wayneAudio.play('click');
      });
    });

    tl = gsap.timeline({
      onUpdate: () => {
        if (stageLockedByCommand) return;
        if (freeOrbitActive || isReturningOrbit) {
          // In free orbit, update model geometry to match scroll progress without hijacking orbit camera
          animState.hingeDeg = scrollState.hingeDeg;
          animState.explodeFactor = scrollState.explodeFactor;
          animState.screenPower = scrollState.screenPower;
          animState.caliperOpacity = scrollState.caliperOpacity;
          return;
        }
        Object.assign(animState, scrollState);
      },
      scrollTrigger: {
        trigger: '#teardown-stage',
        start: 'top top',
        end: 'bottom bottom',
        scrub: 1.2,
        onUpdate: (self) => {
          if (inspectHintEl) {
            const showHint = !selectedComp;
            inspectHintEl.classList.toggle('is-visible', showHint);
          }
          if (stageLockedByCommand) return; // command owns the camera until a real gesture
          const p = self.progress;
          currentScrollProgress = p;
          if (p < 0.20) {
            setStageLabel('01 // STEALTH REST — SPACE BLACK');
            syncScrubber(0);
          } else if (p < 0.45) {
            setStageLabel('02 // XDR DEPLOYMENT — 110° HINGE');
            syncScrubber(1);
          } else if (p < 0.80) {
            setStageLabel('03 // M4 AIR SILICON TEARDOWN');
            syncScrubber(2);
          } else {
            setStageLabel('04 // 1.13 CM THUNDERBOLT 4 EDGE');
            syncScrubber(3);
          }
          if (self.isActive) {
            wasStageActive = true;
            if (window.M4Router && p !== lastRoutedProgress) {
              const step = stepFromProgress(p);
              if (step !== window.M4Router.route.step || window.M4Router.route.scene !== 'teardown-stage') {
                window.M4Router.navigate(
                  { scene: 'teardown-stage', step },
                  { replace: true, emitChange: false, source: 'scroll' }
                );
              }
              lastRoutedProgress = p;
            }
          } else if (wasStageActive) {
            wasStageActive = false;
            lastRoutedProgress = -1;
            if (window.M4Router && window.M4Router.route.scene === 'teardown-stage' && !selectedComp) {
              window.M4Router.navigate(
                { scene: null, step: null, section: null },
                { replace: true, emitChange: false, source: 'scroll-exit' }
              );
            }
          }
        },
        onLeave: () => {
          if (inspectHintEl) inspectHintEl.classList.remove('is-visible');
        },
        onLeaveBack: () => {
          if (inspectHintEl) inspectHintEl.classList.remove('is-visible');
        }
      }
    });

    tl.to(scrollState, { camElevation: 2.15, camTargetY: 0.15, duration: 0.20, ease: 'none' }, 0);

    tl.to(scrollState, {
      hingeDeg: 110,
      screenPower: 1,
      camAzimuthDeg: 12,
      camElevation: 2.15,
      camTargetY: 0.90,
      camDist: () => (isNarrow() ? 7.2 * 1.48 : 7.2),
      duration: 0.25,
      ease: 'power2.inOut'
    }, 0.20);

    tl.to(scrollState, {
      explodeFactor: 1,
      camAzimuthDeg: 47,
      camElevation: 2.35,
      camTargetY: 1.15,
      camDist: () => (isNarrow() ? 8.8 * 1.48 : 8.8),
      caliperOpacity: 1,
      duration: 0.35,
      ease: 'power2.inOut'
    }, 0.45);

    tl.to(scrollState, {
      caliperOpacity: 0,
      explodeFactor: 0.2,
      camAzimuthDeg: -72,
      camElevation: 0.75,
      camTargetY: 0.55,
      camDist: () => (isNarrow() ? 4.4 * 1.50 : 4.4),
      camTargetX: -0.95,
      duration: 0.10,
      ease: 'power2.inOut'
    }, 0.80);

    tl.to(scrollState, {
      explodeFactor: 0,
      hingeDeg: 0,
      screenPower: 0.15,
      camAzimuthDeg: 22,
      camElevation: 2.0,
      camTargetY: 0.10,
      camDist: () => baseDist(),
      camTargetX: 0,
      duration: 0.10,
      ease: 'power2.out'
    }, 0.90);

    // ------------------------------------------------------------------------
    // 10.5 Interactive 3D Raycast Component Inspection (20% - 90% Scroll)
    // ------------------------------------------------------------------------
    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const hitboxMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false
    });

    const inspectNudge = { x: 0, y: 0, dist: 0 };
    let hoveredComp = null;
    let selectedComp = null;
    let lockAudioCtx = null;

    function playLockInChirp() {
      const audioBtn = document.querySelector('#audio-toggle, [data-audio-toggle]');
      if (!audioBtn || audioBtn.getAttribute('aria-pressed') !== 'true') return;
      try {
        if (!lockAudioCtx) {
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) lockAudioCtx = new Ctx();
        }
        if (!lockAudioCtx) return;
        if (lockAudioCtx.state === 'suspended') lockAudioCtx.resume().catch(() => {});
        const now = lockAudioCtx.currentTime;
        const osc = lockAudioCtx.createOscillator();
        const gain = lockAudioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(1920, now + 0.09);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        osc.connect(gain);
        gain.connect(lockAudioCtx.destination);
        osc.start(now);
        osc.stop(now + 0.18);
      } catch (e) {}
    }

    const fanHighlightMat = fanBladeMat.clone();
    turbines.forEach((rotor) => {
      rotor.children.forEach((blade) => {
        blade.material = fanHighlightMat;
      });
    });

    const chassisHighlightEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(baseGeo),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 })
    );
    bottomChassisGroup.add(chassisHighlightEdge);

    const xdrHighlightEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(W - 0.12, 0.02, D - 0.14)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 })
    );
    xdrHighlightEdge.position.set(0, -0.004, D / 2 - 0.04);
    displayHingeGroup.add(xdrHighlightEdge);

    const inspectables = [];
    function addInspectable(parentGroup, size, localPos, meta) {
      const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), hitboxMat);
      hitMesh.position.set(localPos[0], localPos[1], localPos[2]);
      hitMesh.userData.inspectMeta = meta;
      parentGroup.add(hitMesh);
      inspectables.push(hitMesh);
    }

    addInspectable(logicBoardGroup, [0.75, 0.22, 0.75], [0, 0.06, -0.26], {
      id: 'm4-die',
      code: 'SYS // 01',
      title: 'APPLE M4 3NM DIE',
      specs: '10-Core CPU · 10-Core GPU · 120 GB/s Unified Bus',
      metricLabel: 'SILICON UTILIZATION',
      metricVal: '94% PEAK',
      metricPct: 94,
      nudge: { x: 0, y: -0.05, dist: -1.1 },
      setHighlight: (on) => {
        dieMat.emissiveIntensity = on ? 1.65 : 0.75;
      }
    });

    addInspectable(logicBoardGroup, [2.75, 0.22, 0.85], [0, 0.06, -0.36], {
      id: 'cad-array',
      code: 'SYS // 02',
      title: 'THERMAL / CAD ARRAY',
      specs: '0 dB Fanless Chassis · Virtual 5,400 RPM Night Override',
      metricLabel: 'CAD FLOW VELOCITY',
      metricVal: '5,400 RPM',
      metricPct: 86,
      nudge: { x: 0.4, y: -0.1, dist: -0.9 },
      setHighlight: (on) => {
        fanHighlightMat.emissive.setHex(on ? (isBatMode ? 0xff2a2a : 0x38bdf8) : 0x000000);
        fanHighlightMat.emissiveIntensity = on ? 0.9 : 0;
      }
    });

    addInspectable(displayHingeGroup, [W * 0.92, 0.14, D * 0.9], [0, 0.01, D / 2 - 0.04], {
      id: 'retina-panel',
      code: 'SYS // 03',
      title: '13.6" RETINA PANEL',
      specs: '2560×1664 · 500 Nits · 1 Billion Colors · True Tone',
      metricLabel: 'LUMINANCE OUTPUT',
      metricVal: '500 NITS',
      metricPct: 92,
      nudge: { x: 0, y: 0.55, dist: -0.8 },
      setHighlight: (on) => {
        xdrHighlightEdge.material.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
        xdrHighlightEdge.material.opacity = on ? 0.9 : 0;
      }
    });

    addInspectable(bottomChassisGroup, [W + 0.12, 0.22, D + 0.08], [0, BASE_H * 0.5, 0], {
      id: 'chassis',
      code: 'SYS // 04',
      title: '1.13 CM CHASSIS',
      specs: '2× TB4 @ 40 Gb/s · MagSafe 3 · 1.24 kg Unibody',
      metricLabel: 'BUS THROUGHPUT',
      metricVal: '40 GB/S',
      metricPct: 88,
      nudge: { x: -1.1, y: -0.35, dist: -1.2 },
      setHighlight: (on) => {
        chassisHighlightEdge.material.color.setHex(isBatMode ? 0xff2a2a : 0x38bdf8);
        chassisHighlightEdge.material.opacity = on ? 0.85 : 0;
      }
    });

    const inspectorEl = document.getElementById('component-inspector');
    const insCode = document.getElementById('inspector-code');
    const insTitle = document.getElementById('inspector-title');
    const insSpecs = document.getElementById('inspector-specs');
    const insMLabel = document.getElementById('inspector-metric-label');
    const insMVal = document.getElementById('inspector-metric-val');
    const insMFill = document.getElementById('inspector-metric-fill');
    const insClose = document.getElementById('inspector-close');

    function dismissInspector({ syncRoute = true } = {}) {
      if (selectedComp) {
        selectedComp.userData.inspectMeta.setHighlight(false);
        selectedComp = null;
      }
      if (inspectorEl) inspectorEl.setAttribute('hidden', '');
      gsap.to(inspectNudge, { x: 0, y: 0, dist: 0, duration: 0.65, ease: 'power3.out' });
      if (syncRoute && window.M4Router && window.M4Router.route.component) {
        window.M4Router.navigate({ component: null }, { replace: true, source: 'inspector' });
      }
    }

    function selectComponent(hitMesh) {
      if (selectedComp && selectedComp !== hitMesh) {
        selectedComp.userData.inspectMeta.setHighlight(false);
      }
      selectedComp = hitMesh;
      const meta = hitMesh.userData.inspectMeta;
      meta.setHighlight(true);

      if (insCode) insCode.textContent = meta.code;
      if (insTitle) insTitle.textContent = meta.title;
      if (insSpecs) insSpecs.textContent = meta.specs;
      if (insMLabel) insMLabel.textContent = meta.metricLabel;
      if (insMVal) insMVal.textContent = meta.metricVal;
      if (insMFill) insMFill.style.width = `${meta.metricPct}%`;
      if (inspectorEl) inspectorEl.removeAttribute('hidden');

      playLockInChirp();
      gsap.to(inspectNudge, {
        x: meta.nudge.x,
        y: meta.nudge.y,
        dist: meta.nudge.dist,
        duration: 0.7,
        ease: 'power3.out'
      });

      if (window.macbookBridge) {
        window.macbookBridge.pushScreenEvent(
          meta.code,
          [meta.title, ...meta.specs.split(' · '), `${meta.metricLabel}: ${meta.metricVal}`],
          isBatMode ? '#FF2A2A' : '#38BDF8'
        );
      }
    }

    function selectComponentById(id) {
      const hit = inspectables.find((m) => m.userData.inspectMeta.id === id);
      if (hit) selectComponent(hit);
      return Boolean(hit);
    }

    function applyRoute(route) {
      if (!route || route.source === 'component') return;

      if (route.component) {
        applyStage(route.step || 'teardown', { animate: route.source !== 'initial' });
        selectComponentById(route.component);
      } else {
        if (selectedComp) {
          dismissInspector({ syncRoute: false });
        }
        if (route.scene === 'teardown-stage' && route.step) {
          applyStage(route.step, { animate: route.source !== 'initial' });
        }
      }
    }

    function replayPendingInitialRoute() {
      if (!pendingInitialRoute) return;
      const route = pendingInitialRoute;
      pendingInitialRoute = null;
      if (route.scene || route.component) {
        const targetId = route.section || 'teardown-stage';
        const target = document.getElementById(targetId);
        if (target) {
          const top = targetId === 'teardown-stage'
            ? Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY))
            : null;
          if (top !== null) {
            if (lenis && typeof lenis.scrollTo === 'function') {
              lenis.scrollTo(top, { immediate: true });
            }
            window.scrollTo({ top, behavior: 'auto' });
          } else {
            target.scrollIntoView({ behavior: 'auto', block: 'start' });
          }
          ScrollTrigger.update();
        }
      }
      applyRoute(route);
    }

    if (insClose) insClose.addEventListener('click', () => dismissInspector());

    function updatePointerNDC(e) {
      const rect = canvasEl.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    let downPos = null;
    let isDraggingOrbit = false;
    let lastDragX = 0;
    let lastDragY = 0;
    const activePointers = new Map();
    let lastPinchDist = null;
    let lastTouchTapMs = 0;
    let lastTouchTapPos = null;

    canvasEl.addEventListener('pointerdown', (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        isDraggingOrbit = false;
        return;
      }
      downPos = { x: e.clientX, y: e.clientY };
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      isDraggingOrbit = true;
      if (freeOrbitActive) {
        orbitVelocity.az = 0;
        orbitVelocity.el = 0;
        if (e.pointerType === 'touch') {
          touchAxisLocked = false;
          touchScrollIntent = false;
          touchScrollStart = window.M4Lenis && typeof window.M4Lenis.scrollTo === 'function'
            ? window.M4Lenis.scroll
            : window.scrollY;
        }
      }
    });

    canvasEl.addEventListener('pointercancel', (e) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      isDraggingOrbit = false;
      downPos = null;
      touchAxisLocked = false;
      touchScrollIntent = false;
    });

    canvasEl.addEventListener('dblclick', () => {
      if (freeOrbitActive) {
        if (selectedComp) dismissInspector();
        setFreeOrbit(false);
      } else {
        gsap.to(orbitOffset, { az: 0, el: 0, duration: 0.55, ease: 'power3.out' });
      }
    });

    canvasEl.addEventListener('wheel', (e) => {
      if (!freeOrbitActive) return;
      // Plain wheel must always scroll the page so the 360 view never traps visitors.
      // Zoom is opt-in via Ctrl/Cmd + wheel (or the + / - keys handled below).
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      orbitTarget.dist = clampOrbitDist(orbitTarget.dist + e.deltaY * 0.004);
    }, { passive: false });

    canvasEl.addEventListener('keydown', (e) => {
      if (!freeOrbitActive) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        orbitTarget.az -= 10;
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        orbitTarget.az += 10;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        orbitTarget.el = clampElDeg(orbitTarget.el + 8);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        orbitTarget.el = clampElDeg(orbitTarget.el - 8);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        orbitTarget.dist = clampOrbitDist(orbitTarget.dist - 0.35);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        orbitTarget.dist = clampOrbitDist(orbitTarget.dist + 0.35);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setFreeOrbit(false);
      }
    });

    function isInspectRangeActive() {
      return (currentScrollProgress >= 0.20 && currentScrollProgress <= 0.90) ||
        (stageLockedByCommand && (animState.hingeDeg > 30 || animState.explodeFactor > 0.1));
    }

    canvasEl.addEventListener('pointerup', (e) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) lastPinchDist = null;
      isDraggingOrbit = false;
      if (!downPos) return;
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      downPos = null;
      touchAxisLocked = false;
      touchScrollIntent = false;
      if (dist >= 8) return; // Ignore drags/scrolls

      if (e.pointerType === 'touch' && freeOrbitActive) {
        const nowTap = performance.now();
        if (lastTouchTapPos && nowTap - lastTouchTapMs < 320 && Math.hypot(e.clientX - lastTouchTapPos.x, e.clientY - lastTouchTapPos.y) < 32) {
          lastTouchTapMs = 0;
          lastTouchTapPos = null;
          setFreeOrbit(false);
          return;
        }
        lastTouchTapMs = nowTap;
        lastTouchTapPos = { x: e.clientX, y: e.clientY };
      }

      if (!isInspectRangeActive()) return;

      updatePointerNDC(e);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(inspectables, false);
      if (hits.length > 0) {
        selectComponent(hits[0].object);
        if (window.M4Router) {
          const step = stageLockedByCommand
            ? (window.M4Router.route.step || 'teardown')
            : stepFromProgress(currentScrollProgress);
          window.M4Router.navigate({
            scene: 'teardown-stage',
            step,
            component: hits[0].object.userData.inspectMeta.id
          }, { push: true, source: 'component' });
        }
        if (inspectHintEl && !freeOrbitActive) inspectHintEl.classList.remove('is-visible');
      } else if (selectedComp) {
        dismissInspector();
      }
    });

    canvasEl.addEventListener('pointermove', (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (freeOrbitActive && activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (lastPinchDist !== null) {
          const deltaDist = lastPinchDist - pinchDist;
          orbitTarget.dist = clampOrbitDist(orbitTarget.dist + deltaDist * 0.015);
        }
        lastPinchDist = pinchDist;
        return;
      }

      if (isDraggingOrbit && downPos) {
        const dx = e.clientX - lastDragX;
        const dy = e.clientY - lastDragY;
        lastDragX = e.clientX;
        lastDragY = e.clientY;
        if (freeOrbitActive && e.pointerType === 'touch') {
          const totalDx = e.clientX - downPos.x;
          const totalDy = e.clientY - downPos.y;
          if (!touchAxisLocked && Math.hypot(totalDx, totalDy) > 8) {
            touchAxisLocked = true;
            touchScrollIntent = Math.abs(totalDy) > Math.abs(totalDx);
          }
          if (touchScrollIntent) {
            const target = Math.max(0, touchScrollStart - totalDy);
            if (window.M4Lenis && typeof window.M4Lenis.scrollTo === 'function') {
              window.M4Lenis.scrollTo(target, { immediate: true });
            } else {
              window.scrollTo(0, target);
            }
            return;
          }
        }
        if (freeOrbitActive) {
          const azStep = -dx * 0.42;
          const elStep = dy * 0.32;
          orbitTarget.az += azStep;
          orbitTarget.el = clampElDeg(orbitTarget.el + elStep);
          orbitVelocity.az = azStep * 0.35;
          orbitVelocity.el = elStep * 0.35;
        } else if (e.pointerType !== 'touch' || Math.abs(dx) > Math.abs(dy)) {
          orbitOffset.az = Math.max(-45, Math.min(45, orbitOffset.az - dx * 0.22));
          if (e.pointerType !== 'touch') {
            orbitOffset.el = Math.max(-0.75, Math.min(0.75, orbitOffset.el + dy * 0.008));
          }
        }
        return;
      }
      if (e.pointerType === 'touch') return;
      if (!isInspectRangeActive()) {
        if (hoveredComp) {
          if (hoveredComp !== selectedComp) hoveredComp.userData.inspectMeta.setHighlight(false);
          hoveredComp = null;
        }
        canvasEl.style.cursor = 'grab';
        return;
      }

      updatePointerNDC(e);
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(inspectables, false);
      const nextHover = hits.length > 0 ? hits[0].object : null;

      if (hoveredComp && hoveredComp !== nextHover && hoveredComp !== selectedComp) {
        hoveredComp.userData.inspectMeta.setHighlight(false);
      }
      hoveredComp = nextHover;
      if (hoveredComp) {
        hoveredComp.userData.inspectMeta.setHighlight(true);
        canvasEl.style.cursor = 'pointer';
      } else {
        canvasEl.style.cursor = freeOrbitActive ? 'grab' : 'default';
      }
    }, { passive: true });

    // ------------------------------------------------------------------------
    // 11. Resize Listener & Animation Loop (Paused Off-Screen via IntersectionObserver)
    // ------------------------------------------------------------------------
    window.addEventListener('resize', () => {
      camera.fov = isNarrow() ? 50 : 36;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      const resizeMaxDpr = isLowTier ? 1 : 1.5;
      renderer.setPixelRatio(Math.min(adaptiveDpr, window.devicePixelRatio || 1, resizeMaxDpr));
      renderer.setSize(window.innerWidth, window.innerHeight);
      ScrollTrigger.refresh();
    });

    let isStageVisible = true;
    let rafId = null;

    window.macbook3D = {
      setTurbineBoost: function (active) {
        turbineBoostOverride = Boolean(active);
        targetRpm = (isBatMode || turbineBoostOverride) ? 5400 : 1850;
      },
      setStage: applyStage,
      selectComponent: selectComponentById,
      getRendererInfo: function () {
        return {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          dpr: renderer.getPixelRatio()
        };
      },
      getCameraInfo: function () {
        const activeAz = freeOrbitActive ? userOrbit.az : (animState.camAzimuthDeg + orbitOffset.az);
        const activeDist = freeOrbitActive ? userOrbit.dist : Math.max(2.6, animState.camDist + inspectNudge.dist);
        let activeElDeg;
        if (freeOrbitActive) {
          activeElDeg = userOrbit.el;
        } else {
          const cy = Math.max(0.15, animState.camElevation + orbitOffset.el + inspectNudge.y * 0.4) - (animState.camTargetY + inspectNudge.y * 0.5);
          activeElDeg = (Math.asin(Math.max(-0.98, Math.min(0.98, cy / activeDist))) * 180) / Math.PI;
        }
        return {
          freeOrbitActive,
          azimuthDeg: Math.round(wrapDeg(activeAz) * 100) / 100,
          elevationDeg: Math.round(activeElDeg * 100) / 100,
          distance: Math.round(activeDist * 100) / 100
        };
      }
    };

    if (window.M4Router) {
      window.M4Router.on((route) => {
        // Initial emission happens before the GLB callback has populated the scene.
        // Park it, then replay it after loading completes.
        if (route.source === 'initial') {
          pendingInitialRoute = route;
          return;
        }
        applyRoute(route);
      });
    }

    ['wheel', 'touchmove'].forEach((evt) => {
      window.addEventListener(evt, () => {
        if (!stageLockedByCommand || freeOrbitActive) return;
        stageLockedByCommand = false;
        lastRoutedProgress = -1;
        ScrollTrigger.update();
        Object.assign(animState, scrollState);
        screenDirty = true;
        if (window.M4Router) {
          const activeStage = tl && tl.scrollTrigger && tl.scrollTrigger.isActive;
          window.M4Router.navigate(
            activeStage
              ? { scene: 'teardown-stage', step: stepFromProgress(currentScrollProgress) }
              : { scene: null, step: null, section: null },
            { replace: true, emitChange: false, source: 'scroll-unlock' }
          );
        }
      }, { passive: true });
    });

    // Global 3D Bridge Implementation for Live Terminal-to-3D-Screen Sync & Keycap Reaction
    bridgeImpl = {
      pushScreenEvent: function (command, lines, alertColor) {
        screenEvent = {
          command: command || 'EXEC',
          lines: Array.isArray(lines) ? lines.slice(0, 4) : [],
          alertColor: alertColor || (isBatMode ? '#FF2A2A' : '#38BDF8'),
          expiresAt: performance.now() + 8000
        };
        drawXdrRadar(Math.max(animState.screenPower, 0.1), performance.now());
        screenDirty = true;
      },
      pulseKeys: function (count) {
        if (keycapStates.length === 0) return;
        const n = Math.min(keycapStates.length, Math.max(1, Number(count) || 1));
        const glowHex = isBatMode ? 0xff2a2a : 0x38bdf8;
        const expiry = performance.now() + 180;
        for (let i = 0; i < n; i++) {
          const idx = Math.floor(Math.random() * keycapStates.length);
          const k = keycapStates[idx];
          k.mat.emissive.setHex(glowHex);
          k.mat.emissiveIntensity = 1.45;
          k.expiresAt = expiry;
        }
      },
      getState: function () {
        return {
          glbLoaded,
          fallbackActive: !glbLoaded,
          hingeDeg: Math.round(animState.hingeDeg * 100) / 100,
          explodeFactor: Math.round(animState.explodeFactor * 1000) / 1000,
          wireframe: isBatMode,
          turbineRpm: Math.round(currentRpm),
          mode: isBatMode ? 'batcomputer' : 'apple'
        };
      }
    };

    // Replay any early queued events
    while (queuedScreenEvents.length > 0) {
      const ev = queuedScreenEvents.shift();
      bridgeImpl.pushScreenEvent(ev.command, ev.lines, ev.alertColor);
    }

    let lastAnimateMs = performance.now();

    function animate() {
      if (!isStageVisible) {
        rafId = null;
        return;
      }
      const nowMs = performance.now();
      const dt = Math.min(0.12, Math.max(0.008, (nowMs - lastAnimateMs) / 1000));
      lastAnimateMs = nowMs;
      governDpr(dt);

      const rpmAlpha = 1 - Math.pow(0.02, dt);
      currentRpm += (targetRpm - currentRpm) * rpmAlpha;
      if (Math.abs(targetRpm - currentRpm) < 1) currentRpm = targetRpm;
      const turbineStep = (currentRpm / 1850) * 0.14 * (dt * 60);

      turbines.forEach((rotor, idx) => {
        rotor.rotation.y += idx === 0 ? turbineStep : -turbineStep;
      });

      // Decay keycap reaction backlights
      for (let i = 0; i < keycapStates.length; i++) {
        const k = keycapStates[i];
        if (k.expiresAt > 0 && nowMs >= k.expiresAt) {
          k.mat.emissiveIntensity += (0 - k.mat.emissiveIntensity) * 0.28;
          if (k.mat.emissiveIntensity < 0.02) {
            k.mat.emissiveIntensity = 0;
            k.mat.emissive.setHex(0x000000);
            k.expiresAt = 0;
          }
        }
      }

      if (!isUserScrolling && animState.screenPower > 0.05 && animState.hingeDeg > 15) {
        radarAngle += 0.035;
        const screenStepMs = isNarrow() ? 150 : 75;
        if (!isDraggingOrbit && (nowMs - lastScreenDrawMs) >= screenStepMs) {
          drawXdrRadar(animState.screenPower, nowMs);
          lastScreenDrawMs = nowMs;
        }
      } else if (screenDirty && !isUserScrolling) {
        drawXdrRadar(0, nowMs);
        lastScreenDrawMs = nowMs;
      }
      screenMat.opacity = 0.06 + animState.screenPower * 0.94;
      glbScreenMat.emissiveIntensity = 0.08 + animState.screenPower * 0.92;

      const ex = animState.explodeFactor;
      bottomChassisGroup.position.y = -0.68 * ex;
      logicBoardGroup.position.y = -0.10 * ex;
      logicBoardGroup.visible = !glbLoaded || ex > 0.12;
      keyboardDeckGroup.position.y = 0.38 * ex;
      displayHingeGroup.position.y = BASE_H + 0.65 * ex;
      displayHingeGroup.rotation.x = -(animState.hingeDeg * Math.PI) / 180;

      if (glbLoaded) {
        if (glbLidPivot) {
          glbLidPivot.rotation.x = glbRestOpenRad - (animState.hingeDeg * Math.PI) / 180;
          glbLidPivot.position.y = glbBaseLidPivotY + 0.65 * ex * glbLocalPerWorld;
        }
        if (glbNode19) {
          glbNode19.position.y = glbBaseChassisY - 0.68 * ex * glbLocalPerWorld;
        }
      }

      caliperMaterials.forEach((m) => {
        m.opacity = animState.caliperOpacity;
      });

      // Animate crystalline shards around M4 silicon core during teardown
      if (!effectsReduced && shardGroup.visible && shardMeshes && shardMeshes.length > 0) {
        shardMeshes.forEach((shard) => {
          shard.rotation.x += shard.userData.rotSpeedX;
          shard.rotation.y += shard.userData.rotSpeedY;
          shard.position.set(
            shard.userData.baseX * (1 + ex * 1.5),
            shard.userData.baseY - ex * 0.08,
            shard.userData.baseZ * (1 + ex * 1.5)
          );
        });
      }

      if (!effectsReduced && ashParticles && ashParticles.visible) {
        cursorVel.x += (targetCursorVel.x - cursorVel.x) * 0.08;
        cursorVel.y += (targetCursorVel.y - cursorVel.y) * 0.08;
        targetCursorVel.x *= 0.93;
        targetCursorVel.y *= 0.93;

        // Smooth GPU transform update with zero CPU vertex buffer mutations
        ashParticles.rotation.y += 0.0006 + cursorVel.x * 0.0008;
        ashParticles.position.x = cursorVel.x * 0.12;
        ashParticles.position.y = Math.sin(performance.now() * 0.0005) * 0.06 - cursorVel.y * 0.08;
      }

      const targetX = animState.camTargetX + inspectNudge.x;
      const targetY = animState.camTargetY + inspectNudge.y * 0.5;
      if (freeOrbitActive) {
        if (!isDraggingOrbit) {
          orbitTarget.az += orbitVelocity.az;
          orbitTarget.el = clampElDeg(orbitTarget.el + orbitVelocity.el);
          orbitVelocity.az *= 0.90;
          orbitVelocity.el *= 0.90;
          if (Math.abs(orbitVelocity.az) < 0.01) orbitVelocity.az = 0;
          if (Math.abs(orbitVelocity.el) < 0.01) orbitVelocity.el = 0;
        }
        const dampAlpha = 1 - Math.pow(0.001, dt);
        userOrbit.az += (orbitTarget.az - userOrbit.az) * dampAlpha;
        userOrbit.el += (orbitTarget.el - userOrbit.el) * dampAlpha;
        userOrbit.dist += (orbitTarget.dist - userOrbit.dist) * dampAlpha;

        const rad = (userOrbit.az * Math.PI) / 180;
        const elRad = (userOrbit.el * Math.PI) / 180;
        const horizDist = Math.cos(elRad) * userOrbit.dist;
        const elevation = Math.sin(elRad) * userOrbit.dist;
        camera.position.set(
          targetX + Math.sin(rad) * horizDist,
          elevation + targetY,
          Math.cos(rad) * horizDist
        );
        camera.lookAt(animState.camTargetX + inspectNudge.x * 0.65, targetY, 0);
      } else {
        const rad = ((animState.camAzimuthDeg + orbitOffset.az) * Math.PI) / 180;
        const effectiveDist = Math.max(2.6, animState.camDist + inspectNudge.dist);
        camera.position.set(
          targetX + Math.sin(rad) * effectiveDist,
          Math.max(0.15, animState.camElevation + orbitOffset.el + inspectNudge.y * 0.4),
          Math.cos(rad) * effectiveDist
        );
        camera.lookAt(animState.camTargetX + inspectNudge.x * 0.65, targetY, 0);
      }

      // Update Floating Component Inspector Projected Screen Position
      if (selectedComp && inspectorEl && !inspectorEl.hasAttribute('hidden')) {
        const worldPos = new THREE.Vector3();
        selectedComp.getWorldPosition(worldPos);
        worldPos.project(camera);

        const rect = canvasEl.getBoundingClientRect();
        const rawX = (worldPos.x * 0.5 + 0.5) * rect.width;
        const rawY = (-worldPos.y * 0.5 + 0.5) * rect.height;

        const pad = 16;
        const bottomHudSafe = 150;
        const cardW = inspectorEl.offsetWidth || 280;
        const cardH = inspectorEl.offsetHeight || 150;
        const clampedX = Math.max(pad, Math.min(rect.width - cardW - pad, rawX + 18));
        const clampedY = Math.max(pad + 60, Math.min(Math.max(pad + 60, rect.height - cardH - bottomHudSafe), rawY - cardH * 0.5));
        inspectorEl.style.transform = `translate3d(${Math.round(clampedX)}px, ${Math.round(clampedY)}px, 0)`;
      }

      // Force texture upload inside active render loop right before renderer.render() (never during scroll)
      if (screenDirty && !isUserScrolling) {
        if (glbLoaded && glbXdrTexture) {
          glbXdrTexture.needsUpdate = true;
        } else if (xdrTexture) {
          xdrTexture.needsUpdate = true;
        }
        screenDirty = false;
      }

      renderer.render(scene, camera);
      if (isStageVisible) {
        rafId = requestAnimationFrame(animate);
      } else {
        rafId = null;
      }
    }

    if ('IntersectionObserver' in window) {
      const observeTarget = stageEl.querySelector('.teardown-sticky') || stageEl;
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            isStageVisible = entry.isIntersecting;
            if (isStageVisible && !rafId) {
              animate();
            } else if (!isStageVisible && rafId) {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
          });
        },
        { threshold: 0.2, rootMargin: '260px 0px' }
      );
      io.observe(observeTarget);
      renderer.render(scene, camera);
    } else {
      animate();
    }

    if (document.readyState === 'complete') {
      ScrollTrigger.refresh();
    } else {
      window.addEventListener('load', () => {
        ScrollTrigger.refresh();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
