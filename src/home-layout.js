// Desktop home only. Keep the original elements, listeners and ad iframe connected.
(() => {
  if (window !== window.top || !['www.naver.com','naver.com'].includes(location.hostname) || location.pathname !== '/') return;
  const root = () => document.documentElement;
  const selector = 'iframe[data-nr-ad-kind="timeboard"], iframe[data-nr-preserve-ad], .timeboard_basic, a.link_timeboard';
  const cardSelector = '[class*="Layout-module__content_area"], [role="region"]';
  const vars = ['--nr-layout-x','--nr-layout-y','--nr-layout-width','--nr-layout-search-width'];
  const items = new Map();
  const opened = new Set();
  const paths = new Map();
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
    for(const n of paths.keys()) {n.removeAttribute('data-nr-layout-path'); n.removeAttribute('data-nr-layout-unstick'); n.style.removeProperty('--nr-layout-layer');}
    paths.clear(); opened.clear(); releaseHeader();
  }
  function isAdFrame(frame) {
    return frame.matches('iframe[title="AD" i], iframe[title="광고"], iframe[id$="_tgtLREC"], iframe[src*="siape.veta.naver.com/"], iframe[data-nr-ad-kind="timeboard"]');
  }
  function slotFor(n) {
    for(const [node,item] of items) if(item.role==='timeboard' && visible(node) && (node===n||node.contains(n))) return node;
    let slot=n.closest('.timeboard_basic') || n;
    const boundary='#wrap,#header,#container,#content,#main,#left-content,#right-content,#left_content,#right_content,#account,#search_area,[class*="Layout-module__left"],[class*="Layout-module__right"]';
    for(let i=0;i<8;i++) {
      const p=slot.parentElement;
      if(!p || !p.matches('div,section,aside') || p.matches(boundary)) break;
      const children=[...p.children].filter(c=>!c.matches('script,style,link,template') && visible(c));
      if(children.length!==1 || children[0]!==slot) break;
      const a=rect(slot), b=rect(p);
      if(b.width>a.width+32 || b.height>a.height+32 || b.height<1) break;
      slot=p;
    }
    return slot;
  }
  function getAd() {
    // Prefer positive creative identification, including variants without an id.
    for(const n of document.querySelectorAll(selector)) {
      if(visible(n)) return slotFor(n);
    }
    // Some cross-origin safe frames cannot report their creative. Reposition a
    // known main timeboard slot or a unique wide left-column ad, never hide it.
    // Do not use the right column or any explicit unwanted slot as fallback.
    const excluded='#right-ad-1,#pc-main-ad-div-p_main_rightside_understock,#pc-main-ad-div-p_main_rightbottom_widget,.nbanner_area,#da_public_left,#da_public_right,#veta_time2,#account,#right-content,#right_content';
    const known=document.querySelector('#top-ad,#top_ad,#pc-main-ad-div-p_main_timeboard,[id*="timeboard" i]:not(iframe),[id*="main_left_top" i]:not(iframe)');
    const eligible=f=>visible(f)&&isAdFrame(f)&&(f.closest('[data-nr-preserve-ad]') || f.getAttribute('data-nr-ad-kind')!=='unwanted')&&!f.closest(excluded);
    if(known && visible(known) && !known.closest(excluded)) {
      const frames=[...known.querySelectorAll('iframe')].filter(eligible);
      if(frames.length===1) return slotFor(frames[0]);
    }
    const left=document.querySelector('#left-content,#left_content,[class*="Layout-module__left"]');
    const candidates=[...(left||document).querySelectorAll('iframe')].filter(f=>{
      if(!eligible(f)) return false;
      const r=rect(f);
      return r.width>=500 && r.height>=70 && r.height<=260 && r.width/r.height>=3 && (left || r.left+r.width/2<=root().clientWidth/2+32);
    });
    return candidates.length===1?slotFor(candidates[0]):null;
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
      let width=rect(n).width;
      if(role==='search' && scrollY>1) {
        const form=n.querySelector('#sform');
        const formWidth=form?rect(form).width:0;
        width=Math.min(width,formWidth>0?formWidth+2:width,706);
      }
      item={role,width,x:0,y:0}; items.set(n,item);
      put(n,'--nr-layout-width',px(item.width));
      put(n,'--nr-layout-x','0px'); put(n,'--nr-layout-y','0px');
      n.setAttribute('data-nr-layout-role',role); if(!['account','notify','cart','menu','pay'].includes(role)) ro.observe(n);
    }
    return n;
  }
  function openAncestors() {
    const needed=new Set(), nextPaths=new Map();
    const layers={account:80,notify:90,cart:90,menu:90,pay:90,search:30,shortcuts:10,timeboard:5,weather:8,stock:8};
    for(const [n,item] of items) for(let p=n.parentElement;p && p!==document.body && p!==root();p=p.parentElement) {
      if(opened.has(p) || /hidden|clip|auto|scroll/.test(getComputedStyle(p).overflow+' '+getComputedStyle(p).overflowX+' '+getComputedStyle(p).overflowY)) needed.add(p);
      if(!items.has(p)) nextPaths.set(p,Math.max(nextPaths.get(p)||0,layers[item.role]||1));
    }
    for(const n of opened) if(!needed.has(n)) n.removeAttribute('data-nr-layout-open');
    for(const n of needed) if(!opened.has(n)) n.setAttribute('data-nr-layout-open','');
    opened.clear(); for(const n of needed) opened.add(n);
    for(const n of paths.keys()) if(!nextPaths.has(n)) {n.removeAttribute('data-nr-layout-path'); n.removeAttribute('data-nr-layout-unstick'); n.style.removeProperty('--nr-layout-layer');}
    for(const [n,layer] of nextPaths) {
      if(!paths.has(n)) n.setAttribute('data-nr-layout-path','');
      put(n,'--nr-layout-layer',String(layer));
      // A native sticky/fixed ancestor otherwise changes the document coordinate
      // of its absolutely positioned children during scrolling.
      if(/^(fixed|sticky)$/.test(getComputedStyle(n).position)) n.setAttribute('data-nr-layout-unstick','');
    }
    paths.clear(); for(const [n,layer] of nextPaths) paths.set(n,layer);
  }
  function place(n,x,y) {
    if(!n) return;
    const item=items.get(n), r=rect(n);
    item.x=Math.round(item.x+x-r.left-scrollX);
    item.y=Math.round(item.y+y-r.top-scrollY);
    put(n,'--nr-layout-x',px(item.x)); put(n,'--nr-layout-y',px(item.y));
  }
  function fitSearch(n,w) {
    // Start from the normal home width. The native header can reposition its
    // input and buttons on scroll; fit the actual first row, not the dropdown.
    const limit=w-32;
    let width=Math.min(items.get(n).width,limit);
    put(n,'--nr-layout-search-width',px(width));
    const selector='#query, .search_logo, .search_input_box, .search_btns, .btn_search, .search_btn, button, a, [role="button"]';
    for(let pass=0;pass<4;pass++) {
      const shell=rect(n);
      let right=shell.right-1;
      for(const control of n.querySelectorAll(selector)) {
        if(control.closest('#autoFrame, #ac_layer, #recent_search, .autocomplete, [class*="autocomplete"], [class*="recent_search"]')) continue;
        if(!visible(control)) continue;
        const r=rect(control);
        // Only measure controls inside the height of the search row.
        if(r.top<shell.top-3 || r.bottom>shell.bottom+3 || r.height<8 || r.width<8) continue;
        right=Math.max(right,r.right);
      }
      const overflow=Math.ceil(right-shell.right+1);
      if(overflow<=1 || width>=limit) break;
      const next=Math.min(limit,width+overflow);
      if(next<=width) break;
      width=next;
      put(n,'--nr-layout-search-width',px(width));
    }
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
    const menu=document.querySelector('#topAsideArea')||document.querySelector('#topAsideButton');
    const pay=document.querySelector('#topPayArea')||document.querySelector('a.link_pay[data-nlog-area="header.pay"]');
    const active=new Set([search,account,shortcuts,ad,weather,stock,notify,cart,menu,pay].filter(Boolean));
    for(const n of [...items.keys()]) if(!active.has(n)||!visible(n)) unmark(n);
    // Keep existing nodes (including iframes and native event handlers) in place.
    const s=mark(search,'search'), a=mark(account,'account'), c=mark(shortcuts,'shortcuts'), t=mark(ad,'timeboard');
    const weatherCard=mark(weather,'weather'), stockCard=mark(stock,'stock');
    const n=mark(notify,'notify'), k=mark(cart,'cart'), m=mark(menu,'menu'), p=mark(pay,'pay');
    if(!s) {clear();return;}
    // Reserve the central stack in the main flow, not in the header's hit area.
    const reserve=document.querySelector('#container, main#content, main#main')||head;
    if(header!==reserve) {releaseHeader();header=reserve;header.setAttribute('data-nr-layout-reserve','');}
    root().setAttribute('data-nr-home-layout','');
    openAncestors();
    fitSearch(s,w);
    if(c) put(c,'--nr-layout-width',px(Math.min(900,w-48)));
    // Central coordinates NEVER depend on account/menu height. Open menus overlay
    // the document instead of increasing the height of the central layout.
    const center=node=>Math.max(16,(w-rect(node).width)/2);
    const accountX=a?Math.max(16,w-24-rect(a).width):0;
    // Fit the measured stack into the viewport where possible. Never shrink the ad.
    const cards=[weatherCard,stockCard].filter(Boolean);
    const gap=20, total=cards.reduce((sum,node)=>sum+rect(node).width,0)+gap*(cards.length-1);
    const row=total<=w-32;
    // Reserve the native ad height during brief reloads instead of moving the cards.
    const adHeight=t?Math.max(130,rect(t).height):130;
    const stackHeight=rect(s).height+(c?14+rect(c).height:0)+18+adHeight+(cards.length?16+(row?Math.max(...cards.map(node=>rect(node).height)):cards.reduce((sum,node)=>sum+rect(node).height,0)+gap*(cards.length-1)):0);
    const sy=Math.max(96,Math.min(Math.round(h*.34-rect(s).height/2),Math.floor(h-stackHeight-20)));
    const targets=[];
    const add=(node,x,y)=>{if(node)targets.push([node,x,y]);};
    add(a,accountX,64);
    let left=24;
    for(const control of [m,p]) if(control){add(control,left,16);left+=rect(control).width+18;}
    let right=w-24;
    for(const control of [k,n]) if(control){right-=rect(control).width;add(control,right,16);right-=18;}
    add(s,center(s),sy);
    let end=sy+rect(s).height;
    if(c){end+=14;add(c,center(c),end);end+=rect(c).height;}
    end+=18; if(t) add(t,center(t),end); end+=adHeight;
    if(cards.length){
      end+=16;
      if(row){
        let x=(w-total)/2;
        for(const node of cards){add(node,x,end);x+=rect(node).width+gap;}
        end+=Math.max(...cards.map(node=>rect(node).height));
      } else {
        for(const node of cards){add(node,center(node),end);end+=rect(node).height+gap;}
      }
    }
    // Reserve only the central stack. Do not include the expanding account panel.
    put(header,'--nr-layout-reserve',px(Math.max(0,end+20-(rect(header).top+scrollY))));
    for(const [node,x,y] of targets) place(node,x,y);
    // Recalibrate if positioned ancestors change when the header reserve is applied.
    for(const [node,x,y] of targets) place(node,x,y);
  }
  function schedule(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;layout();});}}
  new MutationObserver(records=>{if(records.some(r=>r.type!=='attributes'||r.attributeName!=='style'||r.target.matches('iframe')))schedule();}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['id','class','src','style','data-nr-ad-kind','data-nr-selective-ads','data-nr-empty-ad-slot','data-nr-preserve-ad','hidden','aria-expanded','aria-selected']});
  window.addEventListener('resize',schedule);window.addEventListener('pageshow',schedule);
  // Native sticky header state may update on scroll. Reconcile document coordinates,
  // never use viewport-relative positions for weather/stock.
  window.addEventListener('scroll',schedule,{passive:true});
  document.addEventListener('load',schedule,true);
  chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.homeLayout){enabled=changes.homeLayout.newValue??true;schedule();}});
  chrome.storage.local.get({homeLayout:true}).then(s=>{enabled=s.homeLayout;schedule();});
})();
