(() => {
  const NF = globalThis.NaverFocus;
  if (!NF || NF.googleSearch) return;
  let settings, state;
  const ID = 'nf-google-results';
  const googleURL = (query, page = 0) => `https://www.google.com/search?${new URLSearchParams({q: query, hl: 'ko', start: String(page * 10)})}`;
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function link(text, href, cls = '') {
    const el = node('a', cls, text); el.href = href; return el;
  }
  function wordmark() {
    const el = node('span', 'nfg-wordmark'); el.setAttribute('aria-label', 'Google');
    [...'Google'].forEach((letter, i) => { const span = node('span', `nfg-letter-${i}`, letter); span.setAttribute('aria-hidden', 'true'); el.append(span); });
    return el;
  }
  function context() {
    if (!['search.naver.com', 'm.search.naver.com'].includes(location.hostname) || location.pathname !== '/search.naver') return null;
    const url = new URL(location.href), q = url.searchParams.get('query')?.trim(), where = url.searchParams.get('where');
    if (!q || q.length > 500 || (where && !['nexearch', 'm', 'nsearch'].includes(where)) || url.searchParams.get('nf_engine') === 'naver') return null;
    const raw = Number(url.searchParams.get('nf_google_page') || 0);
    return { q, page: Number.isInteger(raw) && raw >= 0 && raw <= 9 ? raw : 0, key: url.pathname + url.search };
  }
  function navURL(page, native = false) {
    const url = new URL(location.href); url.searchParams.delete('nf_google_page'); url.searchParams.delete('nf_engine');
    if (native) url.searchParams.set('nf_engine', 'naver');
    else if (page) url.searchParams.set('nf_google_page', String(page));
    return url.href;
  }
  // Parse into an inert template; never copy Google's HTML, scripts or styles into the page.
  function destination(raw, depth = 0) {
    if (depth > 3) return null;
    try {
      const u = new URL(raw, 'https://www.google.com');
      if (u.hostname === 'www.google.com' && u.pathname === '/url') return destination(u.searchParams.get('q') || u.searchParams.get('url') || '', depth + 1);
      if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || !raw) return null;
      if (/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && /^\/(search|sorry|preferences|setprefs|url|aclk)(\/|$)/.test(u.pathname)) return null;
      return u;
    } catch (_) { return null; }
  }
  const clean = (text, max) => (text || '').replace(/\s+/g, ' ').trim().slice(0, max);
  function parse(html) {
    const template = document.createElement('template'); template.innerHTML = html;
    const doc = template.content;
    if (doc.querySelector('form[action*="sorry"], #captcha-form, form[action*="consent.google"]')) return [];
    const seen = new Set(), results = [];
    const headings = doc.querySelectorAll('#search h3, #rso h3, #main h3, a h3');
    for (const h of headings) {
      const a = h.closest('a') || h.querySelector('a');
      const u = destination(a?.getAttribute('href'));
      const title = clean(h.textContent, 300);
      if (!u || !title || seen.has(u.href)) continue;
      // Skip advertising sections when identifiable.
      if (h.closest('#tads, #tadsb, [data-text-ad], [data-ta-slot], [data-ad-client], [aria-label="Ads"], [aria-label="광고"]')) continue;
      let block = h.closest('.MjjYud, .g, .Gx5Zad, .ezO2md, [data-sokoban-container]');
      if (!block) {
        block = a.parentElement;
        for (let i = 0; block?.parentElement && i < 2; i++) {
          if (block.parentElement.querySelectorAll('h3').length !== 1) break;
          block = block.parentElement;
        }
      }
      const snippet = block?.querySelector('.VwiC3b, .IsZvec, .yXK7lf, .BNeawe.s3v9rd, [data-sncf], [data-content-feature="1"]');
      seen.add(u.href); results.push({ title, url: u.href, domain: u.hostname.replace(/^www\./, ''), snippet: clean(snippet?.textContent, 500) });
      if (results.length >= 15) break;
    }
    return results;
  }
  function restore(s) { if (s?.target) s.target.removeAttribute('data-nfg-native-hidden'); }
  function unmount() { if (state) { restore(state); state.root.remove(); state = null; } }
  function findTarget() {
    const content = document.querySelector('#content');
    const main = document.querySelector('#main_pack, #mainpack');
    if (content && main && content.contains(main) && !content.querySelector('input[name="query"], #search_area, #lnb, #header')) return content;
    return main || null;
  }
  function build(ctx, target) {
    const root = node('section', 'nfg-root'); root.id = ID; root.setAttribute('data-nf-owned', '1'); root.setAttribute('aria-label', 'Google 웹 검색 결과');
    const hero = node('header', 'nfg-hero');
    const brand = node('div', 'nfg-brand'); brand.append(node('span', 'nfg-naver', 'NAVER FOCUS'), node('span', 'nfg-brand-sep', '/'), node('span', 'nfg-engine', 'SEARCH REIMAGINED'));
    const eyebrow = node('div', 'nfg-eyebrow', '새로운 웹 검색 엔진');
    const heading = node('h1', 'nfg-heading'); heading.append(wordmark(), node('span', '', '로 검색합니다.'));
    const sub = node('p', 'nfg-sub', '익숙한 네이버 화면, 새로운 검색 엔진. 이제 웹 검색은 Google을 기본으로 사용합니다.');
    const note = node('p', 'nfg-note', 'Naver Focus 확장 기능 · 검색어가 Google에 전송됩니다.');
    const actions = node('div', 'nfg-actions'); actions.append(link('Google에서 직접 검색 ↗', googleURL(ctx.q, ctx.page), 'nfg-primary'), link('네이버 원본 결과', navURL(0, true), 'nfg-secondary'));
    hero.append(brand, eyebrow, heading, sub, actions, note, node('div', 'nfg-spectrum'));
    const layout = node('div', 'nfg-layout'), main = node('div', 'nfg-main'), aside = node('aside', 'nfg-aside');
    const top = node('div', 'nfg-results-header'); const h2 = node('h2', '', '웹 검색 결과'); const provider = node('div', 'nfg-provider'); provider.append(wordmark(), node('span', '', '검색 엔진')); top.append(h2, provider);
    const queryLine = node('p', 'nfg-query', `“${ctx.q}”`); const status = node('div', 'nfg-status', 'Google 검색 결과를 불러오는 중…'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    const list = node('div', 'nfg-list'); list.setAttribute('aria-busy', 'true');
    for (let i = 0; i < 4; i++) { const skeleton = node('div', 'nfg-skeleton'); skeleton.setAttribute('aria-hidden', 'true'); for (let j = 0; j < 3; j++) skeleton.append(node('i')); list.append(skeleton); }
    main.append(top, queryLine, status, list);
    const card = node('div', 'nfg-info'); const mark = node('div', 'nfg-info-brand'); mark.append(wordmark());
    card.append(mark, node('h2', '', '검색은 Google.\n경험은 Naver Focus.'), node('p', '', '이 확장 프로그램이 네이버 통합검색에 Google 웹 결과를 표시합니다. 공식 제휴나 네이버 자체 엔진 변경은 아닙니다.'), link('Google 원본 검색 ↗', googleURL(ctx.q, ctx.page), 'nfg-inline'));
    const privacy = node('div', 'nfg-info nfg-privacy'); privacy.append(node('h2', '', '검색 데이터 안내'), node('p', '', '입력한 검색어가 Google에 전송됩니다. 확장 프로그램 설정에서 이 기능을 끌 수 있습니다.'));
    aside.append(card, privacy); layout.append(main, aside); root.append(hero, layout);
    target.before(root); target.setAttribute('data-nfg-native-hidden', '1');
    return { ...ctx, root, target, status, list };
  }
  function render(s, results) {
    if (state !== s || !s.root.isConnected) return;
    s.list.replaceChildren(); s.list.setAttribute('aria-busy', 'false');
    if (!results.length) {
      restore(s); s.root.classList.add('nfg-failed'); s.status.textContent = 'Google 결과를 가져오지 못했습니다. 아래에 네이버 원본 결과를 표시합니다.';
      const error = node('div', 'nfg-error'); error.append(node('p', '', 'Google 직접 검색은 계속 이용할 수 있습니다. 일시적인 접속 제한 또는 검색 페이지 변경이 원인일 수 있습니다.'), link('Google에서 결과 열기 ↗', googleURL(s.q, s.page), 'nfg-primary')); s.list.append(error); return;
    }
    s.status.textContent = `가져온 웹 문서 ${results.length}개 · ${s.page + 1}페이지`;
    results.forEach((r, i) => {
      const article = node('article', 'nfg-result'); article.style.setProperty('--nfg-index', String(Math.min(i, 6)));
      const site = node('div', 'nfg-site'); const icon = node('span', 'nfg-site-icon', r.domain[0]?.toUpperCase() || 'W'); icon.setAttribute('aria-hidden', 'true');
      const meta = node('div', 'nfg-meta'); meta.append(node('span', 'nfg-domain', r.domain), node('span', 'nfg-url', r.url)); site.append(icon, meta);
      const heading = node('h3'); heading.append(link(r.title, r.url, 'nfg-result-title')); article.append(site, heading);
      if (r.snippet) article.append(node('p', 'nfg-snippet', r.snippet)); s.list.append(article);
    });
    const pager = node('nav', 'nfg-pager'); pager.setAttribute('aria-label', '검색 결과 페이지');
    if (s.page > 0) pager.append(link('← 이전', navURL(s.page - 1), 'nfg-secondary'));
    pager.append(node('span', '', `${s.page + 1}페이지`)); if (s.page < 9) pager.append(link('다음 →', navURL(s.page + 1), 'nfg-secondary'));
    s.list.append(pager);
  }
  function sync() {
    const ctx = settings?.enabled && settings?.googleSearchEnabled && context();
    if (!ctx) { unmount(); return; }
    if (state?.key === ctx.key && state.root.isConnected && state.target.isConnected) return;
    unmount(); const target = findTarget(); if (!target) return;
    const s = state = build(ctx, target);
    chrome.runtime.sendMessage({type: 'NF_GOOGLE_SEARCH', query: ctx.q, page: ctx.page})
      .then(response => { if (state === s) render(s, response?.ok && typeof response.html === 'string' ? parse(response.html) : []); })
      .catch(() => render(s, []));
  }
  function update(next) { settings = next; sync(); }
  NF.googleSearch = Object.freeze({ init(next) {
    settings = next;
    if (!['search.naver.com', 'm.search.naver.com'].includes(location.hostname)) return;
    NF.domBus.subscribe('google-search', sync);
    window.addEventListener('popstate', sync); window.addEventListener('pageshow', sync);
    sync();
  }, update });
})();
