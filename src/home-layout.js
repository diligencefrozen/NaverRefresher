// Desktop home only. Keep the original elements, listeners and ad iframe connected.
(() => {
  if (window !== window.top || !['www.naver.com','naver.com'].includes(location.hostname) || location.pathname !== '/') return;
  const root = () => document.documentElement;
  const selector = 'iframe[data-nr-ad-kind="timeboard"], #ad-element.timeboard_basic, .timeboard_basic:has(a.link_timeboard)';
  const vars = ['--nr-layout-x','--nr-layout-y','--nr-layout-width'];
  const items = new Map();
  const opened = new Set();
  let enabled = false, queued = false, header = null;
  const ro = new ResizeObserver(schedule);
  const rect = n => n.getBoundingClientRect();
  const px = n => `${Math.round(n)}px`;
  const put = (n,k,v) => { if(n.style.getPropertyValue(k)!==v) n.style.setProperty(k,v); };
  const visible = n => !!n && n.isConnected && rect(n).width > 0 && rect(n).height > 0 && getComputedStyle(n).visibility !== 'hidden';
  function unmark(n) {
    n.removeAttribute('data-nr-layout-role');
    for(const v of vars) n.style.removeProperty(v);
    ro.unobserve(n); items.delete(n);
  }
  function releaseHeader() {
    if(!header) return;
    header.removeAttribute('data-nr-layout-reserve');
    header.style.removeProperty('--nr-layout-reserve'); header=null;
  }
  function clear() {
    root()?.removeAttribute('data-nr-home-layout');
    for(const n of [...items.keys()]) unmark(n);
    for(const n of opened) n.removeAttribute('data-nr-layout-open');
    opened.clear(); releaseHeader();
  }
  function getAd() {
    for(const n of document.querySelectorAll(selector)) {
      if(!visible(n)) continue;
      let slot=n;
      for(let i=0;i<5;i++) {
        if(items.get(slot)?.role==='timeboard') break;
        const p=slot.parentElement;
        if(!p || !p.matches('div,section,aside') || p.matches('#wrap,#header,#container,#content,#main,#left-content,#right-content,#account,#search_area') || p.children.length!==1 || p.firstElementChild!==slot) break;
        const a=rect(slot), b=rect(p);
        if(b.width>a.width+32 || b.height>a.height+32 || b.height<1) break;
        slot=p;
      }
      return slot;
    }
    return null;
  }
  function mark(n,role) {
    if(!n || !visible(n)) return null;
    let item=items.get(n);
    if(!item) {
      item={role,width:rect(n).width,x:0,y:0}; items.set(n,item);
      put(n,'--nr-layout-width',px(item.width));
      put(n,'--nr-layout-x','0px'); put(n,'--nr-layout-y','0px');
      n.setAttribute('data-nr-layout-role',role); ro.observe(n);
    }
    return n;
  }
  function openAncestors() {
    const needed=new Set();
    for(const n of items.keys()) for(let p=n.parentElement;p && p!==document.body && p!==root();p=p.parentElement) {
      if(opened.has(p) || /hidden|clip|auto|scroll/.test(getComputedStyle(p).overflow+' '+getComputedStyle(p).overflowX+' '+getComputedStyle(p).overflowY)) needed.add(p);
    }
    for(const n of opened) if(!needed.has(n)) n.removeAttribute('data-nr-layout-open');
    for(const n of needed) if(!opened.has(n)) n.setAttribute('data-nr-layout-open','');
    opened.clear(); for(const n of needed) opened.add(n);
  }
  function place(n,x,y) {
    if(!n) return;
    const item=items.get(n), r=rect(n);
    item.x=Math.round(item.x+x-r.left-scrollX);
    item.y=Math.round(item.y+y-r.top-scrollY);
    put(n,'--nr-layout-x',px(item.x)); put(n,'--nr-layout-y',px(item.y));
  }
  const bottom=n=>rect(n).bottom+scrollY;
  function layout() {
    const w=root()?.clientWidth||0, h=window.innerHeight;
    const search=document.querySelector('#search_area');
    const head=search?.closest('#header,header');
    if(!enabled || w<900 || h<500 || !head || !visible(search) || !search.querySelector('#sform')) {clear(); return;}
    const account=document.querySelector('#account');
    const shortcuts=head.querySelector('#shortcut_area');
    const ad=getAd();
    const active=new Set([search,account,shortcuts,ad].filter(Boolean));
    for(const n of [...items.keys()]) if(!active.has(n)||!visible(n)) unmark(n);
    // Capture native sizes before changing positioning, including the original search height.
    const s=mark(search,'search'), a=mark(account,'account'), c=mark(shortcuts,'shortcuts'), t=mark(ad,'timeboard');
    if(!s) {clear();return;}
    if(header!==head) {releaseHeader();header=head;header.setAttribute('data-nr-layout-reserve','');}
    root().setAttribute('data-nr-home-layout','');
    openAncestors();
    // Position based on actual document coordinates, not on assumptions about offset parents.
    const center=n=>Math.max(16,(w-rect(n).width)/2);
    const accountY=64;
    const accountX=a?Math.max(16,w-24-rect(a).width):0;
    if(a) place(a,accountX,accountY);
    let sy=Math.max(100,Math.round(h*.42-rect(s).height/2));
    if(a && center(s)+rect(s).width+16>accountX) sy=Math.max(sy,bottom(a)+24);
    place(s,center(s),sy);
    let end=bottom(s);
    if(c) {place(c,center(c),end+18);end=bottom(c);}
    if(t) {place(t,center(t),end+24);end=bottom(t);}
    if(a) end=Math.max(end,bottom(a));
    // Reserve space ABOVE the remaining native main content. This can shift the
    // containing blocks of the account and timeboard, so calibrate once again.
    put(header,'--nr-layout-reserve',px(Math.max(0,end+32-(rect(header).top+scrollY))));
    if(a) place(a,accountX,accountY);
    place(s,center(s),sy);
    end=bottom(s);
    if(c) {place(c,center(c),end+18);end=bottom(c);}
    if(t) place(t,center(t),end+24);
  }
  function schedule(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;layout();});}}
  new MutationObserver(schedule).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['id','class','src','data-nr-ad-kind','data-nr-selective-ads','hidden']});
  window.addEventListener('resize',schedule);window.addEventListener('pageshow',schedule);
  document.addEventListener('load',schedule,true);
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.homeLayout){enabled=changes.homeLayout.newValue??true;schedule();}});
  chrome.storage.local.get({homeLayout:true}).then(s=>{enabled=s.homeLayout;schedule();});
})();
