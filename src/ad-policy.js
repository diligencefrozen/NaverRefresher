// Selective cosmetic filtering; never cancels ad requests or alters ad clicks.
(() => {
  const topHosts = new Set(['www.naver.com','naver.com','search.naver.com']);
  const isTop = window === window.top;
  const topOrigin = isTop ? location.origin : location.ancestorOrigins?.[location.ancestorOrigins.length - 1];
  try { if (!topHosts.has(new URL(topOrigin).hostname)) return; } catch { return; }
  const channel = 'NaverRefresher:ad-policy:1';
  const timeboard = '#ad-element.timeboard_basic, .timeboard_basic:has(a.link_timeboard), a.link_timeboard';
  const unwanted = '#ad-element.gfa_rollingboard, .gfa_rollingboard, .banner_ad_wrapper:has(a.image_link[href^="https://tivan.naver.com/gc/"]), [data-role="gfdTopimgWrapper"]';
  if (isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname === '/') document.documentElement?.setAttribute('data-nr-home','');
  let enabled = true, scheduled = false, previous = '';
  function classify() {
    // A positive timeboard match wins over other markers in the same frame.
    if (document.querySelector(timeboard + ', iframe[data-nr-ad-kind="timeboard"]')) return 'timeboard';
    const hit = document.querySelector(unwanted);
    if (hit && (document.body?.id === 'gfp_sf_body' || Array.from(document.body?.children || []).filter(n => !n.matches('script,style,link,template')).every(n => n === hit || hit.contains(n) || (n.matches('.banner_ad_wrapper, #gfp_sf_align, [data-role="gfdTopimgWrapper"]') && n.contains(hit))))) return 'unwanted';
    return 'unknown';
  }
  function report(force = false) {
    if (isTop) return;
    const kind = classify();
    if (force || kind !== previous) {
      previous = kind;
      window.parent.postMessage({channel, type:'kind', kind}, '*');
    }
  }
  function apply() {
    document.documentElement?.toggleAttribute('data-nr-selective-ads', enabled);
    if (isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname === '/') document.documentElement?.setAttribute('data-nr-home','');
    if (!isTop) document.documentElement?.setAttribute('data-nr-frame-kind', classify());
    report();
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; apply(); });
  }
  function allowedOrigin(origin) {
    if (origin === 'null') return true; // sandboxed ad frames
    try { const u = new URL(origin); return u.protocol === 'https:' && /(^|\.)(naver\.com|pstatic\.net)$/.test(u.hostname); }
    catch { return false; }
  }
  window.addEventListener('message', e => {
    if (!allowedOrigin(e.origin) || e.data?.channel !== channel) return;
    if (e.data.type === 'probe' && !isTop && e.source === window.parent) { report(true); return; }
    if (e.data.type !== 'kind' || !['timeboard','unwanted','unknown'].includes(e.data.kind)) return;
    // Only accept messages from a real immediate child iframe.
    const frame = Array.from(document.querySelectorAll('iframe')).find(f => f.contentWindow === e.source);
    if (!frame) return;
    if(frame.getAttribute('data-nr-ad-kind')!==e.data.kind) { frame.setAttribute('data-nr-ad-kind', e.data.kind); schedule(); }
  });
  document.addEventListener('load', e => {
    const f = e.target;
    if (f?.tagName !== 'IFRAME') return;
    f.removeAttribute('data-nr-ad-kind');
    f.contentWindow?.postMessage({channel,type:'probe'}, '*');
  }, true);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes' && ['src','srcdoc'].includes(record.attributeName) && record.target.tagName === 'IFRAME') record.target.removeAttribute('data-nr-ad-kind');
    }
    schedule();
  });
  observer.observe(document, {subtree:true,childList:true,attributes:true,attributeFilter:['id','class','href','data-role','src','srcdoc']});
  // Keep classification live even when ads are shown, so the switch is reversible.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.ads) { enabled = changes.ads.newValue ?? true; apply(); }
  });
  chrome.storage.local.get({ads:true}).then(s => { enabled = s.ads; apply(); });
  document.addEventListener('DOMContentLoaded', () => { apply(); report(true); }, {once:true});
  window.addEventListener('pageshow', () => { apply(); report(true); });
})();
