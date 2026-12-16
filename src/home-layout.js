// Desktop home only. Keep the original elements, listeners and ad iframe connected.
(() => {
  if (window !== window.top || !['www.naver.com','naver.com'].includes(location.hostname) || location.pathname !== '/') return;
  const root = () => document.documentElement;
  const selector = 'iframe[data-nr-ad-kind="timeboard"], #ad-element.timeboard_basic, .timeboard_basic:has(a.link_timeboard)';
  const cardSelector = '[class*="Layout-module__content_area"], [role="region"]';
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
    for (const [n,item] of items) if(item.role==='timeboard' && visible(n) && (n.matches(selector)||n.querySelector(selector))) return n;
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
    // Some native ad frames do not expose their creative to the content script.
    // A known main-top slot may still be centered without classifying, hiding,
    // reloading or altering its ad. Never select a confirmed unwanted frame.
    const primary=document.getElementById('top-ad');
    if(visible(primary) && !primary.querySelector('iframe[data-nr-ad-kind="unwanted"]') &&
       [...primary.querySelectorAll('iframe')].some(visible)) return primary;
    return null;
  }
  function findCard(id, labels, linkSelector) {
    const direct=document.getElementById(id);
    if(direct) return direct;
    const label=[...document.querySelectorAll('[role="region"][aria-label]')].find(n=>labels.includes(n.getAttribute('aria-label')));
    if(label) return label;
    const links=[...document.querySelectorAll('[class*="DailyBoardView-module__header_title"], '+linkSelector)];
    const link=links.find(n=>labels.includes(n.textContent.trim()) || n.matches(linkSelector));
    const board=link?.closest('[class*="DailyBoardView-module__daily_board_area"]');
    return board?.closest(cardSelector)||board||null;
  }
  function mark(n,role) {
    if(!n || !visible(n)) return null;
    let item=items.get(n);
    if(!item) {
      item={role,width:rect(n).width,x:0,y:0}; items.set(n,item);
      put(n,'--nr-layout-width',px(item.width));
      put(n,'--nr-layout-x','0px'); put(n,'--nr-layout-y','0px');
      n.setAttribute('data-nr-layout-role',role); if(role!=='account' && role!=='notify' && role!=='cart') ro.observe(n);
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
  function layout() {
    const w=root()?.clientWidth||0, h=window.innerHeight;
    const search=document.querySelector('#search_area');
    const head=search?.closest('#header,header');
    if(!enabled || w<900 || h<500 || !head || !visible(search) || !search.querySelector('#sform')) {clear(); return;}
    const account=document.querySelector('#account');
    const shortcuts=document.querySelector('#shortcutArea, #shortcut_area');
    const ad=getAd();
    const weather=findCard('weather',['날씨','날씨 정보'],'[data-nlog-area="weather.home"]');
    const stock=findCard('stock',['증시','증시 정보'],'[data-nlog-area="finance.home"]');
    const notify=document.querySelector('#topNotiArea')||document.querySelector('button.btn_notify');
    const cart=document.querySelector('#topShoppingArea')||document.querySelector('a.link_shopping[data-nlog-area="header.cart"]');
    const active=new Set([search,account,shortcuts,ad,weather,stock,notify,cart].filter(Boolean));
    for(const n of [...items.keys()]) if(!active.has(n)||!visible(n)) unmark(n);
    // Keep existing nodes (including iframes and native event handlers) in place.
    const s=mark(search,'search'), a=mark(account,'account'), c=mark(shortcuts,'shortcuts'), t=mark(ad,'timeboard');
    const weatherCard=mark(weather,'weather'), stockCard=mark(stock,'stock');
    const n=mark(notify,'notify'), k=mark(cart,'cart');
    if(!s) {clear();return;}
    if(header!==head) {releaseHeader();header=head;header.setAttribute('data-nr-layout-reserve','');}
    root().setAttribute('data-nr-home-layout','');
    openAncestors();
    // Central coordinates NEVER depend on account/menu height. Open menus overlay
    // the document instead of increasing the height of the central layout.
    const center=node=>Math.max(16,(w-rect(node).width)/2);
    const accountX=a?Math.max(16,w-24-rect(a).width):0;
    const sy=Math.max(230,Math.round(h*.42-rect(s).height/2));
    const targets=[];
    const add=(node,x,y)=>{if(node)targets.push([node,x,y]);};
    add(a,accountX,64);
    let right=w-24;
    for(const control of [k,n]) if(control){right-=rect(control).width;add(control,right,16);right-=18;}
    add(s,center(s),sy);
    let end=sy+rect(s).height;
    if(c){end+=18;add(c,center(c),end);end+=rect(c).height;}
    if(t){end+=24;add(t,center(t),end);end+=rect(t).height;}
    const cards=[weatherCard,stockCard].filter(Boolean);
    if(cards.length){
      const gap=20, total=cards.reduce((sum,node)=>sum+rect(node).width,0)+gap*(cards.length-1);
      end+=20;
      if(total<=w-32){
        let x=(w-total)/2;
        for(const node of cards){add(node,x,end);x+=rect(node).width+gap;}
        end+=Math.max(...cards.map(node=>rect(node).height));
      } else {
        for(const node of cards){add(node,center(node),end);end+=rect(node).height+gap;}
      }
    }
    // Reserve only the central stack. Do not include the expanding account panel.
    put(header,'--nr-layout-reserve',px(Math.max(0,end+32-(rect(header).top+scrollY))));
    for(const [node,x,y] of targets) place(node,x,y);
    // Recalibrate if positioned ancestors change when the header reserve is applied.
    for(const [node,x,y] of targets) place(node,x,y);
  }
  function schedule(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;layout();});}}
  new MutationObserver(schedule).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['id','class','src','data-nr-ad-kind','data-nr-selective-ads','hidden','aria-expanded','aria-selected']});
  window.addEventListener('resize',schedule);window.addEventListener('pageshow',schedule);
  document.addEventListener('load',schedule,true);
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.homeLayout){enabled=changes.homeLayout.newValue??true;schedule();}});
  chrome.storage.local.get({homeLayout:true}).then(s=>{enabled=s.homeLayout;schedule();});
})();
