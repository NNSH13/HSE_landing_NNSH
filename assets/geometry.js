/* One source of CSS-pixel geometry for the poster links and the VHS canvas. */
(() => {
  'use strict';
  const GRID = 32;
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const revealEase = t => 1 - Math.pow(1 - t, 3);

  // Normalized, gapless rows. A short last row is balanced across all rows.
  function tileLayout(items, columns = 7) {
    const tiles = [];
    if (!items.length) return {tiles, height: 0};
    const rows = Math.ceil(items.length / Math.max(1, columns));
    let index = 0, y = 0;
    for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
      const count = Math.ceil((items.length - index) / (rows - rowIndex));
      const row = items.slice(index, index + count);
      const height = 1 / row.reduce((sum, item) => sum + item.width / item.height, 0);
      let x = 0;
      row.forEach(item => {
        const width = height * item.width / item.height;
        tiles.push({x, y, width, height});
        x += width;
      });
      index += count;
      y += height;
    }
    return {tiles, height: y};
  }

  const layouts = new WeakMap();
  function sceneLayout(items, w, h, mobile = false) {
    // One compact mosaic on every device; posters never become a second catalogue.
    const key = `${w}:${h}:${mobile}`;
    const cached = layouts.get(items);
    if (cached?.key === key) return cached.value;
    let value;
    {
      const padding = mobile ? 16 : GRID;
      const availableW = Math.max(1, w - padding * 2);
      const availableH = Math.max(1, h - padding * 2);
      let best = null;
      for (let rows = 1; rows <= Math.min(7, Math.max(1, Math.ceil(items.length / 2))); rows++) {
        const layout = tileLayout(items, Math.ceil(items.length / rows));
        const span = Math.min(availableW, availableH / (layout.height || 1));
        const area = span * span * layout.height;
        if (!best || area > best.area) best = {layout, span, area};
      }
      const {layout, span} = best;
      // The whole rectangle locks to the grid. Internal justified seams retain
      // exact image ratios instead of stretching posters to individual cells.
      const x = mobile ? (w-span)/2 : Math.round((w - span) / 2 / GRID) * GRID;
      const y = mobile ? (h-span*layout.height)/2 : Math.round((h - span * layout.height) / 2 / GRID) * GRID;
      const tiles = layout.tiles.map(tile => ({
        x: x + tile.x * span, y: y + tile.y * span,
        width: tile.width * span, height: tile.height * span
      }));
      value = {tiles, height: h, grid: GRID, mobile};
    }
    layouts.set(items, {key, value});
    return value;
  }

  // Six broad visual accents, including the landscape-format sixth poster.
  const desktopLeads = [
    [.03, .09, .66], [.29, .02, .42], [.51, .18, .53],
    [.77, .05, .63], [.22, .58, .41], [.60, .63, .34]
  ];
  const mobileLeads = [
    [.00, .03, .56], [.56, .02, .43], [.38, .30, .48],
    [.01, .51, .40], [.67, .59, .34]
  ];
  // Smaller supporting images arrive as one short wave behind the accents.
  const supporting = [
    [.01, .73, .17], [.42, .72, .21], [.92, .57, .18],
    [.37, .33, .18], [.67, .04, .19], [.11, .03, .18],
    [.87, .78, .17], [.13, .57, .18], [.50, .00, .14],
    [.03, .44, .15], [.80, .42, .16], [.60, .65, .17],
    [.32, .76, .16], [.50, .56, .15], [.68, .43, .16],
    [.19, .26, .16]
  ];
  function gridPosition(position, limit, size, padding) {
    const min = Math.ceil(padding / GRID) * GRID;
    const max = Math.floor((limit - size - padding) / GRID) * GRID;
    if (max < min) return Math.max(0, (limit - size) / 2);
    return clamp(Math.round(position / GRID) * GRID, min, max);
  }

  function pose(items, index, progress, w, h, appearance = 1, mobile = false) {
    const target = sceneLayout(items, w, h, mobile).tiles[index];
    const introHeight = mobile ? Math.min(560, h) : h;
    const leads = mobile ? mobileLeads : desktopLeads;
    const leading = index < leads.length;
    const point = leading ? leads[index] : supporting[(index - leads.length) % supporting.length];
    const ratio = items[index].width / items[index].height;
    const widthLimit = w * (mobile ? (leading ? .40 : .19) : (index === 5 ? .40 : leading ? .225 : .13));
    const fromW = Math.max(1, Math.min(introHeight * point[2] * ratio, widthLimit));
    const fromH = fromW / ratio;
    const fromX = gridPosition(point[0] * w, w, fromW, mobile ? 8 : 16);
    const fromY = gridPosition(point[1] * introHeight, introHeight, fromH, 8);
    const phase = ease(clamp(progress / (mobile ? .8 : .62)));
    // A rapid scroll cannot leave any final tile waiting for its entrance timer.
    const appearanceProgress = Math.max(appearance, clamp(progress / .36));
    const enter = leading ? 1 : revealEase(clamp((appearanceProgress - (index - leads.length) * .025) / .45));
    const scale = leading ? 1 : mix(.28, 1, enter);
    const width = mix(fromW, target.width, phase);
    const height = mix(fromH, target.height, phase);
    return {
      x: mix(fromX, target.x, phase) + width * (1 - scale) / 2,
      y: mix(fromY, target.y, phase) + height * (1 - scale) / 2,
      width: width * scale, height: height * scale,
      opacity: enter, radius: mix(mobile ? 10 : 16, mobile ? 4 : 0, phase),
      phase, layer: leading ? 2 : 1
    };
  }
  window.IRI_GEOMETRY = {clamp, mix, ease, tileLayout, sceneLayout, pose};
})();
