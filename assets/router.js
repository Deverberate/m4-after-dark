(function () {
  'use strict';

  const CFG = window.M4_CONFIG || { router: {}, profiles: {}, defaultProfile: 'everyday', teardownSteps: [], components: [] };
  const ROUTE = CFG.router || {};
  const profileParam = ROUTE.profileParam || 'workload';
  const modeParam = ROUTE.modeParam || 'mode';
  const viewParam = ROUTE.viewParam || 'view';
  const listeners = new Set();

  const aliases = {
    terminal: 'wayne-terminal-section',
    teardown: 'teardown-stage',
    home: 'hero',
    top: 'top'
  };

  const validStepIds = new Set((CFG.teardownSteps || []).map((s) => s.id));
  const validComponentIds = new Set(CFG.components || []);
  const normalizeSection = (id) => aliases[id] || id || null;

  function parse() {
    const params = new URLSearchParams(window.location.search);
    const rawProfile = params.get(profileParam);
    const rawMode = params.get(modeParam);
    const rawView = params.get(viewParam);

    const route = {
      profile: Object.prototype.hasOwnProperty.call(CFG.profiles, rawProfile)
        ? rawProfile
        : CFG.defaultProfile,
      mode: rawMode === 'batcomputer' ? 'batcomputer' : 'apple',
      view: (rawView === 'skeleton' || rawView === 'xray') ? 'skeleton' : 'solid',
      section: null,
      scene: null,
      step: null,
      component: null,
      hash: window.location.hash || ''
    };

    const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    if (!parts.length) return route;

    if (parts[0] === 's') {
      route.section = normalizeSection(parts[1]);
    } else if (parts[0] === 'scene') {
      route.scene = normalizeSection(parts[1] || 'teardown-stage');
      // Canonical: #/scene/<scene>/<step>. Tolerate an accidental /step/ segment.
      const rawStep = parts[2] === 'step' ? (parts[3] || null) : (parts[2] || null);
      route.step = rawStep && (!validStepIds.size || validStepIds.has(rawStep)) ? rawStep : null;
      route.section = route.scene;
    } else if (parts[0] === 'component') {
      const rawComp = parts[1] || null;
      route.component = rawComp && (!validComponentIds.size || validComponentIds.has(rawComp)) ? rawComp : null;
      route.scene = 'teardown-stage';
      route.section = 'teardown-stage';
    } else if (parts[0] === 'mode') {
      route.mode = parts[1] === 'batcomputer' ? 'batcomputer' : 'apple';
    } else {
      // Legacy hashes: #specs, #machine, #wayne-terminal-section
      route.section = normalizeSection(parts[0]);
    }

    return route;
  }

  let current = parse();

  function toURL(route) {
    const url = new URL(window.location.href);

    if (route.profile && route.profile !== CFG.defaultProfile) {
      url.searchParams.set(profileParam, route.profile);
    } else {
      url.searchParams.delete(profileParam);
    }

    if (route.mode === 'batcomputer') {
      url.searchParams.set(modeParam, 'batcomputer');
    } else {
      url.searchParams.delete(modeParam);
    }

    if (route.view === 'skeleton') {
      url.searchParams.set(viewParam, 'skeleton');
    } else {
      url.searchParams.delete(viewParam);
    }

    if (route.component) {
      url.hash = `#/component/${encodeURIComponent(route.component)}`;
    } else if (route.scene) {
      // Canonical URL has no literal /step/ segment.
      const step = route.step ? `/${encodeURIComponent(route.step)}` : '';
      url.hash = `#/scene/${encodeURIComponent(route.scene)}${step}`;
    } else if (route.section) {
      url.hash = `#/s/${encodeURIComponent(route.section)}`;
    } else {
      url.hash = '';
    }

    return `${url.pathname}${url.search}${url.hash}`;
  }

  let lastEmittedUrl = null;

  function emit(route, { source = 'internal' } = {}) {
    current = route;

    // Back between hash routes fires popstate AND hashchange in most browsers.
    // Suppress the second emission so audio cues and GSAP tweens do not double-fire.
    const url = toURL(route);
    if (url === lastEmittedUrl) return;
    lastEmittedUrl = url;

    const detail = { ...route, source, url };
    window.dispatchEvent(new CustomEvent('m4:route', { detail }));
    listeners.forEach((fn) => {
      try { fn(detail); } catch (err) { console.warn('route listener failed', err); }
    });
  }

  function navigate(patch, options = {}) {
    const { push = true, replace = false, emitChange = true, source = 'internal' } = options;
    const next = { ...current, ...patch };
    const url = toURL(next);
    const hashIdx = url.indexOf('#');
    next.hash = hashIdx >= 0 ? url.slice(hashIdx) : '';

    if (replace || !push) {
      window.history.replaceState({ m4: next }, '', url);
    } else {
      window.history.pushState({ m4: next }, '', url);
    }

    // Silent replaceState/pushState changes still move the URL baseline.
    // Without this, Back from a silent step/mode/profile replace can be
    // suppressed because lastEmittedUrl still points at the pre-replace URL.
    // Do this only for silent navigations: an unconditional assignment here
    // would make the emit() below see an unchanged URL and swallow every
    // normal navigate() event.
    if (!emitChange) {
      current = next;
      lastEmittedUrl = url;
    }

    if (emitChange) emit(next, { source });
    return next;
  }

  window.addEventListener('popstate', () => emit(parse(), { source: 'popstate' }));
  window.addEventListener('hashchange', () => emit(parse(), { source: 'hashchange' }));

  window.M4Router = {
    parse,
    toURL,
    navigate,
    get route() { return current; },
    on(fn) {
      listeners.add(fn);
      fn({ ...current, source: 'initial' });
      return () => listeners.delete(fn);
    }
  };
})();
