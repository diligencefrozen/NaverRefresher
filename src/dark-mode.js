(() => {
  const host=location.hostname;
  const cafe=/(^|\.)cafe\.naver\.com$/.test(host);
  const home=window===window.top && (host==='www.naver.com' || host==='naver.com') && location.pathname==='/';
  if (window!==window.top) {
    // Include first-party content frames, never advertising or third-party embeds.
    if (!/^https:\/\/(?:[\w-]+\.)*naver\.com$/.test(location.ancestorOrigins?.[0]) ||
        !(cafe || /(^|\.)(blog|map|place|news|mail)\.naver\.com$/.test(host))) return;
  }
  const skip='img,picture,video,audio,canvas,svg,iframe,object,embed,script,style,link,meta,noscript,template';
  const protectedArea='[contenteditable]:not([contenteditable="false"]),[data-nr-preserve-ad],#top-ad,#top_ad,.timeboard_basic,a.link_timeboard,[id*="timeboard" i],[id*="main_left_top" i],#ng-results';
  const pending=new Set();
  let frame=0, generation=0, enabled=false;
  let nativeTimer=0, opened=null;
  const themeOption='button[type="button"][role="radio"][data-nlog-area="footer.view_setting.view_style"]';
  const lateMenu=new MutationObserver(records=>{
    if (!records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1 &&
        (node.matches(themeOption) || node.querySelector(themeOption))))) return;
    lateMenu.disconnect();
    load();
  });
  function option(mode) {
    for (const button of document.querySelectorAll(themeOption)) {
      try {
        const params=JSON.parse(button.getAttribute('data-nlog-params'));
        if (params?.vew_mode===mode || params?.view_mode===mode) return button;
      } catch { /* Ignore unrelated or malformed options. */ }
    }
    return null;
  }
  function menuToggle() {
    const buttons=document.querySelectorAll('button#viewSetting, #viewSetting button, button[aria-controls="viewSetting"],'+
      'button[class*="SettingView-module__btn_"],button[data-nlog-area^="footer.view_setting"]');
    for (const button of buttons) {
      if (button.disabled || button.matches('[role="radio"],[aria-expanded="true"]')) continue;
      const label=button.getAttribute('aria-label') || button.title || button.textContent;
      if (button.id==='viewSetting' || button.getAttribute('aria-controls')==='viewSetting' ||
          /^(?:화면\s*)?보기\s*설정(\s*(열기|펼치기))?$/.test(label.trim())) return button;
    }
    return null;
  }
  function finishMenu() {
    clearTimeout(nativeTimer);
    const toggle=opened;
    opened=null;
    if (!toggle?.isConnected || toggle.getAttribute('aria-expanded')==='false') return;
    if (toggle.getAttribute('aria-expanded')==='true' || option('dark')?.getClientRects().length) toggle.click();
  }
  function siteDark() {
    return document.documentElement?.matches('[data-dark="true"],[data-theme="dark"],.dark,.theme_dark');
  }
  // Only use NAVER's own controls. Never write cookies or guess a private setting.
  function syncNative(mode,id) {
    let attempts=0, selected=false;
    function step() {
      if (id!==generation) return;
      const target=option(mode);
      if (target?.getAttribute('aria-checked')==='true' || (selected && mode==='dark' && siteDark())) {
        apply(false);
        finishMenu();
        return;
      }
      if (!selected && target && !target.disabled && target.getAttribute('aria-checked')==='false') {
        selected=true;
        target.click();
      } else if (!selected && !target && !opened) {
        opened=menuToggle();
        opened?.click();
      }
      if (++attempts<24) nativeTimer=setTimeout(step,125);
      else {
        finishMenu();
        // Some versions mount the options only after the user opens the menu.
        if (!selected) lateMenu.observe(document.documentElement,{childList:true,subtree:true});
      }
    }
    step();
  }

  function brightness(color) {
    if (!color.startsWith('rgb')) return null;
    const [r,g,b,a=1]=color.match(/[\d.]+/g).map(Number);
    if (a<.18) return null;
    return .2126*r+.7152*g+.0722*b;
  }
  function lightGradient(image) {
    if (!image.includes('gradient(') || image.includes('url(')) return false;
    const colors=image.match(/rgba?\([^)]+\)/g);
    return colors?.every(c=>(brightness(c)??255)>170);
  }
  function classify(node) {
    const style=getComputedStyle(node);
    const bg=brightness(style.backgroundColor), fg=brightness(style.color);
    const flags=[];
    if (lightGradient(style.backgroundImage)) {
      flags.push('gradient','panel');
    } else if (bg>175) {
      flags.push(bg>244?'panel':'raised');
    }
    if (fg!==null && fg<158) flags.push(fg<105?'ink':'muted');
    if (style.boxShadow.match(/rgba?\([^)]+\)/g)?.some(c=>brightness(c)>175)) flags.push('shadow');
    if (['Top','Right','Bottom','Left'].some(side=>
      style['border'+side+'Width']!=='0px' && brightness(style['border'+side+'Color'])>150)) flags.push('line');
    if (node.matches('div,li,header,footer,section,main,aside,nav,a,button,td,th,span,label')) {
      for (const part of ['before','after']) {
        const pseudo=getComputedStyle(node,'::'+part);
        if (pseudo.content==='none') continue;
        if (lightGradient(pseudo.backgroundImage)) flags.push(part+'-gradient');
        else if (brightness(pseudo.backgroundColor)>175) flags.push(part);
      }
    }
    return flags.join(' ');
  }
  function paint() {
    frame=0;
    const batch=[];
    for (const node of pending) {
      pending.delete(node);
      if (!node.isConnected || !(node instanceof HTMLElement) || node.matches(skip)) continue;
      if (node.closest(protectedArea)) continue;
      node.removeAttribute('data-nr-tone');
      batch.push(node);
      if (batch.length>=400) break;
    }
    // Read computed colors together, before applying any per-element overrides.
    const tones=batch.map(classify);
    batch.forEach((node,i)=>{ if (tones[i]) node.setAttribute('data-nr-tone',tones[i]); });
    if (pending.size) frame=requestAnimationFrame(paint);
  }
  function scan(root) {
    if (!enabled || !root || root.nodeType!==1 || root.matches(skip) || root.closest(protectedArea)) return;
    pending.add(root);
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT,{
      acceptNode:node=>node.matches(skip+','+protectedArea)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
    });
    while (walker.nextNode()) pending.add(walker.currentNode);
    if (!frame) frame=requestAnimationFrame(paint);
  }
  const observer=new MutationObserver(records=>{
    for (const change of records) {
      if (change.type==='childList') {
        for (const node of change.addedNodes) scan(node);
      } else if (change.attributeName==='style') {
        // Ignore frequent layout offsets written by the home layout and native scroll handlers.
        if (/color|background|border|shadow/i.test(change.oldValue||'') ||
            /color|background|border|shadow/i.test(change.target.getAttribute('style')||'')) scan(change.target);
      } else scan(change.target);
    }
  });
  function apply(on) {
    enabled=on;
    observer.disconnect();
    cancelAnimationFrame(frame);
    frame=0;
    pending.clear();
    const root=document.documentElement;
    if (!root) return;
    root.toggleAttribute('data-nr-dark',on);
    root.toggleAttribute('data-nr-cafe-dark',on && cafe);
    if (!on) {
      for (const node of document.querySelectorAll('[data-nr-tone]')) node.removeAttribute('data-nr-tone');
      return;
    }
    scan(document.body);
    observer.observe(root,{subtree:true,childList:true,attributeOldValue:true,attributeFilter:['style','class','data-theme']});
  }
  async function load() {
    const id=++generation;
    lateMenu.disconnect();
    finishMenu();
    const prefs=await chrome.storage.local.get(cafe?['nrDark','nrCafe']:['nrDark']).catch(()=>null);
    if (id!==generation || !prefs) return;
    if (home) {
      if (enabled) apply(false);
      if (typeof prefs.nrDark==='boolean' && document.readyState!=='loading') syncNative(prefs.nrDark?'dark':'light',id);
      return;
    }
    apply((prefs.nrDark===true && (cafe || !siteDark())) || (cafe && prefs.nrCafe?.dark===true));
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && ('nrDark' in changes || (cafe && 'nrCafe' in changes))) load();
  });
  document.addEventListener('DOMContentLoaded',()=>{ if (home) load(); else if (enabled) apply(true); },{once:true});
  window.addEventListener('pagehide',()=>{ generation++; lateMenu.disconnect(); finishMenu(); });
  document.addEventListener('load',e=>{ if (e.target.matches?.('link[rel="stylesheet"]')) scan(document.body); },true);
  window.addEventListener('pageshow',e=>{ if (e.persisted) load(); });
  load();
})();
