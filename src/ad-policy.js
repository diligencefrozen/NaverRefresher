// Selective cosmetic filtering; never cancels ad requests or alters ad clicks.
(() => {
  const topHosts = new Set(['www.naver.com','naver.com','search.naver.com']);
  const isTop = window === window.top;
  const topOrigin = isTop ? location.origin : location.ancestorOrigins?.[location.ancestorOrigins.length - 1];
  try { if (!topHosts.has(new URL(topOrigin).hostname)) return; } catch { return; }
  const channel = 'NaverRefresher:ad-policy:1';
  const timeboard = '.timeboard_basic, a.link_timeboard';
  const unwanted = '#ad-element.gfa_rollingboard, .gfa_rollingboard, .banner_ad_wrapper:has(a.image_link[href^="https://tivan.naver.com/gc/"]), [data-role="gfdTopimgWrapper"]';
  if (isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname === '/') document.documentElement?.setAttribute('data-nr-home','');
  let enabled = true, scheduled = false, previous = '';
  const home= isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname === '/';
  const primary='#top-ad,#top_ad,#pc-main-ad-div-p_main_timeboard,[id*="timeboard" i]:not(iframe),[id*="main_left_top" i]:not(iframe)';
  const excluded='#right-ad-1,#pc-main-ad-div-p_main_rightside_understock,#pc-main-ad-div-p_main_rightbottom_widget,.nbanner_area,#account,#right-content,#right_content,[class*="Layout-module__right"]';
  function protect(n) { if(n && !n.hasAttribute('data-nr-preserve-ad')) n.setAttribute('data-nr-preserve-ad',''); }
  function preservePrimary() {
    if(!home) return;
    for(const n of document.querySelectorAll(primary)) if(!n.closest(excluded)) {protect(n); for(const f of n.querySelectorAll('iframe')) protect(f);}
    for(const f of document.querySelectorAll('iframe[data-nr-ad-kind="timeboard"], [data-nr-layout-role="timeboard"] iframe')) protect(f);
    for(const n of document.querySelectorAll('.timeboard_basic,a.link_timeboard')) protect(n);
    // A unique wide native ad in the left column is retained even before creative classification.
    const left=document.querySelector('#left-content,#left_content,[class*="Layout-module__left"]');
    if(!left) return;
    const candidates=[...left.querySelectorAll('iframe')].filter(f=>{const r=f.getBoundingClientRect();return !f.closest(excluded)&&f.matches('iframe[title="AD" i],iframe[title="광고"],iframe[id$="_tgtLREC"],iframe[src*="siape.veta.naver.com/"]')&&r.width>=500&&r.height>=70&&r.height<=260&&r.width/r.height>=3;});
    if(candidates.length===1) protect(candidates[0]);
  }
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
  function collapseEmptySlots() {
    if (!isTop || !['www.naver.com','naver.com'].includes(location.hostname) || location.pathname !== '/') return;
    const wrapperSelector='[class*="Layout-module__banner_area"]';
    for(const slot of document.querySelectorAll(wrapperSelector)) {
      // Check the contents, not the height of the bordered wrapper itself.
      // CSS can hide a marked wrapper, so ignore the wrapper's own display state.
      if(slot.closest('[data-nr-preserve-ad]') || slot.querySelector('[data-nr-preserve-ad]')) {slot.removeAttribute('data-nr-empty-ad-slot');continue;}
      const frames=[...slot.querySelectorAll('iframe')];
      const hiddenWithin=node=>{
        for(let p=node;p && p!==slot;p=p.parentElement) if(getComputedStyle(p).display==='none'||p.hidden) return true;
        return false;
      };
      const live=frames.some(f=>{
        if(f.getAttribute('data-nr-ad-kind')==='timeboard') return true;
        if(hiddenWithin(f)) return false;
        const h=getComputedStyle(f).height;
        return !/^0(?:\.0+)?px$/.test(h) && f.getAttribute('height')!=='0';
      });
      const nativeContent=[...slot.querySelectorAll('a,button,img,video,canvas,svg,object,embed')].some(n=>!hiddenWithin(n));
      const walker=document.createTreeWalker(slot,NodeFilter.SHOW_TEXT);
      let text=false;
      while(walker.nextNode()) {
        const n=walker.currentNode, parent=n.parentElement;
        if(n.textContent.trim() && parent && !parent.closest('script,style,template') && !hiddenWithin(parent)) {text=true;break;}
      }
      const empty=!slot.querySelector(timeboard)&&!live&&!nativeContent&&!text;
      slot.toggleAttribute('data-nr-empty-ad-slot',empty);
    }
  }
  function apply() {
    preservePrimary();
    // Never blank a creative inside a child frame; only the top page hides slots.
    document.documentElement?.toggleAttribute('data-nr-selective-ads', enabled && isTop);
    if (isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname === '/') document.documentElement?.setAttribute('data-nr-home','');
    if (!isTop) document.documentElement?.setAttribute('data-nr-frame-kind', classify());
    collapseEmptySlots();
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
    if(home && e.data.kind==='timeboard') protect(frame);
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
    if(records.some(r=>r.type!=='attributes'||r.attributeName!=='style'||r.target.matches('iframe,[class*="Layout-module__banner_area"]'))) schedule();
  });
  observer.observe(document, {subtree:true,childList:true,attributes:true,attributeFilter:['id','class','href','data-role','src','srcdoc','style','height','hidden','data-nr-layout-role']});
  // Keep classification live even when ads are shown, so the switch is reversible.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.ads) { enabled = changes.ads.newValue ?? true; apply(); }
  });
  chrome.storage.local.get({ads:true}).then(s => { enabled = s.ads; apply(); });
  document.addEventListener('DOMContentLoaded', () => { apply(); report(true); }, {once:true});
  window.addEventListener('pageshow', () => { apply(); report(true); });
})();
