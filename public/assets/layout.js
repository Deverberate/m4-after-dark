(function () {
  'use strict';

  var chapters = [
    { id: 'hero', no: '01', label: 'FIELD REPORT' },
    { id: 'teardown-stage', no: '01A', label: 'THE TEARDOWN' },
    { id: 'wayne-terminal-section', no: '01B', label: 'WAYNETECH CLI' },
    { id: 'machine', no: '02', label: 'THE MACHINE' },
    { id: 'silicon', no: '03', label: 'SILICON' },
    { id: 'proof', no: '04', label: 'PROOF' },
    { id: 'armor', no: '05', label: 'ARMOR' },
    { id: 'specs', no: '06', label: 'SPEC LEDGER' },
    { id: 'models', no: '07', label: 'OPERATING PROFILES' }
  ];

  function buildRail(sections) {
    var rail = document.createElement('nav');
    rail.className = 'story-rail';
    rail.setAttribute('aria-label', 'Story chapters');

    var list = document.createElement('ol');
    chapters.forEach(function (ch, i) {
      if (!sections[ch.id]) return;
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + ch.id;
      a.className = 'story-rail__link' + (i === 0 ? ' is-active' : '');
      a.dataset.chapterLink = ch.id;
      a.innerHTML = '<span class="story-rail__line" aria-hidden="true"></span>' +
        '<span class="story-rail__tip">' +
          '<span class="story-rail__no">SEC|' + ch.no + '</span>' +
          '<span class="story-rail__label">' + ch.label + '</span>' +
        '</span>';
      li.appendChild(a);
      list.appendChild(li);
    });
    rail.appendChild(list);
    document.body.appendChild(rail);
    return rail;
  }

  function tagChapters(sections) {
    chapters.forEach(function (ch) {
      var section = sections[ch.id];
      if (!section) return;
      section.dataset.chapter = ch.no;
      section.dataset.chapterLabel = ch.label;
    });
  }

  function trackChapters(sections, rail) {
    var links = rail ? Array.prototype.slice.call(rail.querySelectorAll('[data-chapter-link]')) : [];
    if (!('IntersectionObserver' in window)) return;

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id;
        document.body.dataset.activeChapter = id;
        links.forEach(function (a) {
          a.classList.toggle('is-active', a.dataset.chapterLink === id);
        });
      });
    }, { rootMargin: '-35% 0px -55% 0px', threshold: 0 });

    Object.keys(sections).forEach(function (id) {
      if (sections[id]) observer.observe(sections[id]);
    });
  }

  function trackProgress(rail) {
    if (!rail) return;
    var line = rail.querySelector('.story-rail__progress span');
    if (!line) return;
    var queued = false;
    function update() {
      queued = false;
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var p = Math.min(1, Math.max(0, window.scrollY / max));
      line.style.transform = 'scaleY(' + p + ')';
    }
    window.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    }, { passive: true });
    update();
  }

  function init() {
    var sections = {};
    var seen = {};
    chapters.forEach(function (ch) {
      var el = document.getElementById(ch.id);
      if (el && !seen[ch.id]) {
        sections[ch.id] = el;
        seen[ch.id] = true;
      }
    });
    if (!sections.hero) return;

    document.body.classList.add('layout-v2');
    var rail = buildRail(sections);
    if (rail) {
      var progress = document.createElement('div');
      progress.className = 'story-rail__progress';
      progress.setAttribute('aria-hidden', 'true');
      progress.innerHTML = '<span></span>';
      rail.appendChild(progress);
    }
    tagChapters(sections);
    trackChapters(sections, rail);
    trackProgress(rail);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
