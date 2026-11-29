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

  // Theme/view palette shared by the whole 3D stage. Apple Mode uses
  // Apple Blue #0071E3; Bat Mode keeps signal red #FF2A2A.
  const APPLE_BLUE = 0x0071e3;
  const BAT_RED = 0xff2a2a;
  let isBatMode = document.documentElement.getAttribute('data-theme') === 'batcomputer';
  let isSkeletonView = document.documentElement.getAttribute('data-view') === 'skeleton';
  let stageLabelEl = null;
  let currentStageLabelBase = '01 // STEALTH REST — SPACE BLACK';

  const accentHex = () => (isBatMode ? BAT_RED : APPLE_BLUE);
  const accentCss = () => (isBatMode ? '#FF2A2A' : '#0071E3');
  const accentRgba = (alpha) =>
    isBatMode ? `rgba(255,42,42,${alpha})` : `rgba(0,113,227,${alpha})`;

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
      if (isNarrow() || document.documentElement.dataset.perf === 'low') return 'low';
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
        shardGroup.visible = false;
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

    const rimLight = new THREE.DirectionalLight(APPLE_BLUE, 2.4);
    rimLight.position.set(-4.5, 5.0, -4.5);
    scene.add(rimLight);

    const batUnderglow = new THREE.PointLight(0xff2a2a, 0, 9, 1.4);
    batUnderglow.position.set(0, -1.65, 0.45);
    scene.add(batUnderglow);

    const appleWrapFill = new THREE.DirectionalLight(0xcbd5e1, 0.55);
    appleWrapFill.position.set(-4, 3.2, -5);
    scene.add(appleWrapFill);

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
      color: APPLE_BLUE,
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
      color: APPLE_BLUE,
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
      emissive: APPLE_BLUE,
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

    const glbEmblemMat = new THREE.MeshPhysicalMaterial({
      color: 0x05070a,
      metalness: 0.22,
      roughness: 0.14,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0
    });
    // ------------------------------------------------------------------------
    // Batcomputer finish: brushed tactical gunmetal chassis + obsidian black
    // faceted Bat-emblem + glowing red optical core revealed on explode.
    // Apple Mode restores every captured material color exactly.
    // ------------------------------------------------------------------------
    const BAT_CHASSIS_GUNMETAL = 0x525c6b;
    const BAT_DECK_DARK = 0x1a1f28;
    const originalColors = new WeakMap();

    function stashMaterialColor(mat) {
      if (!mat || !mat.color || originalColors.has(mat)) return;
      originalColors.set(mat, mat.color.clone());
    }

    function paintMaterialBat(mat, hex) {
      if (!mat || !mat.color) return;
      stashMaterialColor(mat);
      mat.color.setHex(hex);
    }

    function restoreMaterialColor(mat) {
      const original = mat && originalColors.get(mat);
      if (original) mat.color.copy(original);
    }

    function createBatDecalTexture() {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 512;
      const ctx = c.getContext('2d');
      const path = new Path2D(
        'M60 19L62.5 19L64.8 9L66.8 21.5L79.5 15.5L76.5 8L95 18.5L114 34L92 27.5L80.5 40L75.5 36.5L68.5 45L60 56L51.5 45L44.5 36.5L39.5 40L28 27.5L6 34L25 18.5L43.5 8L40.5 15.5L53.2 21.5L55.2 9L57.5 19ZM68 26.5L88.5 22L75 31.5ZM52 26.5L45 31.5L31.5 22Z'
      );
      ctx.save();
      ctx.scale(1024 / 120, 512 / 60);
      // Subtle drop shadow for crisp separation against gunmetal lid
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 2.4;
      ctx.fillStyle = '#07090d';
      ctx.fill(path, 'evenodd');
      ctx.shadowBlur = 0;
      // Metallic bevel rim + geometric facet highlight
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.stroke(path);
      ctx.beginPath();
      ctx.moveTo(60, 19);
      ctx.lineTo(60, 54);
      ctx.moveTo(60, 32);
      ctx.lineTo(79.5, 15.5);
      ctx.moveTo(60, 32);
      ctx.lineTo(40.5, 15.5);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
      ctx.lineWidth = 0.55;
      ctx.stroke();
      ctx.restore();
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }

    function createOpticalCoreTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');
      const cx = 256;
      const cy = 256;

      const glow = ctx.createRadialGradient(cx, cy, 12, cx, cy, 236);
      glow.addColorStop(0, 'rgba(255, 225, 225, 1)');
      glow.addColorStop(0.18, 'rgba(255, 58, 58, 0.96)');
      glow.addColorStop(0.48, 'rgba(255, 24, 24, 0.52)');
      glow.addColorStop(0.78, 'rgba(180, 10, 10, 0.14)');
      glow.addColorStop(1, 'rgba(255, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 512, 512);

      // Optical aperture rings
      ctx.strokeStyle = 'rgba(255, 120, 120, 0.9)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 86, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 42, 42, 0.72)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 12]);
      ctx.beginPath();
      ctx.arc(cx, cy, 134, 0, Math.PI * 2);
      ctx.stroke();

      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    }

    const batDecalTexture = createBatDecalTexture();
    const opticalCoreTexture = createOpticalCoreTexture();
    const batDecalMat = new THREE.MeshBasicMaterial({
      map: batDecalTexture,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false
    });

    // Apple mark, drawn once as a crisp badge. The GLB's emblem mesh renders
    // as a smeared blob, so both modes use flat decals laid on the lid face.
    function createAppleDecalTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');
      const apple = new Path2D(
        'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701'
      );
      ctx.translate(256, 256);
      ctx.scale(15.4, 15.4);
      ctx.translate(-12, -12);
      ctx.fillStyle = '#05070a';
      ctx.fill(apple);
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
      return tex;
    }

    const appleDecalTexture = createAppleDecalTexture();
    let lidLogoApple = null;
    let lidLogoBat = null;
    let batOpticalCore = null;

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

    // Lays a flat mark on the display lid's outer face, in the lid's own
    // coordinate space, so it stays glued to the shell through the hinge,
    // the explode animation and orbit instead of drifting across the model.
    function createLidLogoDecal(lidNode, texture, widthRatio, aspect, emblemNode) {
      if (!lidNode || !texture) return null;
      lidNode.updateMatrixWorld(true);
      const box = computeObjectLocalBox(lidNode);
      if (!isFinite(box.min.x) || !isFinite(box.max.x)) return null;

      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const dims = [size.x, size.y, size.z];
      const normalIdx = dims.indexOf(Math.min(dims[0], dims[1], dims[2]));
      const axes = [
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1)
      ];
      const normal = axes[normalIdx].clone();

      // The badge sits on the lid's back, so it tells us which of the two
      // faces to lay the mark on — and where the shell's own logo cutout is,
      // so the new mark lands on top of it instead of beside it.
      let anchor = center.clone();
      if (emblemNode) {
        const emblemCenterWorld = new THREE.Box3().setFromObject(emblemNode).getCenter(new THREE.Vector3());
        const emblemCenter = lidNode.worldToLocal(emblemCenterWorld.clone());
        if (emblemCenter.clone().sub(center).dot(normal) < 0) normal.negate();
        anchor = emblemCenter;
      }

      const up = new THREE.Vector3();
      if (glbLidPivot) {
        // Match the Apple logo's exact orientation (ears toward front lip when closed,
        // upright to viewers behind the display when open).
        const hingeWorld = glbLidPivot.getWorldPosition(new THREE.Vector3());
        const hingeLocal = lidNode.worldToLocal(hingeWorld.clone());
        up.copy(anchor).sub(hingeLocal);
      }
      up.addScaledVector(normal, -up.dot(normal));
      if (up.lengthSq() < 1e-6) {
        const others = [0, 1, 2].filter((i) => i !== normalIdx);
        const depthIdx = dims[others[0]] <= dims[others[1]] ? others[0] : others[1];
        up.copy(axes[depthIdx]);
        up.addScaledVector(normal, -up.dot(normal));
      }
      up.normalize();

      // right x up = normal keeps the texture unmirrored on the outer face.
      const right = new THREE.Vector3().crossVectors(up, normal).normalize();
      up.crossVectors(normal, right).normalize();

      const faceAxes = [0, 1, 2].filter((i) => i !== normalIdx);
      const lidWidth = Math.max(dims[faceAxes[0]], dims[faceAxes[1]]);
      const width = Math.max(0.05, lidWidth * widthRatio);
      const height = width / aspect;

      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6
      });
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
      decal.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
      const baseOffset = Math.max(0.002, width * 0.003);
      decal.position
        .copy(anchor)
        .addScaledVector(normal, baseOffset);
      decal.renderOrder = 3;
      decal.userData.lidLogoDecal = true;
      decal.userData.basePos = decal.position.clone();
      decal.userData.normal = normal.clone();
      decal.userData.width = width;
      decal.userData.baseOffset = baseOffset;
      decal.visible = false;
      lidNode.add(decal);
      return decal;
    }

    function createEmblemBatDecal(meshNode, material) {
      if (!meshNode || !meshNode.geometry || !meshNode.geometry.attributes || !meshNode.geometry.attributes.position) return null;
      const geometry = meshNode.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());

      // The emblem geometry is a shallow extruded badge: its thinnest axis is
      // the face normal, its tallest axis is "up". Build the bat quad directly
      // in that local space, then copy the emblem's local matrix so it tracks
      // the lid hinge exactly instead of guessing parent-space offsets.
      const dims = [size.x, size.y, size.z];
      const normalIdx = dims.indexOf(Math.min(dims[0], dims[1], dims[2]));
      const otherAxes = [0, 1, 2].filter((i) => i !== normalIdx);
      const upIdx = dims[otherAxes[0]] >= dims[otherAxes[1]] ? otherAxes[0] : otherAxes[1];
      const widthIdx = otherAxes.find((i) => i !== upIdx);
      const unitAxes = [
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1)
      ];
      const normal = unitAxes[normalIdx].clone();
      const up = unitAxes[upIdx].clone();

      meshNode.updateMatrix();
      const shellBox = computeObjectLocalBox(meshNode.parent || meshNode);
      const shellCenter = shellBox.getCenter(new THREE.Vector3());
      const emblemCenterParent = center.clone().applyMatrix4(meshNode.matrix);
      const normalParent = normal.clone().transformDirection(meshNode.matrix);
      const outward = emblemCenterParent.clone().sub(shellCenter);
      if (outward.dot(normalParent) < 0) normal.negate();

      // Re-derive the horizontal axis after any normal flip so the bat stays
      // upright and unskewed on whichever side of the lid faces outward.
      const right = new THREE.Vector3().crossVectors(up, normal).normalize();
      up.crossVectors(normal, right).normalize();

      const width = Math.max(0.01, dims[widthIdx] * 1.04);
      const height = Math.max(0.01, Math.min(dims[upIdx] * 0.62, width * 0.56));
      const push = Math.max(0.003, Math.max(dims[0], dims[1], dims[2]) * 0.014);

      // Sit on the badge's outer face, not its midpoint, or the lid occludes it.
      const faceCoord = normal.x > 0 ? box.max.x
        : normal.y > 0 ? box.max.y
        : normal.z > 0 ? box.max.z
        : normal.x < 0 ? box.min.x
        : normal.y < 0 ? box.min.y
        : box.min.z;
      const faceOffset = faceCoord - center.dot(normal) + push;

      const positions = [];
      const uvs = [];
      const corners = [
        [-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]
      ];
      corners.forEach(([sx, sy, u, v]) => {
        const p = center.clone()
          .addScaledVector(right, sx * width / 2)
          .addScaledVector(up, sy * height / 2)
          .addScaledVector(normal, faceOffset);
        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      geo.computeVertexNormals();

      const decal = new THREE.Mesh(geo, material);
      decal.matrixAutoUpdate = false;
      decal.matrix.copy(meshNode.matrix);
      decal.renderOrder = 4;
      decal.visible = false;
      return decal;
    }

    let screenEvent = null;
    let screenDirty = true;
    let lastScreenDrawMs = 0;

    // Static radar furniture (grid, rings, labels) is drawn once per theme and
    // blitted every frame, so the sweep stays smooth while scrolling instead
    // of rebuilding dozens of strokes on the way into the stage.
    let radarBackdrop = null;
    let radarBackdropKey = '';

    function buildRadarBackdrop() {
      const key = `${isBatMode ? 'bat' : 'apple'}:${xdrCanvas.width}x${xdrCanvas.height}`;
      if (radarBackdrop && radarBackdropKey === key) return radarBackdrop;

      const w = xdrCanvas.width;
      const h = xdrCanvas.height;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      const primary = accentCss();
      const secondary = accentRgba(0.22);

      ctx.fillStyle = isBatMode ? '#090103' : '#f6f8fb';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = secondary;
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const cx = w * 0.5;
      const cy = h * 0.5;
      const radius = 92;
      [0.35, 0.68, 1.0].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * r, 0, Math.PI * 2);
        ctx.strokeStyle = secondary;
        ctx.stroke();
      });

      ctx.fillStyle = primary;
      ctx.font = 'bold 12px monospace';
      ctx.fillText(isBatMode ? 'WAYNETECH // BATCOMPUTER OS' : 'MACBOOK AIR // APPLE M4', 18, 26);

      ctx.fillStyle = isBatMode ? 'rgba(241, 245, 249, 0.85)' : 'rgba(13, 15, 18, 0.72)';
      ctx.font = '11px monospace';
      ctx.fillText('10-CORE CPU  |  10-CORE GPU  |  120 GB/S', 18, h - 26);
      ctx.fillText('GOTHAM SECTOR 04', w - 135, 26);

      radarBackdrop = c;
      radarBackdropKey = key;
      return c;
    }

    function drawXdrRadar(power, nowMs) {
      const w = xdrCanvas.width;
      const h = xdrCanvas.height;
      xdrCtx.fillStyle = isBatMode ? '#090103' : '#f6f8fb';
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
          const color = screenEvent.alertColor || accentCss();
          const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.008);

          xdrCtx.save();
          xdrCtx.globalAlpha = fadeAlpha;

          // Subtle grid
          xdrCtx.strokeStyle = accentRgba(0.14);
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

          xdrCtx.fillStyle = isBatMode ? 'rgba(255,255,255,0.2)' : 'rgba(13,15,18,0.12)';
          xdrCtx.fillRect(26, 56, w - 52, 1);

          // Up to 4 crisp monospace lines
          xdrCtx.fillStyle = isBatMode ? '#F8FAFC' : '#0d0f12';
          xdrCtx.font = '14px monospace';
          (screenEvent.lines || []).slice(0, 4).forEach((line, i) => {
            xdrCtx.fillText(String(line).slice(0, 48), 26, 94 + i * 36);
          });

          // Footer status
          xdrCtx.fillStyle = color;
          xdrCtx.font = '11px monospace';
          xdrCtx.fillText(
            isBatMode ? 'WAYNE OS // LIVE XDR TELEMETRY SYNC' : 'MACBOOK AIR // LIVE XDR TELEMETRY',
            26,
            h - 26
          );
          xdrCtx.restore();

          screenDirty = true;
          return;
        }

        const primary = accentCss();
        const cx = w * 0.5;
        const cy = h * 0.50;
        const radius = 92;

        xdrCtx.drawImage(buildRadarBackdrop(), 0, 0);

        xdrCtx.save();
        xdrCtx.translate(cx, cy);
        xdrCtx.rotate(radarAngle);
        const grad = xdrCtx.createRadialGradient(0, 0, 4, 0, 0, radius);
        grad.addColorStop(0, accentRgba(0.55));
        grad.addColorStop(1, accentRgba(0));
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

    // --- GROUP 2: Precision Fanless M4 Air Logic Board & Passive Thermal Architecture ---
    const logicBoardGroup = new THREE.Group();
    const boardMat = new THREE.MeshStandardMaterial({
      color: 0x0c1017,
      metalness: 0.28,
      roughness: 0.62
    });
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      metalness: 0.78,
      roughness: 0.28
    });
    const memPackageMat = new THREE.MeshStandardMaterial({
      color: 0x10141c,
      metalness: 0.45,
      roughness: 0.42
    });

    // Rounded dark matte logic board PCB
    const pcbGeo = createRoundedBoxGeometry(W * 0.78, 0.020, D * 0.44, 0.055);
    const pcbMesh = new THREE.Mesh(pcbGeo, boardMat);
    pcbMesh.position.set(0, 0.020, -0.24);
    logicBoardGroup.add(pcbMesh);

    // Clean 90-degree orthogonal micro-bus traces
    const tracePts = [];
    [-0.36, -0.18, 0.18, 0.36].forEach((zOff) => {
      tracePts.push(new THREE.Vector3(-1.05, 0.042, -0.24 + zOff * 0.55));
      tracePts.push(new THREE.Vector3(-0.34, 0.042, -0.24 + zOff * 0.55));
      tracePts.push(new THREE.Vector3(0.34, 0.042, -0.24 + zOff * 0.55));
      tracePts.push(new THREE.Vector3(1.05, 0.042, -0.24 + zOff * 0.55));
    });
    [-0.65, 0.65].forEach((xOff) => {
      tracePts.push(new THREE.Vector3(xOff, 0.042, -0.58));
      tracePts.push(new THREE.Vector3(xOff, 0.042, 0.08));
    });
    traceMat.opacity = 0.38;
    logicBoardGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tracePts), traceMat));

    // Etched M4 Silicon Die Top Texture
    function createM4DieTexture() {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#131822';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, 236, 236);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 68px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('M4', 128, 120);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = '500 18px monospace';
      ctx.fillText('3NM · 10C / 10C', 128, 182);
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.anisotropy = 4;
      return tex;
    }

    // Rounded Ceramic Package Substrate + Brushed Apple M4 Silicon Die
    const dieSubstrate = new THREE.Mesh(createRoundedBoxGeometry(0.54, 0.018, 0.54, 0.03), memPackageMat);
    dieSubstrate.position.set(0, 0.036, -0.24);
    logicBoardGroup.add(dieSubstrate);

    const dieCoreGeo = createRoundedBoxGeometry(0.36, 0.022, 0.36, 0.025);
    const dieCore = new THREE.Mesh(dieCoreGeo, dieMat);
    dieCore.position.set(0, 0.048, -0.24);
    logicBoardGroup.add(dieCore);

    const dieLabelPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.31, 0.31),
      new THREE.MeshBasicMaterial({ map: createM4DieTexture(), transparent: true })
    );
    dieLabelPlane.rotation.x = -Math.PI / 2;
    dieLabelPlane.position.set(0, 0.080, -0.24);
    logicBoardGroup.add(dieLabelPlane);

    // 2x Unified Memory (LPDDR5X) Chips flanking the M4 Die
    [-0.38, 0.38].forEach((xPos) => {
      const ramChip = new THREE.Mesh(createRoundedBoxGeometry(0.14, 0.016, 0.34, 0.015), memPackageMat);
      ramChip.position.set(xPos, 0.038, -0.24);
      logicBoardGroup.add(ramChip);
    });

    // Symmetric Brushed Titanium EMI Shields (NAND Flash, PMIC, Thunderbolt Controllers)
    [[-0.84, -0.24, 0.44, 0.38], [0.84, -0.24, 0.44, 0.38], [-0.46, -0.54, 0.36, 0.14], [0.46, -0.54, 0.36, 0.14]].forEach(([sx, sz, sw, sd]) => {
      const shield = new THREE.Mesh(createRoundedBoxGeometry(sw, 0.018, sd, 0.02), shieldMat);
      shield.position.set(sx, 0.036, sz);
      logicBoardGroup.add(shield);
    });

    // Passive Graphite-Copper Fanless Thermal Spreader Bar (0 dB Air Architecture)
    const heatSpreader = new THREE.Mesh(createRoundedBoxGeometry(W * 0.56, 0.010, 0.12, 0.02), copperMat);
    heatSpreader.position.set(0, 0.042, -0.56);
    logicBoardGroup.add(heatSpreader);

    const sigPts = [
      new THREE.Vector3(-0.84, 0.058, -0.24), new THREE.Vector3(0.84, 0.058, -0.24),
      new THREE.Vector3(0, 0.058, -0.56), new THREE.Vector3(0, 0.058, 0.06)
    ];
    signalPathMat.opacity = 0.55;
    logicBoardGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sigPts), signalPathMat));

    // Kept empty & hidden (no floating low-poly shards or fan spokes on fanless Air)
    const shardGroup = new THREE.Group();
    shardGroup.visible = false;
    const shardShaderMat = null;
    const shardEdgeMat = null;
    const shardMeshes = [];
    const turbines = [];
    logicBoardGroup.add(shardGroup);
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
    proceduralShellMeshes.push(procBatDecal);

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
    let glbLidShellMat = null;
    let glbBatDecal = null;
    const glbKeycapMats = new Set();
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

          // Capture the outer aluminum lid shell material from node4 (brightest
          // non-black large mesh, avoiding the dark inner display bezel) so we
          // can seamlessly plug the Apple cutout hole in Batcomputer mode.
          if (node4) {
            let bestScore = -1;
            node4.traverse((child) => {
              if (!child.isMesh || !child.material) return;
              if (mesh3Node && (child === mesh3Node || mesh3Node.children.includes(child))) return;
              if (mesh6Node && (child === mesh6Node || mesh6Node.children.includes(child))) return;
              const mat = Array.isArray(child.material) ? child.material[0] : child.material;
              const lum = mat && mat.color ? (mat.color.r + mat.color.g + mat.color.b) / 3 : 0;
              if (lum < 0.15) return; // skip black display bezel / backing plates
              if (child.geometry) {
                if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
                const s = child.geometry.boundingBox.getSize(new THREE.Vector3());
                const area = s.x * s.y + s.y * s.z + s.x * s.z;
                const score = area * (0.5 + lum);
                if (score > bestScore) {
                  bestScore = score;
                  glbLidShellMat = mat;
                }
              }
            });
          }

          // Keep Mesh 3 (tBrMEMQZUdVwByI) visible ALWAYS so the Apple-shaped
          // cutout hole in the lid never reveals the keyboard underneath.
          if (mesh3Node) {
            mesh3Node.traverse((child) => {
              if (child.isMesh) {
                child.material = glbEmblemMat;
              }
            });
            mesh3Node.visible = true;
          }

          // Register Node 38 (nhleesIgxkWxxju) keycaps for pulseKeys()
          const keycapMeshSet = new Set();
          if (node38) {
            node38.traverse((child) => {
              if (child.isMesh && child.material) {
                keycapMeshSet.add(child);
                const clonedMat = child.material.clone();
                if (typeof clonedMat.roughness === 'number') clonedMat.roughness = 0.62;
                clonedMat.needsUpdate = true;
                child.material = clonedMat;
                glbKeycapMats.add(clonedMat);
                keycapStates.push({ mat: clonedMat, expiresAt: 0 });
              }
            });
          }

          // Register GLB materials for wireframe toggle & smooth out noisy
          // bump/normal/roughness maps so the aluminum unibody reads sleek.
          glbScene.traverse((child) => {
            if (!child.isMesh || !child.material) return;
            if (mesh6Node && (child === mesh6Node || mesh6Node.children.includes(child))) return;
            const isKeycap = keycapMeshSet.has(child);
            const isEmblem = mesh3Node && (child === mesh3Node || mesh3Node.children.includes(child));
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((m) => {
              if (!isKeycap && !isEmblem) {
                if (m.normalMap) m.normalMap = null;
                if (m.bumpMap) m.bumpMap = null;
                if (m.roughnessMap) m.roughnessMap = null;
                if (typeof m.roughness === 'number') m.roughness = 0.26;
                if (typeof m.metalness === 'number') m.metalness = Math.max(m.metalness, 0.72);
                m.needsUpdate = true;
              }
              if (!wireframeMeshes.includes(m)) {
                wireframeMeshes.push(m);
              }
            });
          });

          laptopRoot.add(glbHolder);
          glbLoaded = true;
          proceduralShellMeshes.forEach((m) => { m.visible = false; });

          // Both lid marks are placed after the wireframe scan so they are
          // never tinted or flattened into the skeleton view.
          if (node4) {
            lidLogoApple = createLidLogoDecal(node4, appleDecalTexture, 0.15, 1, mesh3Node);
            batOpticalCore = createLidLogoDecal(node4, opticalCoreTexture, 0.16, 1, mesh3Node);
            lidLogoBat = createLidLogoDecal(node4, batDecalTexture, 0.25, 2, mesh3Node);
            if (batOpticalCore) {
              batOpticalCore.renderOrder = 2;
              batOpticalCore.position
                .copy(batOpticalCore.userData.basePos)
                .addScaledVector(batOpticalCore.userData.normal, -0.002);
              batOpticalCore.userData.show = isBatMode;
            }
            if (lidLogoApple) lidLogoApple.userData.show = !isBatMode;
            if (lidLogoBat) {
              lidLogoBat.renderOrder = 4;
              lidLogoBat.userData.show = isBatMode;
            }
          }
          applyVisualState();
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
      lineMat.userData.themeAccent = hexColor !== BAT_RED;
      caliperMaterials.push(lineMat);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([startVec, endVec]);
      calipersGroup.add(new THREE.Line(lineGeo, lineMat));

      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(5, 7, 10, 0.88)';
      ctx.strokeStyle = hexColor === 0xff2a2a ? '#FF2A2A' : '#0071E3';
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

    createCaliper('1.13 CM UNIBODY', new THREE.Vector3(-1.78, -0.7, 0.4), new THREE.Vector3(-2.55, -0.65, 0.4), APPLE_BLUE);
    createCaliper('10-CORE GPU', new THREE.Vector3(0, -0.1, -0.26), new THREE.Vector3(2.2, 0.05, -0.26), 0xff2a2a);
    createCaliper('120 GB/S BUS', new THREE.Vector3(-0.3, -0.1, 0.1), new THREE.Vector3(-2.35, 0.15, 0.1), APPLE_BLUE);
    createCaliper('FANLESS STEALTH', new THREE.Vector3(0.96, -0.1, -0.36), new THREE.Vector3(2.25, -0.45, -0.36), APPLE_BLUE);

    laptopRoot.add(calipersGroup);

    // ------------------------------------------------------------------------
    // 7. Atmospheric Particle Field (Desktop High-Tier Only for Mobile FPS)
    // ------------------------------------------------------------------------
    const pMat = new THREE.PointsMaterial({
      color: accentHex(),
      size: 0.024,
      transparent: true,
      opacity: 0.45
    });
    let ashParticles = null;
    if (!isLowTier) {
      const particleCount = 64;
      const pGeo = new THREE.BufferGeometry();
      const pPos = new Float32Array(particleCount * 3);
      for (let i = 0; i < particleCount; i++) {
        pPos[i * 3] = (Math.random() - 0.5) * 14;
        pPos[i * 3 + 1] = (Math.random() - 0.5) * 8;
        pPos[i * 3 + 2] = (Math.random() - 0.5) * 10;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      ashParticles = new THREE.Points(pGeo, pMat);
      ashParticles.visible = !effectsReduced;
      scene.add(ashParticles);
    }

    // Floor grid removed for a clean studio backdrop and lower GPU fill-rate
    const obsidianGrid = null;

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

    function applyVisualState() {
      const accent = accentHex();
      const emissiveIntensity = isSkeletonView ? (isBatMode ? 0.35 : 0.16) : 0;

      // View is independent of theme: both Apple and Bat can be solid or x-ray.
      wireframeMeshes.forEach((m) => {
        m.wireframe = isSkeletonView;
        if ('emissive' in m && m.emissive) {
          m.emissive = new THREE.Color(accent);
          m.emissiveIntensity = emissiveIntensity;
        }
      });

      // Bat Mode applies brushed tactical gunmetal to the outer shell so the
      // obsidian-black Bat emblem pops cleanly; internal logic board stays dark matte.
      const darkAccentMaterials = [
        keycapMat, portRecessMat, rubberFootMat,
        speakerMat, bezelPlane.material, wordmarkPlane.material
      ];
      const internalExcluded = [glbEmblemMat, pcbMat, darkDeckMat, fanBladeMat, copperMat, dieMat];
      const shellMaterials = [anodizedMat];
      wireframeMeshes.forEach((m) => {
        if (!internalExcluded.includes(m) && !darkAccentMaterials.includes(m) && !shellMaterials.includes(m) && !glbKeycapMats.has(m)) {
          shellMaterials.push(m);
        }
      });
      glbKeycapMats.forEach((m) => {
        restoreMaterialColor(m);
      });
      darkAccentMaterials.forEach((m) => {
        if (isBatMode) paintMaterialBat(m, BAT_DECK_DARK);
        else restoreMaterialColor(m);
      });
      shellMaterials.forEach((m) => {
        if (isBatMode) {
          paintMaterialBat(m, BAT_CHASSIS_GUNMETAL);
          if (typeof m.roughness === 'number') m.roughness = 0.26;
        } else {
          restoreMaterialColor(m);
          // Satin bead-blasted roughness in Apple mode eliminates blinding white
          // specular glare hotspots when orbiting 360 degrees.
          if (typeof m.roughness === 'number') m.roughness = 0.44;
        }
      });

      traceMat.color.setHex(isBatMode ? 0xff4d4d : 0xd4af37);
      glbScreenMat.emissive.setHex(isBatMode ? 0xff3b3b : 0xffffff);
      screenMat.emissive.setHex(isBatMode ? 0xff3b3b : 0xffffff);
      screenDirty = true;

      // Keep the GLB's emblem plate visible ALWAYS so the Apple-shaped cutout
      // hole never shows the keyboard underneath:
      // - Apple Mode: glossy jet-black Apple emblem (no duplicate decal)
      // - Bat Mode: matched to lid shell material (seamless plug) + Bat decal on top
      if (glbEmblemNode) {
        glbEmblemNode.visible = true;
        const emblemMat = isBatMode ? (glbLidShellMat || anodizedMat) : glbEmblemMat;
        glbEmblemNode.traverse((child) => {
          if (child.isMesh) child.material = emblemMat;
        });
      }
      if (lidLogoApple) {
        lidLogoApple.userData.show = !glbLoaded && !isBatMode;
        lidLogoApple.material.opacity = isSkeletonView ? 0.55 : 1;
      }
      if (lidLogoBat) {
        lidLogoBat.userData.show = isBatMode;
        lidLogoBat.material.opacity = 1;
      }
      if (batOpticalCore) {
        batOpticalCore.userData.show = isBatMode;
      }
      const showProceduralLid = !glbLoaded;
      lidEmblem.visible = showProceduralLid && !isBatMode;
      lidLeaf.visible = showProceduralLid && !isBatMode;
      emblemEdges.visible = showProceduralLid && !isBatMode;
      leafEdges.visible = showProceduralLid && !isBatMode;
      if (procBatDecal) procBatDecal.visible = showProceduralLid && isBatMode;

      // Bat Mode keeps its exact dramatic studio lighting; Apple Mode uses
      // balanced 360-degree wrap lighting so the unibody color stays uniform.
      keyLight.intensity = isBatMode ? 1.75 : 0.85;
      hemiLight.intensity = isBatMode ? 1.65 : 1.55;
      neutralFill.intensity = isBatMode ? 0.95 : 0.75;
      appleWrapFill.intensity = isBatMode ? 0 : 0.55;
      rimLight.color.setHex(isBatMode ? 0x94a3b8 : 0x60a5fa);
      rimLight.intensity = isBatMode ? 1.15 : 0.85;
      batUnderglow.intensity = isBatMode ? 0.85 : 0;
      dieMat.emissive.setHex(accent);
      keyBacklightMat.color.setHex(accent);
      lidEmblemRimMat.color.setHex(accent);
      lidEmblemRimMat.opacity = isBatMode ? 0.95 : (isSkeletonView ? 0.82 : 0.45);
      if (glbEmblemMat) {
        glbEmblemMat.color.setHex(0x05070a);
        glbEmblemMat.emissive.setHex(0x000000);
        glbEmblemMat.emissiveIntensity = 0;
      }
      if (shardShaderMat) {
        shardShaderMat.uniforms.uBaseColor.value.setHex(isBatMode ? 0x220505 : 0xeef3f8);
        shardShaderMat.uniforms.uFresnelColor.value.setHex(accent);
      }
      if (shardEdgeMat) shardEdgeMat.color.setHex(accent);
      pMat.color.setHex(accent);
      pMat.opacity = 0.45;
      if (obsidianGrid && obsidianGrid.material) {
        obsidianGrid.material.color.setHex(accent);
      }
      caliperMaterials.forEach((m) => {
        if (m.isLineBasicMaterial && m.userData.themeAccent && m.color) {
          m.color.setHex(accent);
        }
      });
      targetRpm = (isBatMode || turbineBoostOverride) ? 5400 : 1850;
      refreshStageLabel();
    }

    function syncRealityTheme(mode) {
      isBatMode = mode === 'batcomputer';
      applyVisualState();
    }

    function syncRealityView(view) {
      isSkeletonView = view === 'skeleton' || view === 'xray';
      applyVisualState();
    }

    syncRealityTheme(isBatMode ? 'batcomputer' : 'apple');
    syncRealityView(document.documentElement.getAttribute('data-view'));

    window.addEventListener('realityModeChange', (e) => {
      syncRealityTheme(e.detail && e.detail.mode);
    });
    window.addEventListener('realityViewChange', (e) => {
      syncRealityView(e.detail && e.detail.view);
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

    stageLabelEl = document.getElementById('teardown-stage-label');
    refreshStageLabel();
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

    function composeStageLabel(text) {
      if (!text || !isSkeletonView || /X-RAY/i.test(text)) return text;
      return `${text} · X-RAY`;
    }

    function setStageLabel(text) {
      currentStageLabelBase = text;
      const label = composeStageLabel(text);
      if (stageLabelEl && stageLabelEl.textContent !== label) {
        stageLabelEl.textContent = label;
      }
    }

    function refreshStageLabel() {
      setStageLabel(currentStageLabelBase);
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
      new THREE.LineBasicMaterial({ color: APPLE_BLUE, transparent: true, opacity: 0 })
    );
    bottomChassisGroup.add(chassisHighlightEdge);

    const xdrHighlightEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(W - 0.12, 0.02, D - 0.14)),
      new THREE.LineBasicMaterial({ color: APPLE_BLUE, transparent: true, opacity: 0 })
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
        fanHighlightMat.emissive.setHex(on ? (accentHex()) : 0x000000);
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
        xdrHighlightEdge.material.color.setHex(accentHex());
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
        chassisHighlightEdge.material.color.setHex(accentHex());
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
          accentCss()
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
          alertColor: alertColor || (accentCss()),
          expiresAt: performance.now() + 8000
        };
        drawXdrRadar(Math.max(animState.screenPower, 0.1), performance.now());
        screenDirty = true;
      },
      pulseKeys: function (count) {
        if (keycapStates.length === 0) return;
        const n = Math.min(keycapStates.length, Math.max(1, Number(count) || 1));
        const glowHex = accentHex();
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
          wireframe: isSkeletonView,
          turbineRpm: Math.round(currentRpm),
          mode: isBatMode ? 'batcomputer' : 'apple',
          view: isSkeletonView ? 'skeleton' : 'solid'
        };
      }
    };

    // Replay any early queued events
    while (queuedScreenEvents.length > 0) {
      const ev = queuedScreenEvents.shift();
      bridgeImpl.pushScreenEvent(ev.command, ev.lines, ev.alertColor);
    }

    let lastAnimateMs = performance.now();

    const lidDecalNormal = new THREE.Vector3();
    const lidDecalToCam = new THREE.Vector3();
    function updateLidDecalFacing(ex, nowMs) {
      [lidLogoApple, lidLogoBat, batOpticalCore].forEach((decal) => {
        if (!decal) return;
        const isCore = decal === batOpticalCore;
        if (!decal.userData.show || (isCore && ex <= 0.03)) {
          decal.visible = false;
          return;
        }
        let facing = true;
        if (isSkeletonView) {
          decal.updateMatrixWorld();
          decal.getWorldPosition(lidDecalToCam);
          lidDecalNormal.set(0, 0, 1).transformDirection(decal.matrixWorld);
          lidDecalToCam.subVectors(camera.position, lidDecalToCam).normalize();
          facing = lidDecalNormal.dot(lidDecalToCam) > -0.02;
        }
        decal.visible = facing;
        if (isCore && facing) {
          const pulse = 0.72 + 0.28 * Math.sin(nowMs * 0.006);
          decal.material.opacity = Math.min(1, ex * 1.45) * pulse;
        }
      });
    }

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

      if (animState.screenPower > 0.05 && animState.hingeDeg > 15) {
        radarAngle += 0.035;
        const screenStepMs = isLowTier ? 100 : (isNarrow() ? 66 : 33);
        if (!(isLowTier && isUserScrolling) && (nowMs - lastScreenDrawMs) >= screenStepMs) {
          drawXdrRadar(animState.screenPower, nowMs);
          lastScreenDrawMs = nowMs;
        }
      } else if (screenDirty) {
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
        // Detach Bat-emblem outward in 03 EXPLODED to reveal the glowing red optical core
        if (lidLogoBat && lidLogoBat.userData.basePos && lidLogoBat.userData.normal) {
          const lift = isBatMode ? ex * (lidLogoBat.userData.width || 0.5) * 0.24 : 0;
          lidLogoBat.position
            .copy(lidLogoBat.userData.basePos)
            .addScaledVector(lidLogoBat.userData.normal, lift);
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

      // Upload the live XDR canvas every frame it changes, including while
      // scrolling; delaying this made the radar/readings appear only after
      // the user stopped moving.
      if (screenDirty) {
        if (glbLoaded && glbXdrTexture) {
          glbXdrTexture.needsUpdate = true;
        } else if (xdrTexture) {
          xdrTexture.needsUpdate = true;
        }
        screenDirty = false;
      }

      // Single-sided lid decals: hide them as soon as the camera swings behind
      // the lid. In X-ray the shell is transparent and writes no depth, so a
      // decal facing away would otherwise float over the internals.
      updateLidDecalFacing(ex, nowMs);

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
