// Selective cosmetic filtering; never cancels ad requests or alters ad clicks.
(() => {
  const topHosts = new Set(['www.naver.com','naver.com','search.naver.com']);
  const isTop = window === window.top;
  const topOrigin = isTop ? location.origin : location.ancestorOrigins?.[location.ancestorOrigins.length - 1];
  // Cafe and news share the small label control but not the main ad-slot policy.
  const service=/(^|\.)(cafe|news)\.naver\.com$|^media\.naver\.com$/;
  if (service.test(location.hostname) && (isTop || (window.name==='cafe_main' &&
      /^https:\/\/(?:[\w-]+\.)*cafe\.naver\.com$/.test(topOrigin)))) {
    let active=false, changed=false;
    const applyLabel=()=>document.documentElement?.toggleAttribute('data-nr-ad-tag',active);
    document.addEventListener('DOMContentLoaded',applyLabel,{once:true});
    chrome.storage.onChanged.addListener((delta,area)=>{
      if (area!=='local' || !delta.ads) return;
      changed=true;
      active=delta.ads.newValue??true;
      applyLabel();
    });
    chrome.storage.local.get({ads:true}).then(({ads})=>{
      if (!changed) { active=ads; applyLabel(); }
    }).catch(()=>{});
    return;
  }
  try { if (!topHosts.has(new URL(topOrigin).hostname)) return; } catch { return; }
  const channel = 'NaverRefresher:ad-policy:1';
  const timeboard = '.timeboard_basic, a.link_timeboard';
  const unwanted = '#ad-element.gfa_rollingboard, .gfa_rollingboard, .banner_ad_wrapper:has(a.image_link[href^="https://tivan.naver.com/gc/"]), [data-role="gfdTopimgWrapper"]';
  const home=isTop && ['www.naver.com','naver.com'].includes(location.hostname) && location.pathname==='/';
  const primary='#top-ad,#top_ad,#pc-main-ad-div-p_main_timeboard,[id*="timeboard" i]:not(iframe),[id*="main_left_top" i]:not(iframe)';
  const leftColumn='#left-content,#left_content,[class*="Layout-module__left"]';
  const commonSlots='.nbanner_area,#da_public_left,#da_public_right,#veta_time2';
  // Both the 240px rolling board and the lower right banner have dedicated
  // slots. Their creatives may rotate without ever reporting a frame kind.
  const homeSlots='#right-ad-1,#right-ad-2,#pc-main-ad-div-p_main_rightside_understock,#pc-main-ad-div-p_main_rightbottom_widget';
  const homeFrame='iframe[title="right-shopping"][src^="https://recoshopping.naver.com/"],:is('+homeSlots+','+commonSlots+') iframe';
  const slots=home ? commonSlots+','+homeSlots+',[class*="Layout-module__banner_area"]' : commonSlots;
  const excluded=commonSlots+','+homeSlots+',#account,#right-content,#right_content,[class*="Layout-module__right"]';
  const adFrame='iframe[title="AD" i],iframe[title="광고"],iframe[id$="_tgtLREC"],iframe[src*="siape.veta.naver.com/"]';
  const unknownFrame='iframe:not([data-nr-ad-kind="unwanted"])';
  const protectedAd='[data-nr-preserve-ad]';
  const permanent=new WeakSet();
  const confirmed=new WeakSet();
  const observed=new Set();
  const collapsed=new Set();
  const sizes=new ResizeObserver(()=>schedule(true));
  let enabled=false, previous='', scheduled=false, updatePrimary=false;
  let wide=null, target=null;

  function protect(node, creative=false) {
    permanent.add(node);
    if(creative) confirmed.add(node);
    node.toggleAttribute('data-nr-preserve-ad',true);
  }
  function visible(node) {
    const box=node.getBoundingClientRect();
    return box.width>0 && box.height>0 && getComputedStyle(node).visibility!=='hidden';
  }
  function preservePrimary() {
    // The same native slot or confirmed creative survives interim frame reports.
    const candidates=new Set(), known=new Set(), positive=[];
    for(const slot of document.querySelectorAll(primary)) {
      if(slot.closest(excluded)) continue;
      protect(slot);
      for(const frame of slot.querySelectorAll('iframe')) {
        protect(frame);
        if(frame.matches(adFrame)) known.add(frame);
      }
    }
    for(const node of document.querySelectorAll(timeboard+',iframe[data-nr-ad-kind="timeboard"]')) protect(node,true);
    for(const node of document.querySelectorAll(protectedAd)) {
      if(confirmed.has(node) && !node.closest(excluded) &&
         (node.matches('iframe') || node.matches(timeboard))) positive.push(node);
    }
    const left=document.querySelector(leftColumn);
    for(const frame of (left||document).querySelectorAll(adFrame)) {
      if(!frame.closest(excluded) && !frame.matches(homeFrame)) candidates.add(frame);
    }
    const tracked=new Set([...known,...positive,...candidates]);
    for(const node of observed) if(!tracked.has(node)) {sizes.unobserve(node);observed.delete(node);}
    for(const node of tracked) if(!observed.has(node)) {sizes.observe(node);observed.add(node);}

    const possible=[...candidates].filter(frame=>{
      const r=frame.getBoundingClientRect();
      return r.width>=500 && r.height>=70 && r.height<=260 && r.width/r.height>=3 &&
        (left || r.left+r.width/2<=document.documentElement.clientWidth/2+32) &&
        getComputedStyle(frame).visibility!=='hidden';
    });
    const unique=possible.length===1 ? possible[0] : null;
    if(wide && wide!==unique && !permanent.has(wide)) wide.removeAttribute('data-nr-preserve-ad');
    wide=unique;
    wide?.toggleAttribute('data-nr-preserve-ad',true);

    const main=[...known].filter(visible);
    let next=positive.find(visible) || null;
    if(!next && main.length===1) next=main[0];
    if(!next && !main.length && wide && wide.getAttribute('data-nr-ad-kind')!=='unwanted') next=wide;
    if(target!==next) {
      target?.removeAttribute('data-nr-timeboard-target');
      target=next;
      target?.setAttribute('data-nr-timeboard-target','');
    }
  }

  // Only transparent structural wrappers may surround a recognized creative.
  // An unknown iframe, interactive control, text or other content keeps the slot open.
  function onlyAds(parent, recognized) {
    for(const node of parent.childNodes) {
      if(node.nodeType===3 && node.textContent.trim()) return false;
      if(node.nodeType!==1 || node.matches('script,style,link,template,noscript') || recognized(node)) continue;
      if(!node.matches('div,section,aside,span,main,center') ||
         node.matches('[role],[tabindex],[contenteditable]') ||
         getComputedStyle(node).backgroundImage!=='none' || !onlyAds(node,recognized)) return false;
    }
    return true;
  }
  function classify() {
    if(document.querySelector(timeboard+',iframe[data-nr-ad-kind="timeboard"]')) return 'timeboard';
    const body=document.body;
    const creative=unwanted+',iframe[data-nr-ad-kind="unwanted"]';
    if(!body || body.querySelector(unknownFrame) || !body.querySelector(creative)) return 'unknown';
    return onlyAds(body,n=>n.matches(creative)) ? 'unwanted' : 'unknown';
  }
  function report(force=false) {
    if(isTop) return;
    const kind=classify();
    if(force || kind!==previous) {
      previous=kind;
      document.documentElement?.setAttribute('data-nr-frame-kind',kind);
      window.parent.postMessage({channel,type:'kind',kind},'*');
    }
  }
  function collapseEmptySlots() {
    for(const slot of collapsed) {
      if(!enabled || !slot.isConnected || !slot.matches(slots)) {
        slot.removeAttribute('data-nr-empty-ad-slot');
        collapsed.delete(slot);
      }
    }
    if(!enabled) return;
    for(const slot of document.querySelectorAll(slots)) {
      const protectedSlot=slot.closest(protectedAd+','+primary+','+timeboard) ||
        slot.querySelector(protectedAd+','+primary+','+timeboard+',iframe[data-nr-ad-kind="timeboard"]') ||
        [...slot.querySelectorAll(unknownFrame)].some(frame=>!home || !frame.matches(homeFrame));
      // Never infer emptiness from geometry, including our own display:none.
      const empty=!protectedSlot && getComputedStyle(slot).backgroundImage==='none' && onlyAds(slot,n=>
        (n.matches('iframe[data-nr-ad-kind="unwanted"],'+unwanted) ||
         (home && n.matches(homeFrame+','+homeSlots+','+commonSlots))) &&
        getComputedStyle(n).display==='none');
      slot.toggleAttribute('data-nr-empty-ad-slot',empty);
      if(empty) collapsed.add(slot);
      else collapsed.delete(slot);
    }
  }
  function apply() {
    scheduled=false;
    if(!isTop) {report();return;}
    const root=document.documentElement;
    if(!root) return;
    try {
      if(home) {
        root.toggleAttribute('data-nr-home',true);
        if(updatePrimary) preservePrimary();
      }
      updatePrimary=false;
      root.toggleAttribute('data-nr-selective-ads',enabled);
      collapseEmptySlots();
    } catch {
      root.removeAttribute('data-nr-selective-ads');
      target?.removeAttribute('data-nr-timeboard-target');
      target=null;
    }
  }
  function schedule(primaryChanged=false) {
    updatePrimary ||= primaryChanged;
    if(scheduled) return;
    scheduled=true;
    queueMicrotask(apply);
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
    if (!e.source) return;
    const frame = Array.from(document.querySelectorAll('iframe')).find(f => f.contentWindow === e.source);
    if (!frame) return;
    if(isTop && e.data.kind==='timeboard') protect(frame,true);
    if(frame.getAttribute('data-nr-ad-kind')!==e.data.kind) { frame.setAttribute('data-nr-ad-kind', e.data.kind); }
  });
  document.addEventListener('load', e => {
    const f = e.target;
    if (f?.tagName !== 'IFRAME') return;
    f.removeAttribute('data-nr-ad-kind');
    f.contentWindow?.postMessage({channel,type:'probe'}, '*');
  }, true);
  const structure='iframe,'+primary+','+timeboard+','+leftColumn+','+excluded;
  const relevant=structure+','+slots+',[data-nr-empty-ad-slot],'+protectedAd;
  function includesAd(node) {
    return node.nodeType===1 && (node.matches(relevant) || node.querySelector(relevant));
  }
  const observer=new MutationObserver(records=>{
    for(const r of records) {
      const n=r.target;
      if(r.type==='attributes' && n.tagName==='IFRAME' && ['src','srcdoc'].includes(r.attributeName)) {
        n.removeAttribute('data-nr-ad-kind');
      }
      if(!isTop) {
        if(r.attributeName!=='style' || n.querySelector('iframe') || n.matches('iframe')) schedule();
        continue;
      }
      if(r.attributeName==='style') {
        if(n.closest(slots)) schedule();
        continue;
      }
      if(r.type==='attributes') {
        if(n.matches(relevant) || (['class','id','hidden'].includes(r.attributeName) && n.querySelector('iframe'))) {
          schedule(true);
          continue;
        }
      } else if(r.type==='childList' && [...r.addedNodes,...r.removedNodes].some(includesAd)) {
        schedule(true);
        continue;
      }
      const parent=r.type==='characterData'?n.parentElement:n;
      if(parent?.closest?.(slots)) schedule();
    }
  });
  observer.observe(document,{subtree:true,childList:true,characterData:true,attributes:true,
    attributeFilter:['id','class','href','title','role','tabindex','contenteditable','data-role','src','srcdoc','height','width','hidden','style','data-nr-ad-kind']});
  if(isTop) {
    let changed=false;
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local' || !changes.ads) return;
      changed=true;
      enabled=changes.ads.newValue??true;
      schedule(true);
    });
    chrome.storage.local.get({ads:true}).then(settings=>{
      if(!changed) {enabled=settings.ads;schedule(true);}
    }).catch(()=>{if(!changed) schedule(true);});
    if(home) window.addEventListener('resize',()=>schedule(true));
  }
  function refresh() {
    if(isTop) schedule(true);
    else report(true);
  }
  document.addEventListener('DOMContentLoaded',refresh,{once:true});
  window.addEventListener('pageshow',refresh);
})();
