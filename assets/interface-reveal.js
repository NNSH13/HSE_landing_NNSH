(() => {
  'use strict';

  // Keep the complete sentence available to assistive technology and to layout
  // while only the visual copy types. Split text nodes retain normal word wrapping.
  function typeLine(element, start) {
    const original = element.firstChild;
    if (element.childNodes.length !== 1 || original.nodeType !== Node.TEXT_NODE) return null;
    const text = original.data;
    const source = document.createElement('span');
    source.className = 'sr-only';
    source.append(original);
    const display = document.createElement('span');
    display.setAttribute('aria-hidden', 'true');
    const typed = document.createElement('span');
    const rest = document.createElement('span');
    rest.className = 'reveal-rest';
    rest.textContent = text;
    display.append(typed, rest);
    element.append(source, display);
    const duration = Math.min(1100, Math.max(220, text.length * 15));
    let count = 0;
    return {
      end: start + duration,
      paint(time) {
        const fraction = Math.max(0, Math.min(1, (time - start) / duration));
        const next = Math.floor(text.length * fraction);
        typed.classList.toggle('reveal-caret', time >= start && fraction < 1);
        if (next === count) return;
        count = next;
        typed.textContent = text.slice(0, count);
        rest.textContent = text.slice(count);
      },
      restore() {
        source.replaceWith(original);
        display.remove();
      }
    };
  }

  // Each bitmap cell uncovers a short segment of one horizontal display row.
  function pixelCurtain(section) {
    const rect = section.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    canvas.className = 'interface-pixels';
    canvas.setAttribute('aria-hidden', 'true');
    const segmentWidth = rect.width < 600 ? 9 : 13;
    const rowHeight = 3;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const width = canvas.width = Math.max(1, Math.ceil(rect.width / segmentWidth));
    const height = canvas.height = Math.max(1, Math.ceil(rect.height / rowHeight));
    const threshold = new Float32Array(width * height);
    let seed = 431;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        threshold[y * width + x] = .54 * y / height + .12 * x / width + .34 * seed / 4294967296;
      }
    }
    const background = getComputedStyle(document.body).backgroundColor;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    section.append(canvas);
    let previous = -1;
    return {
      paint(progress) {
        // Only redraw tiles whose threshold has passed since the previous frame.
        for (let i = 0; i < threshold.length; i++) {
          if (threshold[i] > previous && threshold[i] <= progress) {
            ctx.clearRect(i % width, Math.floor(i / width), 1, 1);
          }
        }
        previous = progress;
      },
      remove() { canvas.remove(); }
    };
  }

  function mount(root, {reducedMotion, effectsEnabled = () => true}) {
    const sections = Array.from(root.querySelectorAll('[data-interface-reveal]'));
    const seen = new Set();
    const running = new Map();
    const allowed = () => !reducedMotion.matches && effectsEnabled();
    let observer;

    function finish(section) {
      if (!section) return;
      seen.add(section);
      observer?.unobserve(section);
      section.classList.remove('interface-pending', 'is-booting');
      const sequence = running.get(section);
      if (!sequence) return;
      cancelAnimationFrame(sequence.frame);
      sequence.pixels?.remove();
      sequence.lines.forEach(line => line.restore());
      running.delete(section);
    }

    function enter(section) {
      if (seen.has(section) || running.has(section)) return;
      if (!allowed()) { finish(section); return; }
      section.classList.add('is-booting');
      const pixels = pixelCurtain(section);
      const lines = [];
      let start = 120;
      for (const element of section.querySelectorAll('[data-type-reveal]')) {
        const line = typeLine(element, start);
        if (!line) continue;
        lines.push(line);
        start = line.end - 55;
      }
      section.classList.remove('interface-pending');
      const duration = section.id === 'roadmap' ? 620 : 460;
      const end = Math.max(duration, ...lines.map(line => line.end));
      const sequence = {pixels, lines, frame: 0};
      running.set(section, sequence);
      const entered = performance.now();
      let last = -100;
      function draw(now) {
        const elapsed = now - entered;
        if (elapsed >= end) { finish(section); return; }
        if (now - last >= 30) {
          last = now;
          if (sequence.pixels) {
            sequence.pixels.paint(Math.min(1, elapsed / duration));
            if (elapsed >= duration) { sequence.pixels.remove(); sequence.pixels = null; }
          }
          lines.forEach(line => line.paint(elapsed));
        }
        sequence.frame = requestAnimationFrame(draw);
      }
      sequence.frame = requestAnimationFrame(draw);
    }

    function revealTarget() {
      const target = document.getElementById(location.hash.slice(1));
      finish(target?.closest('[data-interface-reveal]'));
    }
    function showOnInput(event) { finish(event.target.closest('[data-interface-reveal]')); }
    function showOnPointer(event) {
      // A vertical swipe on static copy should still play the section entrance.
      if (event.pointerType === 'mouse' || event.target.closest('a, button, select, summary, canvas')) showOnInput(event);
    }
    function settleActive() {
      if (document.hidden) for (const section of running.keys()) finish(section);
    }
    function showAll() { sections.forEach(finish); }
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(entries => {
        for (const {target, isIntersecting} of entries) {
          if (isIntersecting) enter(target);
          else if (running.has(target)) finish(target);
        }
      }, {rootMargin: '0px 0px -10% 0px'});
    }

    function refresh() {
      revealTarget();
      if (!observer || !allowed()) {
        observer?.disconnect();
        for (const section of sections) {
          if (running.has(section)) finish(section);
          section.classList.remove('interface-pending');
        }
        return;
      }
      for (const section of sections) {
        if (seen.has(section) || running.has(section)) continue;
        // Don't blank content currently being read when the language or VHS setting changes.
        if (section.getBoundingClientRect().top < innerHeight * .9) { finish(section); continue; }
        section.classList.add('interface-pending');
        observer.observe(section);
      }
    }
    root.addEventListener('focusin', showOnInput);
    root.addEventListener('pointerdown', showOnPointer);
    window.addEventListener('hashchange', revealTarget);
    window.addEventListener('beforeprint', showAll);
    document.addEventListener('visibilitychange', settleActive);
    reducedMotion.addEventListener('change', refresh);
    refresh();
    return {
      refresh,
      destroy() {
        showAll();
        observer?.disconnect();
        root.removeEventListener('focusin', showOnInput);
        root.removeEventListener('pointerdown', showOnPointer);
        window.removeEventListener('hashchange', revealTarget);
        window.removeEventListener('beforeprint', showAll);
        document.removeEventListener('visibilitychange', settleActive);
        reducedMotion.removeEventListener('change', refresh);
      }
    };
  }

  window.IRI_REVEALS = {mount};
})();
