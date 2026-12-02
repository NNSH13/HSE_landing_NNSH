(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
  const logo = () => `<svg viewBox="0 0 228 80" class="iri-logo" aria-hidden="true"><path fill="currentColor" d="M0 0h23v43L48 0h23v80H48V37L23 80H0zM82 0h38q34 0 34 29t-34 29h-15v22H82zm23 20v18h14q12 0 12-9t-12-9zM157 0h23v43l25-43h23v80h-23V37l-25 43h-23z"/></svg>`;
  const arrow = direction => `<span aria-hidden="true">${direction}</span>`;
  const atlasGroups = ['pilot', 'markets', 'practices'];

  function atlasOptions(items) {
    return items.map(item => `<option value="${esc(item.id)}">${esc(item.market || item.name)}</option>`).join('');
  }

  function atlasDetail(roadmap, group, place) {
    const market = group === 'markets';
    const context = market ? place.regions.map(id => roadmap.regions[id]).join(' · ') : place.city || place.market;
    return `<p class="atlas-context mono">${esc(context)}</p>
      <h3>${esc(market ? roadmap.globe.marketDetail : place.title || place.name)}</h3>
      <p class="atlas-description">${esc(place.text)}</p>`;
  }

  function atlas(roadmap, ru) {
    const ui = roadmap.globe;
    return `<div class="atlas" id="atlas-view">
      <div class="atlas-stage" hidden>
        <canvas id="market-globe" role="img" aria-label="${esc(ui.label)}"></canvas>
        <div class="atlas-underlay">
          <span>${ru ? 'Потяните, чтобы повернуть' : 'Drag to rotate'}</span>
          <button type="button" data-atlas-reset aria-label="${esc(ui.reset)}" title="${esc(ui.reset)}">◎</button>
        </div>
      </div>
      <div class="atlas-panel">
        <div class="atlas-modes" hidden role="group" aria-label="${esc(ui.label)}">
          ${atlasGroups.map(group => `<button type="button" data-atlas-group="${group}" aria-pressed="${group === 'pilot'}" aria-controls="atlas-place atlas-detail">
            <i class="atlas-hatch hatch-${group}" aria-hidden="true"></i>${esc(ui[group])}</button>`).join('')}
        </div>
        <label class="atlas-choose mono" for="atlas-place" hidden>${esc(ui.choose)}</label>
        <div class="atlas-navigate" hidden>
          <div class="atlas-select"><select id="atlas-place" aria-controls="atlas-detail">${atlasOptions(roadmap.pilot)}</select></div>
          <button type="button" data-atlas-step="-1" aria-label="${esc(ui.previous)}" title="${esc(ui.previous)}">←</button>
          <button type="button" data-atlas-step="1" aria-label="${esc(ui.next)}" title="${esc(ui.next)}">→</button>
        </div>
        <article id="atlas-detail" class="atlas-detail" aria-live="polite" aria-atomic="true">
          ${atlasDetail(roadmap, 'pilot', roadmap.pilot[0])}
        </article>
      </div>
    </div>`;
  }

  function cardTitle(place) {
    return `<h3><span class="card-static">${esc(place.name)}</span><button type="button" data-atlas-card="${esc(place.id)}" aria-controls="atlas-view" hidden>${esc(place.name)} ${arrow('↗')}</button></h3>`;
  }

  function marketSection(roadmap, ru) {
    const filters = [['all', roadmap.allLabel], ...Object.entries(roadmap.regions)];
    return `<section id="roadmap" class="section wrap" data-interface-reveal aria-labelledby="roadmap-title">
      <div class="atlas-layout" id="pilot" tabindex="-1">
        <header class="market-heading">
          <h2 id="roadmap-title" data-type-reveal>${esc(roadmap.title)}</h2>
          <p data-type-reveal>${esc(roadmap.intro)}</p>
        </header>
        ${atlas(roadmap, ru)}
      </div>
        <details class="market-directory" id="markets" open>
        <summary>${esc(roadmap.globe.marketsTitle)}</summary>
        <div class="market-filters" role="group" aria-label="${esc(roadmap.filterLabel)}" hidden>
          ${filters.map(([id, label]) => `<button type="button" class="mono" data-market-filter="${esc(id)}" aria-controls="market-list" aria-pressed="${id === 'all'}">${esc(label)}</button>`).join('')}
        </div>
        <ul id="market-list" class="market-grid" role="list">
          ${roadmap.markets.map(market => `<li id="market-${esc(market.id)}" class="market-card" data-market-regions="${esc(market.regions.join(' '))}">
            <p class="market-region mono">${esc(market.regions.map(id => roadmap.regions[id]).join(' · '))}</p>
            ${cardTitle(market)}
            <p>${esc(market.text)}</p>
          </li>`).join('')}
        </ul>
        </details>
        <details class="market-practices">
          <summary>${esc(roadmap.practicesTitle)}</summary>
          <ul class="market-grid" role="list">
            ${roadmap.practices.map(practice => `<li id="practice-${esc(practice.id)}" class="market-card">
              <p class="market-region mono">${esc(practice.market)}</p>
              ${cardTitle(practice)}
              <p>${esc(practice.text)}</p>
            </li>`).join('')}
          </ul>
        </details>
        <p class="market-transition">${esc(roadmap.transition)}</p>
      </section>`;
  }

  function page(lang = 'ru') {
    const c = window.IRI_CONTENT[lang];
    const {email, site} = window.IRI_CONTACT;
    const {contact, hero, roadmap, nextStage, footer} = c;
    const ru = lang === 'ru';
    const ui = ru ? {
      skip: 'Пропустить заставку', menu: 'Меню', close: 'Закрыть', prev: 'Назад', next: 'Далее',
      home: 'ИРИ — главная', brand: 'Институт развития интернета', languages: 'Язык',
      effects: 'Аналоговые эффекты', posters: 'Проекты при поддержке ИРИ'
    } : {
      skip: 'Skip intro', menu: 'Menu', close: 'Close', prev: 'Previous', next: 'Next',
      home: 'IRI — home', brand: 'Institute for Internet Development', languages: 'Language',
      effects: 'Analogue effects', posters: 'Projects supported by IRI'
    };
    const cta = esc(contact.cta);
    const mailto = `mailto:${email}?subject=${encodeURIComponent(contact.subject)}&body=${encodeURIComponent(contact.body)}`;
    const cities = c.cities.map((city, index) => `<a href="#${city.place ? `market-${esc(city.place)}` : esc(city.target)}" title="${esc(city.status)}">
      ${arrow(index < 2 ? '✳' : '+')} ${esc(city.name)}<span class="sr-only"> · ${esc(city.status)}</span>
    </a>`).join('');
    const posters = c.projects.items.map((item, index) => `
      <a class="scene-poster" id="scene-${item.id}" href="${item.image}" data-project="${item.id}"
        aria-label="${esc(item.title)}" title="${esc(item.title)}"><img src="${item.thumb}" alt=""
        width="${item.width}" height="${item.height}" decoding="async" loading="${index < 6 ? 'eager' : 'lazy'}"></a>`).join('');

    return `<a href="#roadmap" class="skip">${ui.skip}</a>
    <header class="site-header">
      <div class="cities wrap mono">${cities}</div>
      <div class="nav-row wrap">
        <a class="small-brand" href="#top" aria-label="${ui.home}">${logo()}</a>
        <div id="menu-panel" class="menu-panel">
          <nav id="nav" aria-label="${ui.menu}">${c.nav.map(item => `<a href="#${esc(item.id)}">${esc(item.label)}</a>`).join('')}<a class="partner-nav" href="#partnership">${ru ? 'Партнёрство' : 'Partnership'}</a></nav>
          <div class="controls mono">
            <div class="languages" role="group" aria-label="${ui.languages}">
              <button data-lang="ru" lang="ru" aria-label="Русский" aria-pressed="${ru}">RU</button>
              <button data-lang="en" lang="en" aria-label="English" aria-pressed="${!ru}">EN</button>
            </div>
            <button data-action="effects" class="fx-switch" aria-pressed="true" aria-label="${ui.effects}">VHS <span class="fx-state">ON</span></button>
          </div>
        </div>
        <div class="header-actions">
          <a class="header-cta" href="#contact">${cta}</a>
          <button class="menu-toggle" data-action="menu" aria-label="${ui.menu}" aria-controls="menu-panel" aria-expanded="false">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 8h16M4 16h16" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </button>
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1">
      <section id="top" class="intro" aria-label="${esc(hero.eyebrow)}">
        <div class="intro-stage">
          <div class="intro-grid" aria-hidden="true"></div>
          <div id="projects" class="intro-posters" role="group" tabindex="-1" aria-label="${ui.posters}">${posters}</div>
          <div class="intro-logo" aria-hidden="true">${logo()}</div>
          <canvas class="intro-pixels" aria-hidden="true"></canvas>
          <div class="intro-copy">
            <span class="intro-extra eyebrow mono">${esc(hero.eyebrow)}</span>
            <h1 id="intro-title" data-intro-type>${esc(hero.title)}</h1>
            <p data-intro-type>${esc(hero.lead)}</p>
            <a class="button primary" href="#contact">${cta} ${arrow('↘')}</a>
          </div>
        </div>
      </section>
      ${marketSection(roadmap, ru)}
      <section id="model" class="next-stage wrap" data-interface-reveal aria-labelledby="next-stage-title">
        <h2 id="next-stage-title" data-type-reveal>${esc(nextStage.title)}</h2>
        <p data-type-reveal>${esc(nextStage.text)}</p>
      </section>
      <section id="partnership" class="section partnership" data-interface-reveal aria-labelledby="contact-title">
        <div class="wrap">
          <div id="contact" class="contact" tabindex="-1">
            <div class="contact-copy">
              <h2 id="contact-title" data-type-reveal>${esc(contact.title)}</h2>
              <p data-type-reveal>${esc(contact.intro)}</p>
            </div>
            <div class="contact-actions">
              <a class="button primary" href="${esc(mailto)}">${cta} ${arrow('↗')}</a>
              <div class="contact-address">
                <span class="sr-only">${esc(contact.label)}</span>
                <span id="contact-email" class="mono">${email}</span>
                <button class="copy-email" data-action="copy-email" hidden>${esc(contact.copy)}</button>
              </div>
              <p id="copy-status" class="contact-status" role="status"></p>
            </div>
          </div>
        </div>
      </section>
    </main>
    <footer class="wrap footer">
      <span>${esc(footer.credit)}</span>
      <a href="${esc(site)}">${esc(footer.site)} ${arrow('↗')}</a>
      <a href="#top">${arrow('↑')} ${esc(footer.top)}</a>
    </footer>
    <dialog id="poster-dialog" aria-labelledby="dialog-title">
      <div class="dialog-header">
        <h2 id="dialog-title"></h2>
        <button data-action="close" class="button" autofocus>${ui.close} ×</button>
      </div>
      <img id="full-poster" alt="">
      <div class="dialog-controls">
        <button class="button" data-action="previous">← ${ui.prev}</button>
        <span id="poster-count" class="mono" aria-live="polite"></span>
        <button class="button" data-action="next">${ui.next} →</button>
      </div>
    </dialog>`;
  }

  window.IRI_RENDER = {page, esc, atlasGroups, atlasOptions, atlasDetail};
})();
