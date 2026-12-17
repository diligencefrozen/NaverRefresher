(() => {
  const isSearch=location.hostname==='search.naver.com';
  const isNewsHome=location.hostname==='news.naver.com';
  const isNewsArticle=location.hostname==='n.news.naver.com';
  const isCafe=location.hostname==='section.cafe.naver.com';
  if(isNewsHome||isNewsArticle||isCafe){
    let clean={news:DEFAULTS.news,feed:DEFAULTS.feed};
    function applyCleanup(){
      const root=document.documentElement;if(!root)return;
      root.toggleAttribute('data-ng-news-home',isNewsHome&&!!clean.news);
      root.toggleAttribute('data-ng-news-clips',(isNewsHome||isNewsArticle)&&!!clean.news);
      root.toggleAttribute('data-ng-cafe-home',isCafe&&/^\/ca-fe\/home\/?$/.test(location.pathname)&&!!clean.feed);
    }
    chrome.storage.onChanged.addListener((changes,area)=>{
      if(area!=='local')return;
      for(const key of ['news','feed'])if(key in changes)clean[key]=changes[key].newValue??DEFAULTS[key];
      applyCleanup();
    });
    chrome.storage.local.get(clean).then(value=>{clean=value;applyCleanup();});
    document.addEventListener('DOMContentLoaded',applyCleanup,{once:true});
    window.addEventListener('pageshow',applyCleanup);
    window.addEventListener('popstate',applyCleanup);
    // The Cafe home is a SPA; update the scope on same-document navigations.
    if(isCafe)window.navigation?.addEventListener('navigatesuccess',applyCleanup);
    return;
  }
  const flags=['news','shopping','feed','widget'];
  let settings={...DEFAULTS}, appliedCss='', cssQueue=Promise.resolve(), panel=null, token=0, currentQuery='', page=0, temporaryNative=false, lastUrl='', pending=false;
  function root(){return document.documentElement;}
  function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;}
  function btn(text,fn){const b=el('button','',text);b.type='button';b.addEventListener('click',fn);return b;}
  function direct(query,p=0){const u=new URL('https://www.google.com/search');u.searchParams.set('q',query);u.searchParams.set('hl','ko');u.searchParams.set('gl','kr');if(p)u.searchParams.set('start',p*10);return u.href;}
  function link(text,url,cls='ng-button'){const a=el('a',cls,text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;}
  function queueCss(){cssQueue=cssQueue.catch(()=>{}).then(async()=>{
    const next=settings.customEnabled?(isSearch?settings.customSearchCss:settings.customCss)||'':'';
    if(next===appliedCss)return;
    try{const r=await chrome.runtime.sendMessage({type:'css',old:appliedCss,css:next});if(r?.ok)appliedCss=next;else console.warn('[Naver × Google] CSS 적용 실패',r?.error);}catch(e){console.warn(e);}
  });}
  function queryNow(){if(!isSearch)return '';const u=new URL(location.href);const where=u.searchParams.get('where');if(where && !['nexearch','web',''].includes(where))return '';return (u.searchParams.get('query')||'').trim().slice(0,255);}
  function reset(){token++;pending=false;root()?.removeAttribute('data-ng-replace');panel?.remove();panel=null;chrome.runtime.sendMessage({type:'cancel'}).catch(()=>{});}
  function mount(){const main=document.querySelector('#main_pack');if(!main)return false;if(!panel){panel=el('section','');panel.id='ng-results';panel.setAttribute('aria-label','구글 웹 검색 결과');}if(panel.parentNode!==main)main.prepend(panel);root()?.setAttribute('data-ng-replace','');return true;}
  function header(){
    panel.replaceChildren();
    const head=el('header','ng-top'), group=el('div','ng-brand');
    const title=el('h1','ng-headline'), logo=el('span','ng-google');logo.setAttribute('aria-label','Google');
    [...'Google'].forEach((c,i)=>{const letter=el('span','ng-letter-'+i,c);letter.setAttribute('aria-hidden','true');logo.append(letter);});
    title.append(logo,el('span','ng-headline-tail','로 검색합니다.'));
    group.append(title);
    const actions=el('div','ng-header-actions');actions.append(btn('네이버 결과 보기',()=>{temporaryNative=true;reset();}));
    head.append(group,actions);panel.append(head);
  }
  function showError(msg){panel.querySelector('[role="status"]')?.remove();panel.append(el('p','ng-snippet',msg));const a=el('div','ng-actions');a.append(btn('다시 시도',()=>load(page)),link('구글에서 직접 검색',direct(currentQuery,page)));panel.append(a);}
  async function load(p){if(!mount())return;page=p;const id=++token;pending=true;header();const status=el('p','ng-note','Google 검색 결과를 불러오는 중…');status.setAttribute('role','status');panel.append(status);
    let r;try{r=await chrome.runtime.sendMessage({type:'search',query:currentQuery,page});}catch(e){r={ok:false,error:'확장프로그램 연결 오류. 페이지를 새로고침해 주세요.'};}
    if(id!==token||!panel)return;pending=false;
    if(!r?.ok){showError(r?.error||'검색 결과를 불러올 수 없습니다.');return;}
    panel.querySelector('[role="status"]')?.remove();panel.append(el('p','ng-summary',`“${currentQuery}” · 웹 문서 ${r.items.length}개 · ${page+1}페이지`));
    for(const [index,item] of r.items.entries()){let u;try{u=new URL(item.url);if(!['http:','https:'].includes(u.protocol))continue;}catch{continue;}
      const card=el('article','ng-item');card.style.setProperty('--ng-index',Math.min(index,7));card.append(el('div','ng-site',item.site),el('span','ng-url',u.href),link(item.title,u.href,'ng-title'));if(item.snippet)card.append(el('p','ng-snippet',item.snippet));panel.append(card);}
    const nav=el('div','ng-actions');const prev=btn('이전',()=>{load(page-1);panel.scrollIntoView({block:'start'});});prev.disabled=page===0;const next=btn('다음',()=>{load(page+1);panel.scrollIntoView({block:'start'});});next.disabled=page>=99;nav.append(prev,el('span','ng-note',`${page+1} 페이지`),next,link('Google 원본',direct(currentQuery,page)));panel.append(nav);
  }
  function reconcile(){if(!root())return;for(const f of flags)root().toggleAttribute('data-ng-'+f,!!settings[f]);
    if(!isSearch)return;
    const q=queryNow();const changed=lastUrl!==location.href; if(changed){lastUrl=location.href;temporaryNative=false;if(panel||pending)reset();currentQuery='';}
    if(!settings.google||!q||temporaryNative){if(panel||pending)reset();return;}
    if(!document.querySelector('#main_pack'))return;
    if(q!==currentQuery||!panel){currentQuery=q;load(0);}else if(!panel.isConnected)mount();
  }
  function apply(next){const was=settings.google;settings={...DEFAULTS,...next};if(was!==settings.google)temporaryNative=false;reconcile();queueCss();}
  let scheduled=false;const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;reconcile();});});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;const next={...settings};for(const k of Object.keys(DEFAULTS))if(k in changes)next[k]=changes[k].newValue??DEFAULTS[k];apply(next);});
  chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.type==='resume'){if(!isSearch||!queryNow()){reply({ok:false});return;}temporaryNative=false;currentQuery='';reconcile();reply({ok:true});}});
  chrome.storage.local.get(DEFAULTS).then(v=>{apply(v);observer.observe(document,{childList:true,subtree:true});window.addEventListener('popstate',reconcile);window.addEventListener('pageshow',reconcile);document.addEventListener('DOMContentLoaded',reconcile,{once:true});});
})();
