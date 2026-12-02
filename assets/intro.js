/* A single camera takes the live poster field into one pixel of the real IRI mark. */
(() => {
  'use strict';
  const geometry = window.IRI_INTRO_GEOMETRY;
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => {const t = clamp(value); return t * t * (3 - 2 * t);};
  const phosphorGreen = '#d0f254';

  // The live field and the repeating print are two exposures of the same tile.
  // Use one colour curve so the original tile cannot survive as a dark dot.
  function greenExposure(pitch) {
    return smooth(Math.log(50 / Math.max(1, pitch)) / Math.log(40));
  }

  function createTyper(element) {
    const text = element.textContent;
    const accessible = document.createElement('span');
    accessible.className = 'sr-only';
    accessible.textContent = text;
    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');
    const shown = document.createTextNode('');
    const remainder = document.createElement('span');
    remainder.style.visibility = 'hidden';
    remainder.textContent = text;
    visual.append(shown, remainder);
    element.replaceChildren(accessible, visual);
    let count = -1;
    return {length:text.length, write(length) {
      const next = Math.max(0, Math.min(text.length, length));
      if (next === count) return;
      count = next;
      shown.data = text.slice(0, count);
      remainder.textContent = text.slice(count);
    }, destroy() {element.textContent = text;}};
  }

  function drawCover(ctx, image, rectangle, sx, sy) {
    const x = rectangle.x * sx, y = rectangle.y * sy;
    const w = rectangle.width * sx, h = rectangle.height * sy;
    if (!image.complete || !image.naturalWidth || !w || !h) return;
    const fit = Math.max(w / image.naturalWidth, h / image.naturalHeight);
    const sw = w / fit, sh = h / fit;
    ctx.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
  }

  function posterTexture(ctx, images, view, width) {
    const texture = document.createElement('canvas');
    texture.width = width;
    texture.height = Math.max(1, Math.round(width * view.height / view.width));
    const paint = texture.getContext('2d', {alpha:false});
    paint.fillStyle = '#121311';
    paint.fillRect(0,0,texture.width,texture.height);
    images.forEach((img, i) => drawCover(paint, img, view.tiles[i], texture.width / view.width, texture.height / view.height));
    return {pattern:ctx.createPattern(texture, 'repeat'), width:texture.width, height:texture.height};
  }

  function mount(section, {reducedMotion, onInterfaceChange, effectsEnabled = () => true}) {
    const stage = section.querySelector('.intro-stage');
    const grid = section.querySelector('.intro-grid');
    const field = section.querySelector('.intro-posters');
    const links = [...field.querySelectorAll('.scene-poster')];
    const images = links.map(link => link.querySelector('img'));
    const items = images.map(image => ({
      width:Number(image.getAttribute('width')), height:Number(image.getAttribute('height'))
    }));
    const logo = section.querySelector('.intro-logo');
    const canvas = section.querySelector('.intro-pixels');
    const copy = section.querySelector('.intro-copy');
    const ctx = canvas.getContext('2d');
    const svg = logo.querySelector('.iri-logo');
    const pathData = svg.querySelector('path').getAttribute('d');
    // Isolate the short horizontal glitch from the scroll-driven camera pose.
    const face = document.createElement('div');
    face.className = 'logo-crt-face';
    logo.append(face);
    face.append(svg);
    const path = ctx && typeof Path2D === 'function' ? new Path2D(pathData) : null;
    const typers = [...copy.querySelectorAll('[data-intro-type]')].map(createTyper);
    const totalChars = typers.reduce((sum, part) => sum + part.length, 0);
    const extras = [...copy.children].filter(child => !child.hasAttribute('data-intro-type'));
    let view, textures, dpr, progress, appearance, lastInterface, staticMode;
    let entered, raf = 0, destroyed = false, posterPainted = false, imageRevision = 0;
    let lastPixelFrame = '', previousPose = '', currentZoomControls;
    let startedTyping, typingDirection = 1;
    let visibility = true;
    const seenLinks = [];
    const seenExtras = [];

    function interfaceState(visible) {
      if (visible === lastInterface) return;
      lastInterface = visible;
      onInterfaceChange(visible);
    }
    function exposeLink(i, exposed) {
      if (seenLinks[i] === exposed) return;
      seenLinks[i] = exposed;
      links[i].tabIndex = exposed ? 0 : -1;
      if (exposed) links[i].removeAttribute('aria-hidden');
      else links[i].setAttribute('aria-hidden', 'true');
    }
    function resetStaticStyles() {
      [field, grid, logo, canvas, copy, ...extras, ...links].forEach(node => node.removeAttribute('style'));
      links.forEach((link, i) => exposeLink(i, true));
      field.inert = false; copy.inert = false; copy.removeAttribute('aria-hidden');
      extras.forEach((extra, i) => {extra.inert = false; seenExtras[i] = undefined;});
      typers.forEach(typer => typer.write(typer.length));
    }
    function sectionsProgress() {
      return clamp(-section.getBoundingClientRect().top / Math.max(1, section.offsetHeight - stage.clientHeight));
    }
    function schedule() {
      if (!raf && !destroyed && !document.hidden) raf = requestAnimationFrame(update);
    }
    function resize() {
      if (destroyed) return;
      const nextStatic = reducedMotion.matches || !path || !links.length;
      if (nextStatic !== staticMode) {
        staticMode = nextStatic;
        section.classList.toggle('intro-static', staticMode);
        if (staticMode) {resetStaticStyles(); interfaceState(true);}
        seenExtras.length = 0; previousPose = ''; lastPixelFrame = ''; currentZoomControls = undefined;
      }
      if (staticMode) return;
      const width = stage.clientWidth, height = stage.clientHeight;
      if (!width || !height) return;
      const density = Math.min(window.devicePixelRatio || 1, 2, 2000 / Math.max(width, height));
      if (!view || width !== view.width || height !== view.height || density !== dpr) {
        view = geometry.layout(items, width, height);
        dpr = density; canvas.width = Math.round(width*dpr); canvas.height = Math.round(height*dpr);
        textures = null; lastPixelFrame = ''; previousPose = '';
      }
      update(performance.now());
    }
    function paintMosaic(frame) {
      const {zoom, camera, logo:mark} = frame;
      if (zoom <= 0 || frame.logoOpacity > 0) {
        if (posterPainted) ctx.clearRect(0,0,view.width,view.height);
        posterPainted = false; lastPixelFrame = '';
        return;
      }
      const key = [progress, imageRevision, effectsEnabled()].join(':');
      if (key === lastPixelFrame) return;
      lastPixelFrame = key; posterPainted = true;
      const {width:w, height:h} = view;
      if (!textures) textures = [posterTexture(ctx,images,view,192),posterTexture(ctx,images,view,28)];
      const pitch = Math.max(w,h) * camera.scale;
      const cx = camera.x + w * camera.scale / 2, cy = camera.y + h * camera.scale / 2;
      const units = mark.width / 228 * pitch;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h);
      ctx.save();
      const left = cx - units * 94, top = cy - units * 40;
      const signal = effectsEnabled() ? smooth(Math.log(16 / pitch) / Math.log(8)) : 0;
      if (signal > 0) {
        // The ghosts track the screen in CSS pixels, independently of the camera zoom.
        ctx.globalAlpha = signal;
        for (const [offset, colour] of [[4, 'rgba(0,214,255,.5)'], [-4, 'rgba(255,46,92,.55)']]) {
          ctx.setTransform(dpr * units, 0, 0, dpr * units, dpr * (left + offset), dpr * top);
          ctx.fillStyle = colour;
          ctx.fill(path);
        }
        ctx.setTransform(dpr,0,0,dpr,0,0);
      }
      // When very close, the whole viewport lies inside the central letter stroke.
      // Avoid feeding a million-pixel clipping path to the compositor.
      if (units * 10 < Math.max(w,h)) {
        ctx.translate(cx,cy); ctx.scale(units,units); ctx.translate(-94,-40);
        ctx.clip(path); ctx.setTransform(dpr,0,0,dpr,0,0);
      }
      ctx.fillStyle = phosphorGreen;
      ctx.globalAlpha = 1;
      ctx.fillRect(0,0,w,h);
      const pigment = greenExposure(pitch);
      const texture = textures[pitch > 65 ? 0 : 1];
      if (texture.pattern && pigment < .999) {
        const matrix = new DOMMatrix().translate(camera.x,camera.y)
          .scale(w * camera.scale / texture.width, h * camera.scale / texture.height);
        texture.pattern.setTransform(matrix);
        ctx.globalAlpha = 1 - pigment;
        ctx.fillStyle = texture.pattern;
        ctx.fillRect(0,0,w,h);
      }
      if (signal > 0) {
        // Two lit rows and one dark row. The clip above confines the raster to the mark.
        const firstRow = (top + 2) % 3 - 3;
        ctx.fillStyle = 'rgba(0,0,0,.22)';
        ctx.globalAlpha = signal;
        ctx.beginPath();
        for (let row = firstRow; row < h; row += 3) ctx.rect(0, row, w, 1);
        ctx.fill();
      }
      ctx.restore();
    }
    function applyPosters(frame) {
      const {camera} = frame;
      const canPick = camera.scale > .23 && frame.zoom < .27;
      if (currentZoomControls !== canPick) {
        field.inert = !canPick;
        currentZoomControls = canPick;
      }
      const poseKey = Math.min(progress,.25).toFixed(5) + ':' + appearance.toFixed(4) + ':' + canPick;
      if (poseKey !== previousPose) {
        previousPose = poseKey;
        links.forEach((link, i) => {
          const p = geometry.pose(view, i, progress, appearance);
          link.style.transform = 'translate3d('+p.x+'px,'+p.y+'px,0)';
          link.style.width = p.width+'px'; link.style.height = p.height+'px';
          link.style.opacity = p.opacity;
          link.style.visibility = p.opacity < .001 ? 'hidden' : 'visible';
          link.style.zIndex = view.scattered[i].accent ? 2 : 1;
          exposeLink(i, canPick && p.opacity > .15);
        });
      }
      field.style.transform = 'translate3d('+camera.x+'px,'+camera.y+'px,0) scale('+camera.scale+')';
      const pitch = Math.max(view.width, view.height) * camera.scale;
      field.style.setProperty('--source-pigment', greenExposure(pitch));
      // At this magnification the very same tile, at exactly these coordinates,
      // is already present in the repeat beneath it. Hand off before it is subpixel.
      field.style.opacity = 1 - smooth((30 - pitch) / 24);
      field.style.visibility = frame.logoOpacity >= 1 ? 'hidden' : 'visible';
    }
    function applyCopy(typed) {
      copy.style.visibility = typed > 0 ? 'visible' : 'hidden';
      copy.inert = typed <= 0;
      if (typed > 0) copy.removeAttribute('aria-hidden'); else copy.setAttribute('aria-hidden','true');
      let remaining = Math.floor(typed * totalChars);
      for (const typer of typers) {typer.write(remaining); remaining -= typer.length;}
      extras.forEach((extra, i) => {
        const opacity = extra.matches('a,button') ? smooth((typed - .91) / .09) : smooth(typed / .1);
        extra.style.opacity = opacity;
        const inert = opacity < .98;
        if (seenExtras[i] !== inert) {extra.inert = inert; seenExtras[i] = inert;}
      });
    }
    function update(now) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (destroyed || staticMode || !view) return;
      const next = sectionsProgress();
      if (progress !== undefined && Math.abs(next - progress) > .00001) typingDirection = Math.sign(next-progress);
      progress = next;
      const frame = geometry.frame(view, progress);
      interfaceState(frame.interfaceVisible);
      // Deep links get the correct header without starting offscreen image or type animations.
      if (!visibility && progress >= 1 && previousPose !== '') return;
      if (entered === undefined) entered = now;
      appearance = progress >= .19 ? 1 : clamp((now - entered - 580) / 980);
      applyPosters(frame);
      grid.style.opacity = frame.gridOpacity;
      // Grid lines follow the camera for the brief interval before they disappear into the dark.
      grid.style.backgroundSize = Math.max(1,32*frame.camera.scale)+'px '+Math.max(1,32*frame.camera.scale)+'px';
      grid.style.backgroundPosition = frame.camera.x+'px '+frame.camera.y+'px';
      const mark = frame.logo;
      logo.style.width = mark.width+'px'; logo.style.height = mark.height+'px';
      logo.style.transform = 'translate3d('+mark.x+'px,'+mark.y+'px,0)';
      // Both renderers meet at the same one-pixel camera pose. Crossfading two
      // translucent copies here would briefly dim the entire lime silhouette.
      const settled = frame.logoOpacity > 0;
      logo.style.opacity = settled ? 1 : 0;
      logo.classList.toggle('logo-on-air', settled);
      paintMosaic(frame);
      let typed = frame.copyProgress;
      if (typed <= 0 || typingDirection < 0) startedTyping = undefined;
      else if (typed < 1) {
        // A reader pausing on this frame still gets the rest of the sentence.
        // Scrolling ahead finishes it early; scrolling back rewinds it.
        if (startedTyping === undefined) startedTyping = now - typed * 2400;
        typed = Math.max(typed, clamp((now - startedTyping) / 2400));
      }
      applyCopy(typed);
      if (visibility && (appearance < 1 || (typed > 0 && typed < 1 && typingDirection > 0))) schedule();
    }
    function imageReady() {textures = null; imageRevision++; schedule();}
    function visibilityChange() {
      if (document.hidden) {cancelAnimationFrame(raf); raf=0;}
      else schedule();
    }
    function goToPosters({behavior = 'smooth'} = {}) {
      if (staticMode) {field.scrollIntoView({behavior:'instant'}); return;}
      const top = window.scrollY + section.getBoundingClientRect().top;
      window.scrollTo({top:top + (section.offsetHeight - stage.clientHeight) * geometry.wallStop, behavior});
    }
    section.classList.add('intro-enhanced');
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    const io = new IntersectionObserver(entries => {visibility = entries[0].isIntersecting; schedule();});
    io.observe(stage);
    images.forEach(image => image.addEventListener('load',imageReady));
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',resize);
    document.addEventListener('visibilitychange',visibilityChange);
    reducedMotion.addEventListener('change',resize);
    resize();
    return {goToPosters, refresh:resize, destroy() {
      destroyed = true; cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      window.removeEventListener('scroll',schedule); window.removeEventListener('resize',resize);
      document.removeEventListener('visibilitychange',visibilityChange); reducedMotion.removeEventListener('change',resize);
      images.forEach(image => image.removeEventListener('load',imageReady));
      typers.forEach(typer => typer.destroy());
      logo.replaceChild(svg, face);
      resetStaticStyles();
      section.classList.remove('intro-enhanced','intro-static');
    }};
  }
  window.IRI_INTRO = {mount};
})();
