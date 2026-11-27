'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_SRC = path.join(ROOT, 'assets');
const ASSETS_DST = path.join(PUBLIC_DIR, 'assets');

function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .replace(/calc\(([^)]+)\)/g, (_, expr) => `calc(${expr.replace(/([+-])/g, ' $1 ').replace(/\s+/g, ' ').trim()})`)
    .trim();
}

fs.mkdirSync(PUBLIC_DIR, { recursive: true });
['index.html', 'robots.txt', 'sitemap.xml', 'llms.txt'].forEach((file) => {
  const src = path.join(ROOT, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(PUBLIC_DIR, file));
  }
});

fs.rmSync(ASSETS_DST, { recursive: true, force: true });
fs.cpSync(ASSETS_SRC, ASSETS_DST, { recursive: true });

const cssPath = path.join(ASSETS_DST, 'styles.css');
if (fs.existsSync(cssPath)) {
  const rawCss = fs.readFileSync(cssPath, 'utf8');
  const minCss = minifyCss(rawCss);
  fs.writeFileSync(cssPath, minCss, 'utf8');
  const savedPct = Math.round(((rawCss.length - minCss.length) / rawCss.length) * 100);
  console.log(`[build] styles.css minified: ${(rawCss.length / 1024).toFixed(1)} KB -> ${(minCss.length / 1024).toFixed(1)} KB (-${savedPct}%)`);
}

console.log('[build] public/ synced with assets/ including models/macbook_air_m4.glb');
