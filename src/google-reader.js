// Self-contained: serialized into the Google tab via chrome.scripting.
function readGoogleResults(query, page) {
  const params = new URLSearchParams(location.search);
  if (params.get('q') !== query || Number(params.get('start') || 0) !== page * 10) return {status:'blocked',items:[]};
  const host = location.hostname;
  if (!['www.google.com','www.google.co.kr'].includes(host) || location.pathname !== '/search') return {status:'blocked',items:[]};
  if (document.querySelector('form[action*="/sorry/"], #captcha, iframe[src*="recaptcha"]')) return {status:'blocked',items:[]};
  const root = document.querySelector('#search') || document.querySelector('#rso');
  if (!root) return {status:'waiting',items:[]};
  const items = [], seen = new Set();
  const clean = x => (x?.textContent || '').replace(/\s+/g,' ').trim();
  for (const h of root.querySelectorAll('a h3, h3')) {
    const a = h.closest('a'); if (!a?.getAttribute('href')?.trim()) continue;
    if (a.closest('#tads,#tadsb,[data-text-ad], [data-ad-slot]')) continue;
    let u; try { u = new URL(a.getAttribute('href'),location.href); } catch { continue; }
    if (['www.google.com','www.google.co.kr'].includes(u.hostname) && u.pathname === '/url') {
      try {u = new URL(u.searchParams.get('q') || u.searchParams.get('url'));} catch {continue;}
    }
    if (!['http:','https:'].includes(u.protocol) || u.username || u.password || (['www.google.com','www.google.co.kr'].includes(u.hostname) && ['/search','/url','/aclk'].includes(u.pathname))) continue;
    if (seen.has(u.href) || !clean(h)) continue;
    const card = h.closest('.MjjYud, .tF2Cxc, .g, [data-rpos]') || a.parentElement?.parentElement;
    const snippet = clean(card?.querySelector('.VwiC3b, [data-sncf="1"], .IsZvec, .st, [data-content-feature="1"]'));
    const site = clean(a.querySelector('.VuuXrf') || card?.querySelector('.VuuXrf')) || u.hostname;
    seen.add(u.href); items.push({title:clean(h).slice(0,500),url:u.href,site:site.slice(0,150),snippet:snippet.slice(0,1200)});
    if (items.length >= 30) break;
  }
  const next = document.querySelectorAll('a#pnnext, a[aria-label="Next page"], a[aria-label="다음 페이지"]');
  const hasNext = [...next].some(a => {
    if (!a.hasAttribute('href') || a.closest('[hidden],[aria-disabled="true"]')) return false;
    try {
      const url = new URL(a.href);
      return url.origin === location.origin && url.pathname === '/search' &&
        url.searchParams.get('q') === query && Number(url.searchParams.get('start')) === (page + 1) * 10;
    } catch { return false; }
  });
  return {status:items.length?'ok':'empty',items,hasNext};
}
