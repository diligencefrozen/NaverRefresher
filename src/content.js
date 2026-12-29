(() => {
  const isSearch=location.hostname==='search.naver.com';
  const isCafe=location.hostname==='section.cafe.naver.com';
  const isNews=location.hostname==='news.naver.com'||location.hostname.endsWith('.news.naver.com');
  if(isNews){
    // Apply the exact selectors at USER origin across the entire news document.
    const newsCss=`${globalThis.nrNewsBlockSelector} {
  --nr-counted-block: news !important;
  display: none !important;
}`;
    let enabled=false, changed=false, applied=false, queue=Promise.resolve();
    function applyAsideCleanup(){
      document.documentElement?.toggleAttribute('data-ng-news-aside-hide',enabled);
      globalThis.nrRefreshBlockCount?.();
    }
    document.addEventListener('DOMContentLoaded',applyAsideCleanup,{once:true});
    function applyNews(){
      applyAsideCleanup();
      queue=queue.catch(()=>{}).then(async()=>{
        const next=enabled;
        if(next===applied)return;
        try{
          const result=await chrome.runtime.sendMessage({type:'css',old:applied?newsCss:'',css:next?newsCss:''});
          if(result?.ok) {
            applied=next;
            globalThis.nrRefreshBlockCount?.();
          }
          else console.warn('[네이버 차단기] News CSS:',result?.error);
        }catch(e){console.warn('[네이버 차단기] News CSS:',e);}
      });
    }
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local'||!('feed' in changes))return;
      changed=true;enabled=!!(changes.feed.newValue??DEFAULTS.feed);applyNews();
    });
    chrome.storage.local.get({feed:DEFAULTS.feed}).then(value=>{
      if(!changed)enabled=!!value.feed;applyNews();
    });
    window.addEventListener('pageshow',applyNews);
    return;
  }
  if(isCafe){
    // Keep cleanup independent of Cafe SPA route changes.
    const cleanupAttribute='data-ng-cafe-home';
    let enabled=false, changed=false;
    function applyCleanup(){
      document.documentElement?.toggleAttribute(cleanupAttribute,enabled);
      globalThis.nrRefreshBlockCount?.();
    }
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local'||!('feed' in changes))return;
      changed=true;
      enabled=!!(changes.feed.newValue??DEFAULTS.feed);
      applyCleanup();
    });
    chrome.storage.local.get({feed:DEFAULTS.feed}).then(value=>{
      if(!changed)enabled=!!value.feed;
      applyCleanup();
    });
    document.addEventListener('DOMContentLoaded',applyCleanup,{once:true});
    window.addEventListener('pageshow',applyCleanup);
    return;
  }
  const flags=['news','shopping','feed','widget'];
  const pageKeys=[...flags,'google','googleConsent'];
  let settings={...DEFAULTS};
  let ready=false, suspended=false, lastUrl='', phase='idle', panel=null;
  let token=0, pending=null, confirmed=null;
  const recentPages=new Map();
  let concise=false;
  function root(){return document.documentElement;}
  function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;}
  function btn(text,fn){const b=el('button','',text);b.type='button';b.addEventListener('click',fn);return b;}
  function direct(query,p=0){const u=new URL('https://www.google.com/search');u.searchParams.set('q',query);u.searchParams.set('hl','ko');u.searchParams.set('gl','kr');if(p)u.searchParams.set('start',p*10);return u.href;}
  function link(text,url,cls='ng-button'){const a=el('a',cls,text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
  function queryNow(){if(!isSearch)return '';const u=new URL(location.href);const where=u.searchParams.get('where');if(where && !['nexearch','web',''].includes(where))return '';return (u.searchParams.get('query')||'').trim().slice(0,255);}
  function cancel(request) {
    try { chrome.runtime.sendMessage({type:'cancel', requestId:request.id}).catch(()=>{}); } catch {}
  }
  function reset(next='idle') {
    if (pending) {
      clearTimeout(pending.timer);
      cancel(pending);
    }
    pending=null;
    confirmed=null;
    recentPages.clear();
    phase=next;
    root()?.removeAttribute('data-ng-replace');
    panel?.remove();
    panel=null;
  }
  function mount() {
    const main=document.getElementById('main_pack');
    if (main && panel && panel.parentNode!==main) main.prepend(panel);
    root()?.toggleAttribute('data-ng-replace', !!main && phase==='success' && panel?.parentNode===main);
  }
  function header(query,page){
    panel.replaceChildren();
    const head=el('header','ng-top'), sources=el('div','ng-sources');
    sources.setAttribute('role','group');
    sources.setAttribute('aria-label','검색 결과 선택');
    const google=btn('Google',()=>choose(true));
    const native=btn('네이버',()=>choose(false));
    google.disabled=true;
    function choose(showGoogle) {
      if (!panel?.contains(head)) return;
      const body=panel.querySelector('.ng-body');
      if (!body) { if (!showGoogle) reset('manual-native'); return; }
      phase=showGoogle?'success':'show-native';
      body.hidden=!showGoogle;
      google.setAttribute('aria-pressed',String(showGoogle));
      native.setAttribute('aria-pressed',String(!showGoogle));
      mount();
    }
    google.setAttribute('aria-pressed','true');
    native.setAttribute('aria-pressed','false');
    native.setAttribute('aria-label','네이버 결과 보기');
    sources.append(google,native);
    const original=link('Google 원본 ↗',direct(query,page),'ng-original');
    original.hidden=true;
    head.append(sources,original);
    panel.append(head);
  }
  function validItems(response) {
    if (response?.ok!==true || !Array.isArray(response.items)) return [];
    const items=[];
    for (const item of response.items) {
      if (typeof item?.title!=='string' || !item.title.trim() || typeof item.url!=='string') continue;
      try {
        const u=new URL(item.url);
        if (!['http:','https:'].includes(u.protocol) || u.username || u.password) continue;
        items.push({title:item.title, url:u.href,host:u.hostname.replace(/^www\./,''),
          site:typeof item.site==='string'?item.site:u.hostname,
          snippet:typeof item.snippet==='string'?item.snippet:''});
      } catch { continue; }
    }
    return items;
  }
  function showError(request, message) {
    phase='native-fallback';
    root()?.removeAttribute('data-ng-replace');
    const {query,page}=request;
    const [google,native]=panel.querySelectorAll('.ng-sources button');
    google.setAttribute('aria-pressed','false');
    native.setAttribute('aria-pressed','true');
    native.textContent='네이버만 보기';
    const actions=el('div','ng-actions');
    actions.append(btn('다시 시도',()=>{
      if (phase==='native-fallback' && token===request.id) load(page);
    }),link('Google에서 직접 검색',direct(query,page)));
    if (!panel.contains(request.status)) panel.append(request.status);
    request.status.textContent=message+' 네이버 결과를 표시합니다.';
    panel.querySelector('.ng-actions')?.remove();
    panel.append(actions);
  }
  function navigationBar(result, busy) {
    const {page,hasNext}=result;
    const nav=el('div','ng-actions');
    const go=target=>{
      if (phase!=='success' || confirmed!==result) return;
      load(target);
      if (panel?.isConnected) panel.scrollIntoView({block:'start'});
    };
    const prev=btn('이전',()=>go(page-1));
    const next=btn('다음',()=>go(page+1));
    prev.disabled=busy || page===0;
    next.disabled=busy || page>=99 || hasNext!==true;
    nav.append(prev,el('span','ng-note',`${page+1} 페이지`),next);
    return nav;
  }
  function resultRow(item,query) {
    const row=el('article','ng-item');
    const source=el('div','ng-source'), info=el('div','ng-info');
    const monogram=el('span','ng-monogram',item.host.charAt(0).toUpperCase());
    monogram.setAttribute('aria-hidden','true');
    info.append(el('div','ng-site',item.site),el('div','ng-url',item.host));
    const copy=btn('링크 복사',async event=>{
      if (!event.isTrusted) return;
      try { await navigator.clipboard.writeText(item.url); copy.textContent='복사됨'; }
      catch { copy.textContent='복사 실패'; }
      setTimeout(()=>{copy.textContent='링크 복사';},1800);
    });
    copy.className='ng-copy';
    copy.setAttribute('aria-label',item.title+' 링크 복사');
    source.append(monogram,info,copy);
    row.append(source,link(item.title,item.url,'ng-title'));
    if (item.snippet) {
      const snippet=el('p','ng-snippet');
      const terms=query.split(/\s+/).filter(t=>t.length>=2).slice(0,8)
        .map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
      if (terms.length) {
        const parts=item.snippet.split(new RegExp('('+terms.join('|')+')','ig'));
        parts.forEach((part,i)=>snippet.append(i%2 ? el('mark','',part) : part));
      } else snippet.textContent=item.snippet;
      row.append(snippet);
    }
    return row;
  }
  function renderResults(request, items, hasNext) {
    const {query,page}=request;
    const result={query,page,hasNext};
    const body=el('div','ng-body'), tools=el('div','ng-tools');
    const input=el('input','ng-filter'), sites=el('select','ng-sites');
    input.type='search';
    input.autocomplete='off';
    input.placeholder='이 페이지 결과에서 찾기';
    input.setAttribute('aria-label',input.placeholder);
    sites.setAttribute('aria-label','사이트별 결과');
    sites.add(new Option('모든 사이트',''));
    for (const host of new Set(items.map(item=>item.host))) sites.add(new Option(host,host));
    const toggle=btn('간단히',()=>{ concise=!concise; density(); });
    function density() {
      body.classList.toggle('ng-concise',concise);
      toggle.setAttribute('aria-pressed',String(concise));
      toggle.textContent=concise?'요약 보기':'간단히';
    }
    density();
    tools.append(input,sites,toggle);
    const summary=el('p','ng-summary');
    summary.setAttribute('role','status');
    const rows=items.map(item=>resultRow(item,query));
    const clear=btn('필터 초기화',()=>{input.value='';sites.value='';filter();input.focus();});
    const empty=el('div','ng-empty');
    empty.append('조건에 맞는 결과가 없습니다.',clear);
    const normalize=s=>s.normalize('NFKC').toLowerCase();
    const haystacks=items.map(item=>normalize([item.title,item.site,item.host,item.snippet].join(' ')));
    function filter() {
      const words=normalize(input.value).trim().split(/\s+/);
      let count=0;
      items.forEach((item,i)=>{
        const show=(!sites.value || sites.value===item.host) && words.every(word=>haystacks[i].includes(word));
        rows[i].hidden=!show;
        if (show) count++;
      });
      summary.textContent=`${page+1}페이지 · ${count===items.length ? count : count+' / '+items.length}개 결과`;
      empty.hidden=count>0;
    }
    input.addEventListener('input',filter);
    sites.addEventListener('change',filter);
    filter();
    body.append(tools,summary,...rows,empty,navigationBar(result,false));
    panel.querySelector('.ng-actions')?.remove();
    request.status.replaceWith(body);
    panel.querySelector('.ng-sources button').disabled=false;
    panel.querySelector('.ng-original').hidden=false;
    confirmed=result;
    phase='success';
    recentPages.delete(page);
    recentPages.set(page,{items,hasNext});
    if (recentPages.size>5) recentPages.delete(recentPages.keys().next().value);
  }
  function finish(request, response) {
    if (pending!==request) return;
    clearTimeout(request.timer);
    if (request.url!==location.href || request.query!==queryNow() || !googleEnabled(settings)) {
      reset();
      reconcile();
      return;
    }
    pending=null;
    const items=validItems(response);
    if (items.length && panel.contains(request.status)) renderResults(request,items,response.hasNext);
    else showError(request,typeof response?.error==='string' ? response.error : 'Google 결과를 가져오지 못했습니다.');
    mount();
  }
  async function load(page) {
    if (pending || page<0 || page>99 || suspended || !ready || !googleEnabled(settings)) return;
    if (lastUrl!==location.href) { reconcile(); return; }
    const query=queryNow();
    if (!query || !document.getElementById('main_pack')) return;
    phase='loading';
    if (!panel) {
      panel=el('section','');
      panel.id='ng-results';
      panel.setAttribute('data-nf-owned','');
      panel.setAttribute('aria-label','구글 웹 검색 결과');
    }
    const status=el('p','ng-note');
    status.setAttribute('role','status');
    const request={id:++token,url:lastUrl,query,page,status};
    pending=request;
    header(query,page);
    panel.append(status);
    if (recentPages.has(page)) {
      const saved=recentPages.get(page);
      pending=null;
      renderResults(request,saved.items,saved.hasNext);
      mount();
      return;
    }
    if (confirmed) panel.append(navigationBar(confirmed,true));
    mount();
    status.textContent='Google 검색 결과를 불러오는 중…';
    // Also recover if a worker or a Chrome API stops responding.
    request.timer=setTimeout(()=>{
      cancel(request);
      finish(request,{ok:false,error:'Google 검색 시간이 초과되었습니다.'});
    },18000);
    let response;
    try {
      response=await chrome.runtime.sendMessage({type:'search',requestId:request.id,query,page});
    } catch {
      response={ok:false,error:'확장 프로그램에 연결하지 못했습니다.'};
    }
    finish(request,response);
  }
  function reconcile() {
    if (!ready || suspended || !root()) return;
    for (const f of flags) {
      const attr='data-ng-'+f;
      if (root().hasAttribute(attr)===!!settings[f]) continue;
      root().toggleAttribute(attr,!!settings[f]);
      globalThis.nrRefreshBlockCount?.();
    }
    if (!isSearch) return;
    if (lastUrl!==location.href) {
      lastUrl=location.href;
      reset();
    }
    if (!googleEnabled(settings) || phase==='manual-native') return;
    if (phase==='idle') load(0);
    else mount();
  }
  function apply(next) {
    const was=googleEnabled(settings);
    settings={...DEFAULTS,...next};
    if (isSearch && was!==googleEnabled(settings)) reset();
    reconcile();
  }
  const changesDuringRead={};
  let reading=false;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=='local' || !pageKeys.some(key=>key in changes)) return;
    const next=ready?{...settings}:changesDuringRead;
    for (const k of pageKeys) if (k in changes) next[k]=changes[k].newValue??DEFAULTS[k];
    if (ready) apply(next);
    else if (!reading) readSettings();
  });
  async function readSettings() {
    if (reading) return;
    reading=true;
    ready=false;
    let value;
    try { value=await chrome.storage.local.get(pageKeys); }
    catch {
      if (isSearch) reset();
      return;
    } finally { reading=false; }
    ready=true;
    apply({...value,...changesDuringRead});
    for (const key of Object.keys(changesDuringRead)) delete changesDuringRead[key];
  }
  new MutationObserver(reconcile).observe(document,isSearch
    ? {childList:true,subtree:true,attributeFilter:['id']}
    : {childList:true});
  if (isSearch) {
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if (message?.type!=='resume') return;
      if (!ready || suspended || !googleEnabled(settings) || !queryNow() || pending) {
        reply({ok:false});
        return;
      }
      reset();
      reconcile();
      reply({ok:true});
    });
    window.navigation?.addEventListener('currententrychange',reconcile);
    window.addEventListener('popstate',reconcile);
    window.addEventListener('hashchange',reconcile);
    window.addEventListener('pagehide',()=>{
      suspended=true;
      if (phase==='show-native') reset('manual-native');
      else if (pending || phase==='success') reset();
      recentPages.clear();
    });
    window.addEventListener('pageshow',event=>{
      suspended=false;
      if (event.persisted) readSettings();
      else reconcile();
    });
  }
  readSettings();
})();
