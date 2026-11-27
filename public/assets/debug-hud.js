(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const debugKeys = (window.M4_CONFIG && window.M4_CONFIG.router && window.M4_CONFIG.router.debugParams) || ['debug', 'renderinfo'];
  const enabled = debugKeys.some((k) => params.has(k) && params.get(k) !== '0');
  if (!enabled) return;

  const panel = document.createElement('aside');
  panel.id = 'm4-debug-hud';
  panel.setAttribute('aria-label', 'M4 After Dark diagnostics');
  panel.style.cssText = [
    'position:fixed', 'right:12px', 'bottom:12px', 'z-index:99999',
    'max-width:340px', 'padding:10px 12px', 'border:1px solid rgba(56,189,248,.5)',
    'background:rgba(3,5,8,.92)', 'color:#dbeafe', 'font:11px/1.5 ui-monospace,monospace',
    'white-space:pre', 'pointer-events:none', 'box-shadow:0 0 24px rgba(56,189,248,.15)'
  ].join(';');
  document.body.appendChild(panel);

  let frames = 0;
  let last = performance.now();
  let fps = 0;

  function tick(now) {
    frames++;
    if (now - last >= 500) {
      fps = Math.round((frames * 1000) / (now - last));
      frames = 0;
      last = now;

      const route = window.M4Router ? window.M4Router.route : {};
      const info = window.macbook3D && window.macbook3D.getRendererInfo
        ? window.macbook3D.getRendererInfo()
        : {};

      panel.textContent = [
        'M4 AFTER DARK // RENDER DIAGNOSTICS',
        `fps          ${fps}`,
        `dpr          ${info.dpr || window.devicePixelRatio || 1}`,
        `draw calls   ${info.calls != null ? info.calls : '--'}`,
        `triangles    ${info.triangles != null ? info.triangles : '--'}`,
        `geometries   ${info.geometries != null ? info.geometries : '--'}`,
        `textures     ${info.textures != null ? info.textures : '--'}`,
        `profile      ${route.profile || '--'}`,
        `mode         ${route.mode || '--'}`,
        `section      ${route.section || '--'}`,
        `scene/step   ${route.scene || '--'} / ${route.step || '--'}`,
        `component    ${route.component || '--'}`
      ].join('\n');
    }
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
