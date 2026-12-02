(() => {
  'use strict';
  const data = window.IRI_CONTENT;
  const root = document.getElementById('app');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = selector => document.querySelector(selector);
  let lang = new URL(location.href).searchParams.get('lang') === 'en' ? 'en' : 'ru';
  let effects = true, intro = null, reveals = null, opened = null, opener = null, returnHash = '';
  let globe = null, atlasGroup = 'pilot';
  const atlasGroups = window.IRI_RENDER.atlasGroups;
  const atlasSelection = {};

  function syncEffects() {
    const enabled = effects;
    document.body.classList.toggle('quiet', !enabled);
    document.body.classList.toggle('reduce-motion', reduce.matches);
    const button = $('[data-action="effects"]');
    button.setAttribute('aria-pressed', String(enabled));
    button.querySelector('.fx-state').textContent = enabled ? 'ON' : 'OFF';
    intro?.refresh();
    reveals?.refresh();
  }
  function filterMarkets(filter) {
    for (const button of document.querySelectorAll('[data-market-filter]')) {
      button.setAttribute('aria-pressed', String(button.dataset.marketFilter === filter));
    }
    for (const card of document.querySelectorAll('[data-market-regions]')) {
      card.hidden = filter !== 'all' && !card.dataset.marketRegions.split(' ').includes(filter);
    }
  }

  function selectPlace(id, animate = true) {
    const roadmap = data[lang].roadmap;
    const group = atlasGroups.find(key => roadmap[key].some(place => place.id === id));
    if (!group || !globe) return;
    const places = roadmap[group];
    const place = places.find(item => item.id === id);
    const chooser = $('#atlas-place');
    if (chooser.dataset.group !== group) {
      chooser.innerHTML = window.IRI_RENDER.atlasOptions(places);
      chooser.dataset.group = group;
    }
    atlasGroup = group;
    atlasSelection[group] = id;
    chooser.value = id;
    $('.atlas-navigate').hidden = $('.atlas-choose').hidden = places.length < 2;
    for (const button of document.querySelectorAll('[data-atlas-group]')) {
      button.setAttribute('aria-pressed', String(button.dataset.atlasGroup === group));
    }
    $('#atlas-detail').innerHTML = window.IRI_RENDER.atlasDetail(roadmap, group, place);
    $('#market-globe').setAttribute('aria-label', roadmap.globe.label + ' · ' + (place.city ? place.name + ' · ' + place.city : place.market || place.name));
    globe.select(id, {animate});
  }

  function mountAtlas(restoring) {
    const roadmap = data[lang].roadmap;
    const stage = $('.atlas-stage');
    if (!window.IRI_GLOBE || !window.IRI_WORLD) return;
    const places = atlasGroups.flatMap(group => roadmap[group].map(place => ({
      ...window.IRI_GLOBE_PLACES[place.id], id: place.id, group, label: place.city || place.market || place.name
    })));
    stage.hidden = false;
    globe = window.IRI_GLOBE.mount($('#market-globe'), {
      getPlaces: () => places, onPick: selectPlace, reducedMotion: reduce
    });
    if (!globe) { stage.hidden = true; return; }
    $('.atlas-modes').hidden = false;
    $('#roadmap').classList.add('atlas-ready');
    for (const button of document.querySelectorAll('[data-atlas-card]')) {
      button.hidden = false;
      button.previousElementSibling.hidden = true;
    }
    $('#atlas-place').addEventListener('change', event => selectPlace(event.target.value));
    selectPlace(atlasSelection[atlasGroup] || roadmap[atlasGroup][0].id, !restoring);
  }

  function render(replace = true) {
    const marketFilter = $('[data-market-filter][aria-pressed="true"]')?.dataset.marketFilter ?? 'all';
    const practicesOpen = $('.market-practices')?.open ?? false;
    const hadGlobe = Boolean(globe);
    const directoryOpen = hadGlobe && $('.market-directory').open;
    globe?.destroy();
    globe = null;
    intro?.destroy();
    reveals?.destroy();
    intro = reveals = null;
    if (opened) close(false, false);
    if (replace) root.innerHTML = window.IRI_RENDER.page(lang);
    document.documentElement.lang = lang;
    document.title = data[lang].meta.title;
    $('meta[name="description"]').content = data[lang].meta.description;
    $('.market-practices').open = practicesOpen;
    mountAtlas(hadGlobe);
    if (globe) $('.market-directory').open = directoryOpen;
    $('.market-filters').hidden = false;
    filterMarkets(marketFilter);
    $('[data-action="copy-email"]').hidden = false;
    syncEffects();
    intro = window.IRI_INTRO.mount($('#top'), {
      reducedMotion: reduce, effectsEnabled: () => effects, onInterfaceChange: setInterface
    });
    reveals = window.IRI_REVEALS.mount(root, {reducedMotion: reduce, effectsEnabled: () => effects});
    const dialog = $('#poster-dialog');
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) close();
    });
  }
  function show(id, trigger=null, changeURL=true) {
    const list = data[lang].projects.items, p = list.find(item => item.id===id);
    if (!p) return;
    if (!opened) {
      opener = trigger || document.getElementById('scene-'+id);
      returnHash = location.hash.startsWith('#project-') || location.hash === '#portfolio' ? '#projects' : location.hash || '#projects';
    }
    opened = id;
    $('#dialog-title').textContent = p.title;
    const image = $('#full-poster'); image.src = p.image; image.alt = p.title;
    $('#poster-count').textContent = (list.indexOf(p)+1)+' / '+list.length;
    if (!$('#poster-dialog').open) { $('#poster-dialog').showModal(); document.body.style.overflow='hidden'; }
    if (changeURL && location.hash !== '#project-'+id) {
      const url = new URL(location.href); url.hash = 'project-'+id; history.pushState(null,'',url);
    }
  }
  function close(restore=true, rewriteURL=true) {
    $('#poster-dialog')?.close(); document.body.style.overflow=''; opened=null;
    if (rewriteURL && location.hash.startsWith('#project-')) {
      const url = new URL(location.href); url.hash=returnHash; history.replaceState(null,'',url);
    }
    if (restore) (opener?.isConnected ? opener : $('#projects'))?.focus({preventScroll:true});
    opener=null; intro?.refresh();
  }
  function adjacent(direction) {
    const list=data[lang].projects.items, index=list.findIndex(p=>p.id===opened);
    show(list[(index+direction+list.length)%list.length].id,null,false);
    const url=new URL(location.href); url.hash='project-'+opened; history.replaceState(null,'',url);
  }

  function setInterface(visible) {
    const header = $('.site-header');
    document.body.classList.toggle('intro-interface-hidden', !visible);
    header.inert = !visible;
    if (!visible && header.classList.contains('nav-open')) setMenu(false);
  }

  function setMenu(open) {
    $('.site-header').classList.toggle('nav-open', open);
    $('[data-action="menu"]').setAttribute('aria-expanded', String(open));
  }

  async function copyEmail() {
    const email = $('#contact-email');
    const status = $('#copy-status');
    const {copied, selected} = data[lang].contact;
    try {
      await navigator.clipboard.writeText(window.IRI_CONTACT.email);
      status.textContent = copied;
    } catch {
      const selection = window.getSelection();
      if (!email.isConnected || !selection) return;
      const range = document.createRange();
      range.selectNodeContents(email);
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = selected;
    }
  }

  document.addEventListener('click', event => {
    const el=event.target.closest('a,button'); if (!el) return;
    if (el.getAttribute('href') === '#projects' && intro && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
      event.preventDefault();
      if (location.hash !== '#projects') history.pushState(null, '', '#projects');
      setMenu(false);
      intro.goToPosters({behavior:reduce.matches ? 'instant' : 'smooth'});
      return;
    }
    const hash = el.getAttribute('href');
    const destination = globe && atlasLocation(hash);
    if (destination && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) {
      event.preventDefault();
      if (location.hash !== hash) history.pushState(null, '', hash);
      setMenu(false);
      selectPlace(destination);
      $('#pilot').focus({preventScroll:true});
      $('#roadmap').scrollIntoView({behavior:reduce.matches ? 'instant' : 'smooth'});
      return;
    }
    if (el.dataset.lang) {
      const savedY=scrollY, id=opened, openerId=opener?.id, savedReturn=returnHash;
      lang=el.dataset.lang;
      const url=new URL(location.href); url.searchParams.set('lang',lang); history.replaceState(null,'',url);
      render();
      if (id) { show(id,document.getElementById(openerId),false); returnHash=savedReturn; }
      else requestAnimationFrame(() => {
        scrollTo({top: savedY, behavior: 'instant'});
        const languageButton = $(`[data-lang="${lang}"]`);
        const focus = languageButton.getClientRects().length ? languageButton : $('[data-action="menu"]');
        focus.focus({preventScroll: true});
      });
      return;
    }
    if (el.dataset.marketFilter) {
      filterMarkets(el.dataset.marketFilter);
      return;
    }
    if (globe && el.dataset.atlasGroup) {
      const group = el.dataset.atlasGroup;
      selectPlace(atlasSelection[group] || data[lang].roadmap[group][0].id);
      return;
    }
    if (globe && el.dataset.atlasStep) {
      const places = data[lang].roadmap[atlasGroup];
      const index = places.findIndex(place => place.id === atlasSelection[atlasGroup]);
      selectPlace(places[(index + Number(el.dataset.atlasStep) + places.length) % places.length].id);
      return;
    }
    if (globe && el.hasAttribute('data-atlas-reset')) {
      selectPlace(atlasSelection[atlasGroup]);
      return;
    }
    if (globe && el.dataset.atlasCard) {
      selectPlace(el.dataset.atlasCard);
      $('#atlas-place').focus({preventScroll:true});
      $('#roadmap').scrollIntoView({behavior: reduce.matches ? 'instant' : 'smooth', block:'start'});
      return;
    }
    if (el.dataset.project) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
      event.preventDefault(); show(el.dataset.project,el); return;
    }
    const action=el.dataset.action;
    if (action==='effects') { effects=!effects; syncEffects(); }
    if (action==='menu') {
      const open = el.getAttribute('aria-expanded') === 'false';
      setMenu(open);
      if (open && event.detail === 0) $('#nav a').focus();
    }
    if (action==='copy-email') void copyEmail();
    if (action==='close') close();
    if (action==='previous') adjacent(-1);
    if (action==='next') adjacent(1);
    if (el.getAttribute('href')?.startsWith('#')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (opened && ['ArrowLeft','ArrowRight'].includes(event.key)) { event.preventDefault(); adjacent(event.key==='ArrowRight'?1:-1); }
    else if (event.key==='Escape' && $('.site-header').classList.contains('nav-open')) {
      setMenu(false);
      $('[data-action="menu"]').focus();
    }
  });
  function atlasLocation(hash) {
    const roadmap = data[lang].roadmap;
    if (hash === '#pilot' || hash === '#roadmap') return roadmap.pilot[0].id;
    if (hash === '#markets') return atlasSelection.markets || roadmap.markets[0].id;
    if (hash?.startsWith('#market-')) return roadmap.markets.find(place => '#market-' + place.id === hash)?.id;
    return null;
  }
  function restoreFragment(initial = false) {
    let hash = location.hash;
    if (hash === '#portfolio') {
      const url = new URL(location.href);
      url.hash = 'projects';
      history.replaceState(null, '', url);
      hash = '#projects';
    }
    if (hash.startsWith('#project-')) { show(hash.slice(9), null, false); return; }
    if (opened) close(true, false);
    if (hash === '#projects') { intro?.goToPosters({behavior:'instant'}); return; }
    const destination = globe && atlasLocation(hash);
    if (destination) {
      if (atlasSelection[atlasGroup] !== destination) selectPlace(destination);
      $('#roadmap').scrollIntoView({behavior:'instant'});
      return;
    }
    if (initial && hash) document.getElementById(hash.slice(1))?.scrollIntoView({behavior:'instant'});
  }
  window.addEventListener('hashchange', () => restoreFragment());
  window.addEventListener('pageshow', () => intro?.refresh());
  reduce.addEventListener('change', syncEffects);
  try {
    render(lang !== document.documentElement.lang);
    requestAnimationFrame(() => restoreFragment(true));
  } finally {
    document.documentElement.classList.remove('intro-pending');
  }
})();
