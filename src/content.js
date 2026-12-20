(() => {
  const isSearch=location.hostname==='search.naver.com';
  const isCafe=location.hostname==='section.cafe.naver.com';
  const isNews=location.hostname==='news.naver.com'||location.hostname.endsWith('.news.naver.com');
  if(isNews){
    // Apply the exact selectors at USER origin across the entire news document.
    const newsCss=`div > div > div > div > div > div > ul > li:nth-of-type(10) > a,
div > div > div > div > div > div > ul > li:nth-of-type(13),
div > div > div > div > div > div > ul > li:nth-of-type(9) > a,
div.ccb_banner_wrap,
div.comp_news_broadcast,
div.main_brick_item._short_subscribe_banner_card_wrapper,
div[persist-key][data-nlog-data][data-nlog-params][bis_skin_checked][style],
li:nth-of-type(10),
li:nth-of-type(11),
li:nth-of-type(12),
li:nth-of-type(13),
li:nth-of-type(14),
li:nth-of-type(9) > a > span,
span:nth-of-type(4) > a,
div.comp_feed_wrap.as_type_plain.mobile_hidden:has(a[href="https://media.naver.com/algorithm"]),
a[data-nlog-area="gnb.premium"][href^="https://contents.premium.naver.com"],
div.outside_area._OUTSIDE_AREA,
div.ct_snb_banner,
div.feed_wrapper,
div.newsct_journalist,
div#channelBanner,
div#channelBannerEvent,
div.media_end_linked,
div.promotion,
div.related_issue,
div.r_group_comp.ad_box:has([data-unitid="p_news_newsend"]),
div.ends_btn._LIKE_HIDE,
div.more_news2_wrap,
div.news_common_aside,
div.main_aside_inner._MAIN_ASIDE_INNER,
iframe._aside._GRID_TEMPLATE_ASIDE_IFRAME {
  display: none !important;
}`;
    let enabled=false, changed=false, applied=false, queue=Promise.resolve();
    function applyAsideCleanup(){
      document.documentElement?.toggleAttribute('data-ng-news-aside-hide',enabled);
    }
    document.addEventListener('DOMContentLoaded',applyAsideCleanup,{once:true});
    function applyNews(){
      applyAsideCleanup();
      queue=queue.catch(()=>{}).then(async()=>{
        const next=enabled;
        if(next===applied)return;
        try{
          const result=await chrome.runtime.sendMessage({type:'css',old:applied?newsCss:'',css:next?newsCss:''});
          if(result?.ok)applied=next;
          else console.warn('[NaverRefresher] News CSS:',result?.error);
        }catch(e){console.warn('[NaverRefresher] News CSS:',e);}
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
  function header(){
    panel.replaceChildren();
    const head=el('header','ng-top'), group=el('div','ng-brand');
    const title=el('h1','ng-headline'), logo=el('span','ng-google');logo.setAttribute('aria-label','Google');
    [...'Google'].forEach((c,i)=>{const letter=el('span','ng-letter-'+i,c);letter.setAttribute('aria-hidden','true');logo.append(letter);});
    title.append(logo,el('span','ng-headline-tail','로 검색합니다.'));
    group.append(title);
    const actions=el('div','ng-header-actions');actions.append(btn('네이버 결과 보기',()=>reset('manual-native')));
    head.append(group,actions);panel.append(head);
  }
  function validItems(response) {
    if (response?.ok!==true || !Array.isArray(response.items)) return [];
    const items=[];
    for (const item of response.items) {
      if (typeof item?.title!=='string' || !item.title.trim() || typeof item.url!=='string') continue;
      try {
        const u=new URL(item.url);
        if (!['http:','https:'].includes(u.protocol) || u.username || u.password) continue;
        items.push({title:item.title, url:u.href,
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
    const {page,query,hasNext}=result;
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
    nav.append(prev,el('span','ng-note',`${page+1} 페이지`),next,link('Google 원본',direct(query,page)));
    return nav;
  }
  function renderResults(request, items, hasNext) {
    const {query,page}=request;
    const result={query,page,hasNext};
    const fragment=document.createDocumentFragment();
    fragment.append(el('p','ng-summary',`“${query}” · 웹 문서 ${items.length}개 · ${page+1}페이지`));
    for (const [index,item] of items.entries()) {
      const card=el('article','ng-item');
      card.style.setProperty('--ng-index',Math.min(index,7));
      card.append(el('div','ng-site',item.site),el('span','ng-url',item.url),link(item.title,item.url,'ng-title'));
      if (item.snippet) card.append(el('p','ng-snippet',item.snippet));
      fragment.append(card);
    }
    fragment.append(navigationBar(result,false));
    panel.querySelector('.ng-actions')?.remove();
    request.status.replaceWith(fragment);
    confirmed=result;
    phase='success';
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
    header();
    panel.append(status);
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
    for (const f of flags) root().toggleAttribute('data-ng-'+f,!!settings[f]);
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
    if (area!=='local') return;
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
      if (pending || phase==='success') reset();
    });
    window.addEventListener('pageshow',event=>{
      suspended=false;
      if (event.persisted) readSettings();
      else reconcile();
    });
  }
  readSettings();
})();
