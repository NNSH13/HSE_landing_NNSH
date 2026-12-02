/* Orthographic view of the local country atlas. All angles in the public data are degrees. */
(() => {
  'use strict';
  const rad = Math.PI / 180;
  const tau = Math.PI * 2;
  const atlasWidth = 3072, atlasHeight = atlasWidth / 2;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const wrap = degrees => ((degrees + 180) % 360 + 360) % 360 - 180;

  // All three layers share the same phosphor. Symbols describe the meaning;
  // the neutral land and its borders use darker tones of the same ink.
  const accent = '#d0f254';
  const dark = [18, 20, 16];
  const green = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
  const tones = Array.from({length: 256}, (_, value) => green.map((channel, i) =>
    Math.round(dark[i] + (channel - dark[i]) * value / 255)));
  const zoneStyles = {
    markets: {id: 1, pattern: 'lines', spacing: 5, radius: .65},
    practices: {id: 2, pattern: 'dots', spacing: 6, radius: 1.25}
  };
  const zones = [null, zoneStyles.markets, zoneStyles.practices];

  function zoneCoverage(zone, x, y, feather) {
    const nearest = coordinate => Math.abs(coordinate - zone.spacing * Math.round(coordinate / zone.spacing));
    const distance = zone.pattern === 'dots'
      ? Math.sqrt(nearest(x) ** 2 + nearest(y) ** 2)
      : nearest((x + y) * Math.SQRT1_2);
    return clamp((zone.radius + feather - distance) / (2 * feather), 0, 1);
  }

  function vector([lon, lat]) {
    const latitude = lat * rad, longitude = lon * rad;
    return [Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude), Math.cos(latitude) * Math.cos(longitude)];
  }

  function journey(start, end) {
    const a = vector(start), b = vector(end);
    const dot = clamp(a.reduce((sum, coordinate, i) => sum + coordinate * b[i], 0), -1, 1);
    const angle = Math.acos(dot);
    let tangent = b.map((v, i) => v - dot * a[i]);
    if (Math.hypot(...tangent) < 1e-8) tangent = [Math.cos(start[0] * rad), 0, -Math.sin(start[0] * rad)];
    const norm = Math.hypot(...tangent);
    return progress => {
      if (progress >= 1) return end.slice();
      const v = a.map((n, i) => n * Math.cos(angle * progress) + tangent[i] / norm * Math.sin(angle * progress));
      return [Math.atan2(v[0], v[2]) / rad, Math.asin(clamp(v[1], -1, 1)) / rad];
    };
  }

  // Unwrap each geographic ring before drawing copies on either side of the date line.
  function drawPolygon(ctx, rings) {
    const path = new Path2D();
    for (const ring of rings) {
      if (!ring.length) continue;
      let lon = ring[0][0], previous = lon;
      const unwrapped = ring.map(([x, y]) => {
        lon += wrap(x - previous); previous = x;
        return [(lon + 180) * atlasWidth / 360, (90 - y) * atlasHeight / 180];
      });
      // A ring winding once around a pole closes along the edge of a cylindrical map.
      const first = unwrapped[0], last = unwrapped[unwrapped.length - 1];
      if (Math.abs(last[0] - first[0]) > atlasWidth * .9) {
        const edge = ring.reduce((sum, point) => sum + point[1], 0) < 0 ? atlasHeight : 0;
        unwrapped.push([last[0], edge], [first[0], edge]);
      }
      let minX = Infinity, maxX = -Infinity;
      for (const p of unwrapped) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); }
      for (let offset = Math.ceil(-maxX / atlasWidth); offset <= Math.floor((atlasWidth - minX) / atlasWidth); offset++) {
        const dx = offset * atlasWidth;
        path.moveTo(first[0] + dx, first[1]);
        for (let i = 1; i < unwrapped.length; i++) path.lineTo(unwrapped[i][0] + dx, unwrapped[i][1]);
        path.closePath();
      }
    }
    ctx.fill(path, 'evenodd');
  }

  let cachedAtlas;
  function worldAtlas() {
    if (cachedAtlas) return cachedAtlas;
    const bitmap = document.createElement('canvas');
    bitmap.width = atlasWidth; bitmap.height = atlasHeight;
    const ctx = bitmap.getContext('2d', {willReadFrequently: true});
    const codes = Object.keys(window.IRI_WORLD);
    const index = new Map(codes.map((code, i) => [code, i + 1]));
    // Distinct RGB keys prevent antialiasing between borders from inventing a third country.
    const keys = new Map();
    for (const code of codes) {
      const id = index.get(code);
      const r = (id % 7) * 36 + 12, g = (Math.floor(id / 7) % 7) * 36 + 12, b = Math.floor(id / 49) * 36 + 12;
      keys.set((r << 16) | (g << 8) | b, id);
      ctx.fillStyle = 'rgb(' + [r, g, b].join(',') + ')';
      for (const polygon of window.IRI_WORLD[code]) drawPolygon(ctx, polygon);
    }
    const pixels = ctx.getImageData(0, 0, atlasWidth, atlasHeight).data;
    const cells = new Uint16Array(atlasWidth * atlasHeight);
    const mixed = [];
    for (let i = 0; i < cells.length; i++) {
      const k = i * 4;
      if (pixels[k + 3] < 100) continue;
      cells[i] = keys.get((pixels[k] << 16) | (pixels[k + 1] << 8) | pixels[k + 2]) || 0;
      if (!cells[i]) mixed.push(i);
    }
    for (const i of mixed) cells[i] = cells[i - 1] || cells[i + 1] || cells[i - atlasWidth] || cells[i + atlasWidth] || 0;
    bitmap.width = bitmap.height = 1;

    function sample(lon, lat) {
      const x = Math.floor((wrap(lon) + 180) / 360 * atlasWidth) % atlasWidth;
      const y = clamp(Math.floor((90 - lat) / 180 * atlasHeight), 0, atlasHeight - 1);
      return cells[y * atlasWidth + x];
    }
    const grid = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const line = [];
      for (let lat = -90; lat <= 90; lat += 2) line.push(...vector([lon, lat]));
      grid.push(line);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const line = [];
      for (let lon = -180; lon <= 180; lon += 2) line.push(...vector([lon, lat]));
      grid.push(line);
    }
    cachedAtlas = {cells, index, sample, grid};
    return cachedAtlas;
  }

  // Lookup tables keep the per-pixel inverse projection light during a fly-to.
  const steps = 4096;
  const atan = Float32Array.from({length: steps + 1}, (_, i) => Math.atan(i / steps));
  const latitudeRow = Uint16Array.from({length: steps * 2 + 1}, (_, i) =>
    clamp(Math.floor((.5 - Math.asin((i - steps) / steps) / Math.PI) * atlasHeight), 0, atlasHeight - 1));
  function longitudeAngle(x, z) {
    const ax = Math.abs(x), az = Math.abs(z);
    const angle = az >= ax ? atan[Math.round(ax / (az || 1) * steps)] : Math.PI / 2 - atan[Math.round(az / ax * steps)];
    const right = z < 0 ? Math.PI - angle : angle;
    return x < 0 ? -right : right;
  }

  // A tiny country retains its real outline in a locator drawn at a readable scale.
  function outlineInset(place) {
    if (place.countries.length !== 1) return null;
    const polygons = window.IRI_WORLD[place.countries[0]];
    const [lon, lat] = place.center, correction = Math.cos(lat * rad);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    const rings = polygons.flat().map(ring => ring.map(([x, y]) => {
      const u = wrap(x - lon) * correction, v = lat - y;
      left = Math.min(left, u); right = Math.max(right, u);
      top = Math.min(top, v); bottom = Math.max(bottom, v);
      return [u, v];
    }));
    const w = right - left, h = bottom - top;
    if (!w || !h || Math.max(w, h) > 3.1) return null;
    const factor = Math.min(56 / w, 33 / h), path = new Path2D();
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const x = (ring[i][0] - (left + right) / 2) * factor;
        const y = (ring[i][1] - (top + bottom) / 2) * factor;
        if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
      }
      path.closePath();
    }
    return path;
  }

  function mount(canvas, {getPlaces, onPick, reducedMotion}) {
    const ctx = canvas.getContext('2d');
    if (!ctx || !window.IRI_WORLD) return null;
    const places = getPlaces();
    const byId = new Map(places.map(place => [place.id, place]));
    const mostSpecificFirst = places.slice().sort((a, b) => a.countries.length - b.countries.length);
    let atlas, groups, active;
    const mask = document.createElement('canvas');
    const ink = mask.getContext('2d');
    const insets = new Map();
    const pilot = places.find(place => place.group === 'pilot');
    let world = [-34, 18], scale = .95, selected, flight, pending, pointer, frame = 0;
    let inView = false, disposed = false, width = 0, height = 0, density = 1;
    let maskSize = 0, maskImage, normals, surfaceIds;
    const globeSize = () => Math.min(width, height) * .432;

    function prepareMask(size) {
      if (size === maskSize) return;
      maskSize = mask.width = mask.height = size;
      maskImage = ink.createImageData(size, size);
      normals = new Float32Array(size * size);
      surfaceIds = new Uint16Array(size * size);
      for (let y = 0; y < size; y++) {
        const ny = 1 - 2 * (y + .5) / size;
        for (let x = 0; x < size; x++) {
          const nx = 2 * (x + .5) / size - 1;
          normals[y * size + x] = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        }
      }
    }
    function paintCountries(radius, cl, sl, moving) {
      const diameter = radius * 2;
      const budget = moving ? 320 : 680;
      const size = Math.max(32, Math.round(Math.min(2 * globeSize() * density, budget)));
      prepareMask(size);
      const data = maskImage.data;
      const offset = (world[0] * rad / tau + 1.5) * atlasWidth;
      const lonScale = atlasWidth / tau;
      const pixel = diameter / size;
      const edge = Math.max(1, Math.round(.95 / pixel));
      data.fill(0);
      for (let y = 0; y < size; y++) {
        const ny = 1 - 2 * (y + .5) / size;
        for (let x = 0; x < size; x++) {
          const i = y * size + x, nz = normals[i];
          if (!nz) continue;
          const nx = 2 * (x + .5) / size - 1;
          const lat = latitudeRow[clamp(Math.round((ny * cl + nz * sl) * steps) + steps, 0, steps * 2)];
          const col = Math.floor(offset + longitudeAngle(nx, nz * cl - ny * sl) * lonScale) % atlasWidth;
          surfaceIds[i] = atlas.cells[lat * atlasWidth + col];
        }
      }
      const feather = Math.min(.85, pixel / 2);
      const selectedZone = zoneStyles[selected.group];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = y * size + x, id = surfaceIds[i];
          if (!id) continue;
          const focus = active[id];
          const zone = focus ? selectedZone : zones[groups[id]];
          const border = x < edge || x >= size - edge || y < edge || y >= size - edge ||
            id !== surfaceIds[i - edge] || id !== surfaceIds[i + edge] ||
            id !== surfaceIds[i - edge * size] || id !== surfaceIds[i + edge * size];
          const base = 18 + 20 * normals[i];
          let intensity = base;
          if (border) {
            intensity = focus ? 255 : zone ? 142 : 81 + 31 * normals[i];
          } else if (zone) {
            const coverage = zoneCoverage(zone, x * pixel, y * pixel, feather);
            intensity = base + (255 - base) * coverage;
          }
          const rgb = tones[Math.round(intensity)];
          const k = i * 4;
          data[k] = rgb[0]; data[k + 1] = rgb[1]; data[k + 2] = rgb[2];
          // Solid land masks the graticule, including the spaces between symbols.
          data[k + 3] = 255;
        }
      }
      ink.putImageData(maskImage, 0, 0);
      ctx.drawImage(mask, width / 2 - radius, height / 2 - radius, diameter, diameter);
    }

    function basis() {
      return [Math.cos(world[0] * rad), Math.sin(world[0] * rad), Math.cos(world[1] * rad), Math.sin(world[1] * rad)];
    }
    function project(v, [co, so, cl, sl], radius) {
      const front = so * v[0] + co * v[2];
      return [width / 2 + (co * v[0] - so * v[2]) * radius, height / 2 - (cl * v[1] - sl * front) * radius, cl * front + sl * v[1]];
    }

    function draw() {
      if (!width || !height || !selected) return;
      const radius = globeSize() * scale, cx = width / 2, cy = height / 2;
      const axes = basis(), [co, so, cl, sl] = axes;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, tau);
      const ocean = ctx.createRadialGradient(cx - radius * .22, cy - radius * .25, 0, cx, cy, radius);
      ocean.addColorStop(0, '#1a1d16'); ocean.addColorStop(.78, '#131610'); ocean.addColorStop(1, '#0d100c');
      ctx.fillStyle = ocean; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.strokeStyle = '#323a26'; ctx.lineWidth = .65;
      ctx.beginPath();
      for (const line of atlas.grid) {
        let connected = false;
        for (let i = 0; i < line.length; i += 3) {
          const front = so * line[i] + co * line[i + 2];
          if (cl * front + sl * line[i + 1] < 0) { connected = false; continue; }
          const x = cx + (co * line[i] - so * line[i + 2]) * radius, y = cy - (cl * line[i + 1] - sl * front) * radius;
          if (connected) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          connected = true;
        }
      }
      ctx.stroke();
      paintCountries(radius, cl, sl, Boolean(flight || pointer?.dragged));
      ctx.restore();
      ctx.strokeStyle = '#aabb54'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, radius, 0, tau); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 36; i++) {
        const a = i * tau / 36, length = i % 9 === 0 ? 6 : (i % 3 === 0 ? 4 : 1.7);
        ctx.moveTo(cx + (radius + 1) * Math.cos(a), cy + (radius + 1) * Math.sin(a));
        ctx.lineTo(cx + (radius + length) * Math.cos(a), cy + (radius + length) * Math.sin(a));
      }
      ctx.strokeStyle = '#78843d'; ctx.lineWidth = .8; ctx.stroke();
      // A hollow site marker remains visible and selectable on the near side,
      // including while the visitor is reading another profile.
      if (pilot) {
        const [px, py, depth] = project(vector(pilot.center), axes, radius);
        if (depth > .03) {
          ctx.beginPath(); ctx.arc(px, py, selected === pilot ? 7 : 5, 0, tau);
          ctx.lineWidth = 3.5; ctx.strokeStyle = '#151810'; ctx.stroke();
          ctx.lineWidth = 1.7; ctx.strokeStyle = accent; ctx.stroke();
        }
      }
      const [x, y, z] = project(vector(selected.center), axes, radius);
      if (z < .03) return;
      if (selected !== pilot) {
        ctx.beginPath(); ctx.arc(x, y, 7, 0, tau); ctx.strokeStyle = '#141811'; ctx.lineWidth = 3; ctx.stroke();
        ctx.lineWidth = 1.1; ctx.strokeStyle = accent; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 2, 0, tau); ctx.fillStyle = accent; ctx.fill();
      }
      if (!selected.label) return;
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      const inset = insets.get(selected.id);
      const box = Math.min(width - 20, Math.max(inset ? 78 : 0, Math.ceil(ctx.measureText(selected.label).width) + 16));
      const boxHeight = inset ? 67 : 22;
      const left = x + box + 24 <= width - 5;
      const tx = clamp(left ? x + 19 : x - 19 - box, 5, width - box - 5);
      const ty = clamp(y - boxHeight - 6, 5, height - boxHeight - 5);
      ctx.strokeStyle = accent; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + (left ? 5 : -5), y - 5);
      ctx.lineTo(left ? tx : tx + box, ty + boxHeight - 11); ctx.stroke();
      ctx.fillStyle = '#161912'; ctx.fillRect(tx, ty, box, boxHeight);
      ctx.strokeStyle = accent; ctx.lineWidth = .7; ctx.strokeRect(tx, ty, box, boxHeight);
      if (inset) {
        ctx.save(); ctx.translate(tx + box / 2, ty + 24);
        ctx.save(); ctx.clip(inset, 'evenodd');
        ctx.fillStyle = 'rgb(' + tones[38].join(',') + ')';
        ctx.fillRect(-32, -20, 64, 40);
        const zone = zoneStyles[selected.group];
        if (zone?.pattern === 'lines') {
          const step = zone.spacing * Math.SQRT2;
          ctx.strokeStyle = accent; ctx.lineWidth = 2 * zone.radius; ctx.beginPath();
          for (let shift = -10; shift <= 10; shift++) {
            const diagonal = shift * step;
            ctx.moveTo(diagonal - 32, 32); ctx.lineTo(diagonal + 32, -32);
          }
          ctx.stroke();
        } else if (zone?.pattern === 'dots') {
          ctx.fillStyle = accent; ctx.beginPath();
          for (let xx = -5 * zone.spacing; xx <= 32; xx += zone.spacing) {
            for (let yy = -3 * zone.spacing; yy <= 20; yy += zone.spacing) {
              ctx.moveTo(xx + zone.radius, yy); ctx.arc(xx, yy, zone.radius, 0, tau);
            }
          }
          ctx.fill();
        }
        ctx.restore(); ctx.strokeStyle = accent;
        ctx.lineWidth = 1; ctx.stroke(inset); ctx.restore();
      }
      ctx.fillStyle = '#f1f3ea'; ctx.textBaseline = 'middle';
      ctx.fillText(selected.label, tx + 8, ty + boxHeight - 11, box - 16);
    }

    function requestDraw() {
      if (!frame && !disposed && inView && !document.hidden) frame = requestAnimationFrame(tick);
    }
    function tick(time) {
      frame = 0;
      if (flight) {
        const t = clamp((time - flight.started) / flight.duration, 0, 1);
        const eased = t * t * (3 - 2 * t);
        world = flight.point(eased);
        scale = flight.fromScale + (1 - flight.fromScale) * eased - .07 * Math.sin(Math.PI * eased);
        if (t === 1) flight = null;
      }
      draw();
      if (flight) requestDraw();
    }
    function fly(animate) {
      if (!atlas) {
        atlas = worldAtlas();
        groups = new Uint8Array(atlas.index.size + 1);
        active = groups.slice();
        for (const place of mostSpecificFirst) {
          const zone = zoneStyles[place.group];
          if (zone) for (const code of place.countries) groups[atlas.index.get(code)] ||= zone.id;
        }
      }
      active.fill(0);
      for (const code of selected.countries) active[atlas.index.get(code)] = 1;
      const to = selected.center;
      if (!animate || reducedMotion.matches) {
        flight = null; world = to.slice(); scale = 1;
      } else {
        const point = journey(world, to);
        const a = vector(world), b = vector(to);
        const distance = Math.acos(clamp(a.reduce((sum, n, i) => sum + n * b[i], 0), -1, 1));
        flight = {point, started: performance.now(), duration: 700 + distance * 220, fromScale: scale};
      }
      requestDraw();
    }
    function select(id, {animate = true} = {}) {
      if (!byId.has(id)) return;
      selected = byId.get(id);
      if (!insets.has(id)) insets.set(id, outlineInset(selected));
      if (inView) { pending = null; fly(animate); }
      else { flight = null; pending = animate; }
    }
    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = rect.width; height = rect.height; density = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(width * density); canvas.height = Math.round(height * density);
      requestDraw();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(entries => {
      inView = entries[0].isIntersecting;
      if (inView && selected && pending !== null && pending !== undefined) {
        const animate = pending; pending = null; fly(animate);
      } else if (inView) requestDraw();
      else { cancelAnimationFrame(frame); frame = 0; }
    }, {threshold: 0});
    io.observe(canvas);
    function motionChange() {
      if (selected && reducedMotion.matches) select(selected.id, {animate: false});
    }
    function visibilityChange() {
      if (document.hidden) { cancelAnimationFrame(frame); frame = 0; } else requestDraw();
    }
    function local(event) {
      const rect = canvas.getBoundingClientRect();
      return [event.clientX - rect.left, event.clientY - rect.top];
    }
    function pick(x, y) {
      if (!atlas) return;
      const r = globeSize() * scale, nx = (x - width / 2) / r, ny = (height / 2 - y) / r;
      if (nx * nx + ny * ny >= 1) return;
      const nz = Math.sqrt(1 - nx * nx - ny * ny);
      const axes = basis(), cl = axes[2], sl = axes[3];
      const lon = world[0] + Math.atan2(nx, cl * nz - sl * ny) / rad;
      const lat = Math.asin(clamp(cl * ny + sl * nz, -1, 1)) / rad;
      if (pilot) {
        const [px, py, depth] = project(vector(pilot.center), axes, r);
        if (depth > .03 && Math.hypot(x - px, y - py) <= 9) { onPick(pilot.id); return; }
      }
      const id = atlas.sample(lon, lat);
      const hasCountry = place => place.countries.some(code => atlas.index.get(code) === id);
      let match = mostSpecificFirst.find(hasCountry);
      if (!match) {
        let nearest = 12;
        for (const place of mostSpecificFirst) {
          const [px, py, depth] = project(vector(place.center), axes, r), dist = Math.hypot(px - x, py - y);
          if (depth > .1 && dist < nearest) { nearest = dist; match = place; }
        }
      }
      if (match) onPick(match.id);
    }
    function down(event) {
      if (!event.isPrimary || event.button !== 0 || pointer) return;
      const [x, y] = local(event);
      if (Math.hypot(x - width / 2, y - height / 2) > globeSize() * scale) return;
      pointer = {id: event.pointerId, x, y, world: world.slice(), dragged: false};
      canvas.setPointerCapture(event.pointerId);
    }
    function move(event) {
      if (pointer?.id !== event.pointerId) return;
      const [x, y] = local(event), dx = x - pointer.x, dy = y - pointer.y;
      if (!pointer.dragged && Math.hypot(dx, dy) < 5) return;
      pointer.dragged = true; flight = null;
      const degreesPerPixel = 60 / (globeSize() * scale);
      world = [wrap(pointer.world[0] - dx * degreesPerPixel), clamp(pointer.world[1] + dy * degreesPerPixel, -88, 88)];
      requestDraw();
    }
    function up(event) {
      if (pointer?.id !== event.pointerId) return;
      const tap = !pointer.dragged && event.type === 'pointerup';
      pointer = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (tap) pick(...local(event));
      requestDraw();
    }
    canvas.style.touchAction = 'pan-y pinch-zoom';
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
    document.addEventListener('visibilitychange', visibilityChange);
    reducedMotion.addEventListener('change', motionChange);
    resize();
    return {select, destroy() {
      disposed = true; cancelAnimationFrame(frame); ro.disconnect(); io.disconnect();
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('lostpointercapture', up);
      document.removeEventListener('visibilitychange', visibilityChange);
      reducedMotion.removeEventListener('change', motionChange);
    }};
  }
  window.IRI_GLOBE = {mount};
})();
