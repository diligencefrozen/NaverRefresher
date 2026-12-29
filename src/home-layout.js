// Desktop home only. Keep the original elements, listeners and ad iframe connected.
(() => {
  if (window !== window.top || !['www.naver.com','naver.com'].includes(location.hostname) || location.pathname !== '/') return;
  const root = () => document.documentElement;
  const cardSelector = '[class*="Layout-module__content_area"], [role="region"]';
  const vars = ['--nr-layout-x','--nr-layout-y','--nr-layout-width','--nr-layout-search-width'];
  const items = new Map();
  const opened = new Set();
  const paths = new Map();
  const STRUCTURE=1, SIZE=2, POSITION=4, SEARCH=8;
  const relevant=[
    '#search_area,#sform,#header,header,#container,main#content,main#main,#account',
    '#shortcutArea,#shortcut_area,#weather,#stock,#topNotiArea,#topShoppingArea',
    '#topAsideArea,#topAsideButton,#topPayArea,button.btn_notify,a.link_shopping,a.link_pay',
    '[data-nr-timeboard-target],[role="region"][aria-label],[class*="DailyBoardView-module__header_title"]',
    '[data-nlog-area="weather.home"],[data-nlog-area="finance.home"]'
  ].join(',');
  let enabled=false, observing=false, frame=0, dirty=0;
  let header=null, nodes=null, targets=[];
  const ro=new ResizeObserver(entries=>{
    const changed=entries.filter(e=>items.has(e.target));
    if(changed.some(e=>!e.contentRect.width || !e.contentRect.height)) schedule(STRUCTURE);
    else if(changed.length) schedule(SIZE);
  });
  const rect = n => n.getBoundingClientRect();
  const px = n => `${Math.round(n)}px`;
  const put = (n,k,v) => { if(n.style.getPropertyValue(k)!==v) n.style.setProperty(k,v); };
  function visible(n) {
    if(!n?.isConnected) return false;
    const r=rect(n);
    return r.width>0 && r.height>0 && getComputedStyle(n).visibility!=='hidden';
  }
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
    if(frame) cancelAnimationFrame(frame);
    frame=dirty=0;
    nodes=null;
    targets=[];
    ro.disconnect();
    root()?.removeAttribute('data-nr-home-layout');
    for(const n of [...items.keys()]) unmark(n);
    for(const n of opened) n.removeAttribute('data-nr-layout-open');
    for(const n of paths.keys()) {n.removeAttribute('data-nr-layout-path'); n.removeAttribute('data-nr-layout-unstick'); n.style.removeProperty('--nr-layout-layer');}
    paths.clear(); opened.clear(); releaseHeader();
  }
  function slotFor(n) {
    let slot=n;
    const boundary='#wrap,#header,#container,#content,#main,#left-content,#right-content,#left_content,#right_content,#account,#search_area,[class*="Layout-module__left"],[class*="Layout-module__right"]';
    for(let i=0;i<8;i++) {
      const p=slot.parentElement;
      if(!p || !p.matches('div,section,aside') || p.matches(boundary)) break;
      const children=[...p.children].filter(c=>!c.matches('script,style,link,template'));
      if(children.length!==1 || children[0]!==slot || [...p.childNodes].some(c=>c.nodeType===3 && c.textContent.trim())) break;
      const a=rect(slot), b=rect(p);
      if(b.width>a.width+32 || b.height>a.height+32 || b.height<1) break;
      slot=p;
    }
    return slot;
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
    if(item && item.role!==role) {unmark(n);item=null;}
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
      n.setAttribute('data-nr-layout-role',role);
      if(!['notify','cart','menu','pay'].includes(role)) ro.observe(n);
    }
    return n;
  }
  function openAncestors() {
    const needed=new Set(), nextPaths=new Map(), sticky=new Set(), checked=new Set();
    const layers={account:80,notify:90,cart:90,menu:90,pay:90,search:30,shortcuts:10,timeboard:5,weather:8,stock:8};
    for(const [n,item] of items) for(let p=n.parentElement;p && p!==document.body && p!==root();p=p.parentElement) {
      if(!checked.has(p)) {
        checked.add(p);
        const style=getComputedStyle(p);
        if(opened.has(p) || /hidden|clip|auto|scroll/.test(style.overflowX+' '+style.overflowY)) needed.add(p);
        if(/^(fixed|sticky)$/.test(style.position)) sticky.add(p);
      }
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
      if(sticky.has(n)) n.toggleAttribute('data-nr-layout-unstick',true);
    }
    paths.clear(); for(const [n,layer] of nextPaths) paths.set(n,layer);
  }
  function place() {
    // Read all document coordinates before changing any offsets.
    const changes=[];
    const sx=scrollX, sy=scrollY;
    for(const [node,x,y] of targets) {
      const item=items.get(node), r=rect(node);
      const dx=Math.round(x-r.left-sx), dy=Math.round(y-r.top-sy);
      if(dx || dy) changes.push({node,item,dx,dy});
    }
    for(const {node,item,dx,dy} of changes) {
      item.x+=dx; item.y+=dy;
      put(node,'--nr-layout-x',px(item.x));
      put(node,'--nr-layout-y',px(item.y));
    }
    return changes.length>0;
  }
  function fitSearch(n,w) {
    // Start from the normal home width. The native header can reposition its
    // input and buttons on scroll; fit the actual first row, not the dropdown.
    const limit=w-32;
    let width=Math.min(items.get(n).width,limit);
    put(n,'--nr-layout-search-width',px(width));
    const selector='#query, .search_logo, .search_input_box, .search_btns, .btn_search, .search_btn, button, a, [role="button"]';
    const controls=[...n.querySelectorAll(selector)].filter(control=>
      !control.closest('#autoFrame, #ac_layer, #recent_search, .autocomplete, [class*="autocomplete"], [class*="recent_search"]'));
    for(let pass=0;pass<4;pass++) {
      const shell=rect(n);
      let right=shell.right-1;
      for(const control of controls) {
        const r=rect(control);
        // Only measure controls inside the height of the search row.
        if(r.top<shell.top-3 || r.bottom>shell.bottom+3 || r.height<8 || r.width<8 || getComputedStyle(control).visibility==='hidden') continue;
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
  function discover() {
    const search=document.querySelector('#search_area');
    const head=search?.closest('#header,header');
    if(!head || !visible(search) || !search.querySelector('#sform')) {clear(); return;}
    const account=document.querySelector('#account');
    const shortcuts=document.querySelector('#shortcutArea, #shortcut_area');
    const candidate=document.querySelector('[data-nr-timeboard-target]');
    const ad=visible(candidate)?slotFor(candidate):null;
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
    const weatherCard=mark(weather,'weather'), stockCard=stock===weather?null:mark(stock,'stock');
    const n=mark(notify,'notify'), k=mark(cart,'cart'), m=mark(menu,'menu'), p=mark(pay,'pay');
    if(!s) {clear();return;}
    // Reserve the central stack in the main flow, not in the header's hit area.
    const reserve=document.querySelector('#container, main#content, main#main')||head;
    if(header!==reserve) {releaseHeader();header=reserve;header.setAttribute('data-nr-layout-reserve','');}
    root().toggleAttribute('data-nr-home-layout',true);
    openAncestors();
    nodes={s,a,c,t,weatherCard,stockCard,n,k,m,p};
  }
  function measure(w,h,fit) {
    const {s,a,c,t,weatherCard,stockCard,n,k,m,p}=nodes;
    if(fit) fitSearch(s,w);
    if(c) put(c,'--nr-layout-width',px(Math.min(900,w-48)));
    const boxes=new Map();
    for(const node of items.keys()) boxes.set(node,rect(node));
    const box=node=>boxes.get(node);
    const center=node=>Math.max(16,(w-box(node).width)/2);
    const accountX=a?Math.max(16,w-24-box(a).width):0;
    const accountY=64;
    // Remember the closed card. An expanded mail/service panel is an overlay.
    if(a) {
      const item=items.get(a);
      if(!item.closedHeight || !a.querySelector('[role="tab"][aria-selected="true"]')) {
        item.closedHeight=box(a).height;
      }
    }
    // Fit the measured stack into the viewport where possible. Never shrink the ad.
    const cards=[weatherCard,stockCard].filter(Boolean);
    const gap=20, total=cards.reduce((sum,node)=>sum+box(node).width,0)+gap*(cards.length-1);
    const row=total<=w-32;
    // Reserve the native ad height during brief reloads instead of moving the cards.
    const adHeight=t?Math.max(130,box(t).height):130;
    targets=[];
    const add=(node,x,y)=>{if(node)targets.push([node,x,y]);};
    add(a,accountX,accountY);
    let left=24;
    for(const control of [m,p]) if(control){add(control,left,16);left+=box(control).width+18;}
    let right=w-24;
    for(const control of [k,n]) if(control){right-=box(control).width;add(control,right,16);right-=18;}
    // Build relative rows first. Only rows extending into the account column
    // need vertical clearance. Include the search outline's 17px overhang.
    const stack=[];
    let minTop=96;
    function stackAt(node,x,y) {
      stack.push([node,x,y]);
      const rightEdge=x+box(node).width+(node===s?17:0);
      if(a && rightEdge+gap>accountX) {
        minTop=Math.max(minTop,Math.ceil(accountY+items.get(a).closedHeight+gap-y));
      }
    }
    stackAt(s,center(s),0);
    let end=box(s).height;
    if(c){end+=14;stackAt(c,center(c),end);end+=box(c).height;}
    end+=18; if(t) stackAt(t,center(t),end); end+=adHeight;
    if(cards.length){
      end+=16;
      if(row){
        let x=(w-total)/2;
        for(const node of cards){stackAt(node,x,end);x+=box(node).width+gap;}
        end+=Math.max(...cards.map(node=>box(node).height));
      } else {
        for(const node of cards){stackAt(node,center(node),end);end+=box(node).height+gap;}
      }
    }
    // On short screens allow scrolling instead of pulling search over login.
    const top=Math.max(minTop,Math.min(Math.round(h*.34-box(s).height/2),Math.floor(h-end-gap)));
    for(const [node,x,y] of stack) add(node,x,top+y);
    put(header,'--nr-layout-reserve',px(Math.max(0,top+end+gap-(rect(header).top+scrollY))));
  }
  function desktop() {
    return enabled && (root()?.clientWidth||window.innerWidth)>=900 && window.innerHeight>=500;
  }
  function layout() {
    frame=0;
    const work=dirty;
    dirty=0;
    if(!desktop()) {refresh();return;}
    try {
      const discoverNodes=(work&STRUCTURE) || !nodes || !header?.isConnected ||
        targets.some(([node])=>!node.isConnected);
      if(discoverNodes) discover();
      if(!nodes) return;
      if(discoverNodes || (work&(SIZE|SEARCH))) {
        measure(root().clientWidth,window.innerHeight,discoverNodes || (work&SEARCH));
        // A moved ancestor can shift its children. Only correct residual error.
        if(place()) place();
      } else place();
    } catch {clear();}
  }
  function schedule(reason) {
    if(!observing || (!nodes && reason===POSITION)) return;
    dirty|=reason;
    if(!frame) frame=requestAnimationFrame(layout);
  }
  function affectsStructure(n) {
    return n.nodeType===1 && (n.matches(relevant) || n.querySelector(relevant));
  }
  const observer=new MutationObserver(records=>{
    for(const {type,target,attributeName,addedNodes,removedNodes} of records) {
      if(type==='attributes') {
        if(attributeName==='aria-selected') {
          if(nodes?.a?.contains(target)) schedule(SIZE);
          continue;
        }
        if(attributeName==='style') {
          // Watch native elements becoming visible, excluding our own inline writes.
          if(!items.has(target) && !paths.has(target) && target!==header && target.matches(relevant)) schedule(STRUCTURE);
          continue;
        }
        if(attributeName==='class' && nodes && target.matches('#header,header,#search_area')) {
          schedule(SEARCH);
          continue;
        }
        if(attributeName==='data-nr-timeboard-target' || items.has(target) || paths.has(target) ||
           target.matches(relevant)) {schedule(STRUCTURE);return;}
      } else if([...addedNodes,...removedNodes].some(affectsStructure) ||
                [...items.keys()].some(n=>!n.isConnected) || target.closest?.('[data-nr-layout-role="timeboard"]')) {
        schedule(STRUCTURE);return;
      }
      if(target.closest?.('#search_area') && !target.closest('#autoFrame,#ac_layer,#recent_search,.autocomplete')) schedule(SEARCH);
    }
  });
  function refresh() {
    if(!desktop()) {
      observing=false;
      observer.disconnect();
      clear();
      return;
    }
    if(!observing) {
      observing=true;
      // Layout attributes are never observed.
      observer.observe(document,{subtree:true,childList:true,attributes:true,
        attributeFilter:['id','class','style','hidden','aria-label','aria-selected','data-nlog-area','data-nr-timeboard-target']});
    }
    schedule(STRUCTURE);
  }
  window.addEventListener('resize',refresh);
  window.addEventListener('pageshow',refresh);
  window.addEventListener('scroll',()=>schedule(POSITION),{passive:true});
  document.addEventListener('load',event=>{
    if(!observing) return;
    if(event.target.matches?.('iframe[data-nr-timeboard-target],link[rel="stylesheet"]')) schedule(STRUCTURE);
    else if(event.target.closest?.('#search_area')) schedule(SEARCH);
  },true);
  let changed=false;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local' || !changes.homeLayout) return;
    changed=true;
    enabled=changes.homeLayout.newValue??DEFAULTS.homeLayout;
    refresh();
  });
  chrome.storage.local.get({homeLayout:DEFAULTS.homeLayout}).then(s=>{
    if(!changed) {enabled=s.homeLayout;refresh();}
  }).catch(()=>{if(!changed) clear();});
})();
