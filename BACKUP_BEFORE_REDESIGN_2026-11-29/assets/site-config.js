(function () {
  'use strict';

  window.M4_CONFIG = {
    version: '2.9.0',

    defaultProfile: 'everyday',
    profiles: {
      everyday: {
        slug: 'everyday',
        colIdx: 0,
        name: 'Stealth Recon',
        tier: 'The Scout',
        model: '13.6-inch MacBook Air · M4 (The Scout)',
        specs: '6E + 4P · 0 dB Fanless · 18 hr',
        util: '38% PEAK',
        pct: 38,
        copy: 'Silent 0\u00A0dB efficiency mode for writing, research, coding drills, and 18\u00A0hour unplugged endurance across campus.'
      },
      professional: {
        slug: 'professional',
        colIdx: 1,
        name: 'Creative Ops',
        tier: 'The Operative',
        model: '13.6-inch MacBook Air · M4 (The Operative)',
        specs: '10C CPU · 10C GPU · Dual 6K · 120 GB/s',
        util: '72% PEAK',
        pct: 72,
        copy: 'Sustained 10\u2011core CPU and 10\u2011core GPU allocation for 4K DaVinci timelines, Xcode builds, Figma systems, and dual 6K monitors.'
      },
      extreme: {
        slug: 'extreme',
        colIdx: 2,
        name: 'Batcomputer Overdrive',
        tier: 'The Batcomputer',
        model: '13.6-inch MacBook Air · M4 (The Batcomputer)',
        specs: '10C/10C + 16C Neural Engine · 120 GB/s',
        util: '98% PEAK',
        pct: 98,
        copy: 'Full 3nm silicon saturation: Three.js WebGL shaders, hardware ray tracing, and local Neural Engine inference at 120\u00A0GB/s.'
      }
    },

    sections: {
      top: 'SEC: 00 ORBIT',
      hero: 'SEC: 01 HERO',
      'teardown-stage': 'SEC: 01A TEARDOWN',
      'wayne-terminal-section': 'SEC: 01B TERMINAL',
      machine: 'SEC: 02 MACHINE',
      silicon: 'SEC: 03 SILICON',
      proof: 'SEC: 04 PROOF',
      armor: 'SEC: 05 ARMOR',
      specs: 'SEC: 06 SPECS',
      models: 'SEC: 07 MODELS'
    },

    teardownSteps: [
      { id: 'rest', label: '01 // STEALTH REST — SPACE BLACK' },
      { id: 'xdr', label: '02 // XDR DEPLOYMENT — 110° HINGE' },
      { id: 'teardown', label: '03 // M4 AIR SILICON TEARDOWN' },
      { id: 'edge', label: '04 // 1.13 CM THUNDERBOLT 4 EDGE' }
    ],

    components: ['m4-die', 'cad-array', 'retina-panel', 'chassis'],

    modes: {
      apple: { theme: null, accent: '#38BDF8', rpm: 1850 },
      batcomputer: { theme: 'batcomputer', accent: '#FF2A2A', rpm: 5400 }
    },

    audio: {
      mutedByDefault: true,
      volume: 0.42,
      cues: ['click', 'chirp', 'lock', 'scene-enter', 'scene-exit', 'component-lock', 'mode-shift', 'deploy']
    },

    router: {
      profileParam: 'workload',
      modeParam: 'mode',
      debugParams: ['debug', 'renderinfo']
    }
  };
})();
