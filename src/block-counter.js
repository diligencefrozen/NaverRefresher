// Count cosmetic rules only. Never inspect text, links, search terms or iframe contents.
(() => {
  const host=location.hostname;
  const chzzk=/(^|\.)chzzk\.naver\.com$/.test(host);
  const cafe=/(^|\.)cafe\.naver\.com$/.test(host);
  const news=/(^|\.)news\.naver\.com$/.test(host) || host==='media.naver.com';
  if (window!==window.top && !(cafe && window.name==='cafe_main' &&
      /^https:\/\/([\w-]+\.)*cafe\.naver\.com$/.test(location.ancestorOrigins?.[0]))) return;
  const main=['naver.com','www.naver.com','search.naver.com'].includes(host);
  if (!main && !news && !cafe && !chzzk) return;
  if (globalThis.nrRefreshBlockCount) return;
  const adCandidates=[
    'a.link_service','button.ad_tag','.gfa_rollingboard','.banner_ad_wrapper','[data-role="gfdTopimgWrapper"]',
    'iframe','[data-nr-empty-ad-slot]','.nbanner_area','#da_public_left','#da_public_right',
    '#veta_time2','#right-ad-1','#right-ad-2','#pc-main-ad-div-p_main_rightside_understock',
    '#pc-main-ad-div-p_main_rightbottom_widget','[class*="Layout-module__banner_area"]',
    'img[alt^="[광고]"]','.banner_download','.banner_top.type_bird','img[alt="12·29 여객기 참사 2주기"]'
  ].join(',');
  const empty=()=>({ads:0,home:0,news:0,cafe:0,chzzk:0,members:0,comments:0,filters:0});
  const seen=new WeakSet(), totals=empty();
  let acknowledged=empty(),last='',timer=0,stopped=false,retries=0,revision=0;

  function candidates() {
    const root=document.documentElement;
    const found=new Map();
    function find(selector,kind) {
      for (const node of document.querySelectorAll(selector)) {
        if (node.matches('a.link_service') && node.parentElement?.matches('li')) found.set(node.parentElement,null);
        found.set(node,kind);
      }
    }
    if (chzzk) {
      find('[data-nr-chzzk-hidden],[data-nr-chat-mute],#sidebar [class*="_section_"]:has(a[href^="/category/"]),'+
        '#aside-chatting > div:has([class*="_ranking_button_"]),[class*="chatting_message"] button[class*="_nickname_"] [class*="_wrapper_"]',null);
      return found;
    }
    if (main) {
      // Broad ad candidates always require an explicit CSS marker.
      if (root.hasAttribute('data-nr-selective-ads')) find(adCandidates,null);
      if (root.hasAttribute('data-nr-home')) {
        const ids={news:'newsstand',shopping:'shopping',feed:'feed',widget:'widgetboard'};
        for (const [flag,id] of Object.entries(ids)) {
          if (root.hasAttribute('data-ng-'+flag)) find('#'+id+',#'+id+'_area','home');
        }
      }
    } else {
      if (root.hasAttribute('data-nr-ad-tag')) find('button.ad_tag',null);
      if (root.hasAttribute('data-ng-cafe-home')) find(
        '.section_home_town,.aside_feed > .feed_popular,.editors_pick,.home_theme,'+
        '.aside_feed:has(> .feed_popular):not(:has(> :not(.feed_popular,script,style,template))),'+
        'a.btn_gnb:is([data-nlog-area="gnb.goto_popular"],[data-nlog-area="gnb.goto_region"],'+
        '[href="/ca-fe/home/cafe-hots"],[href="/ca-fe/home/town"])','cafe');
      if (news && root.hasAttribute('data-ng-news-aside-hide')) {
        find(globalThis.nrNewsBlockSelector || '.comp_news_broadcast,.news_common_aside,.main_aside_inner._MAIN_ASIDE_INNER,iframe._GRID_TEMPLATE_ASIDE_IFRAME','news');
      }
      for (const node of document.querySelectorAll('[data-nr-filtered="hide"]')) {
        const reason=node.getAttribute('data-nr-block-kind');
        const comment=news && (reason==='comments' || node.matches('#comment,#newsct_comment,#cbox_module,.newsct_comment,.u_cbox'));
        found.set(node,comment?'comments':cafe && reason==='members'?'members':'filters');
      }
    }
    return found;
  }

  async function publish(counts) {
    if (!chrome.runtime?.id) { stop(); return; }
    const seq=++revision;
    const snapshot={...totals};
    const result=await chrome.runtime.sendMessage({
      type:'nrBlockCounts',counts,totals:snapshot,acknowledged,seq
    }).catch(()=>null);
    if (seq!==revision || stopped) return;
    if (result?.ok) {
      acknowledged=snapshot;
      retries=0;
    } else {
      last='';
      if (retries<5 && !timer) timer=setTimeout(collect,250*2**retries++);
    }
    return {counts:result?.page || counts,saved:result?.ok===true};
  }
  function collect(force=false) {
    if (stopped) return;
    clearTimeout(timer);
    timer=0;
    const counts=empty();
    const hidden=new Map(), roots=new Set(), alreadyCounted=new Set();
    for (const [node,rule] of candidates()) {
      // These marks are written by the filter that actually hides a row or thread.
      // A parent may already be collapsed. Its inherited visibility is irrelevant.
      const filtered=node.getAttribute('data-nr-filtered')==='hide';
      const style=filtered ? null : getComputedStyle(node);
      if (!filtered && style.display!=='none') continue;
      const kind=rule || style?.getPropertyValue('--nr-counted-block').trim();
      if (Object.hasOwn(counts,kind)) {
        const notice=kind==='ads' && node.matches('img[alt="12·29 여객기 참사 2주기"]');
        hidden.set(node,notice?'home':kind);
      }
    }
    // Count only the outermost hidden element. When a wrapper collapses later,
    // transfer its child's history rather than crediting a second block.
    for (const node of hidden.keys()) {
      let root=node;
      for (let parent=node.parentElement;parent;parent=parent.parentElement) {
        if (hidden.has(parent)) root=parent;
      }
      roots.add(root);
      if (seen.has(node) && hidden.get(node)===hidden.get(root)) alreadyCounted.add(root);
      seen.add(node);
    }
    for (const node of roots) {
      const kind=hidden.get(node);
      counts[kind]++;
      if (!alreadyCounted.has(node)) totals[kind]++;
    }
    const signature=JSON.stringify([counts,totals]);
    if (!force && signature===last) return;
    last=signature;
    return publish(counts);
  }
  function schedule() {
    if (!stopped && !timer) timer=setTimeout(collect,chzzk?650:150);
  }
  // Most cafe and media pages only use the optional filtering marker.
  // Do not rescan their unfiltered lists on every unrelated class change.
  const general=main || host==='section.cafe.naver.com' || !!globalThis.nrNewsBlockSelector;
  const observer=new MutationObserver(schedule);
  function start() {
    stopped=false;
    last='';
    observer.observe(document,{subtree:true,childList:true,attributeFilter:chzzk ? ['data-nr-chzzk-hidden','data-nr-chat-mute','data-nr-chzzk'] : general ? [
      'class','id','hidden','data-nr-filtered','data-nr-block-kind','data-ng-news-aside-hide','data-ng-cafe-home','data-nr-ad-tag',
      'data-nr-selective-ads','data-nr-ad-kind','data-nr-preserve-ad','data-nr-empty-ad-slot',
      'data-nr-home','data-ng-news','data-ng-shopping','data-ng-feed','data-ng-widget',
      'data-role','aria-label','data-nlog-area','href','src','title','alt'
    ] : ['data-nr-filtered','data-nr-block-kind','data-nr-ad-tag','hidden']});
    collect(true);
  }
  function stop() {
    stopped=true;
    observer.disconnect();
    clearTimeout(timer);
    timer=0;
  }
  globalThis.nrRefreshBlockCount=schedule;
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (message?.type!=='nrRefreshCleaning' || stopped) return;
    const result=collect(true);
    // Subframes report to the worker too. Only the top frame answers the popup.
    if (window!==window.top) return;
    Promise.resolve(result).then(reply,()=>reply(null));
    return true;
  });
  window.addEventListener('pagehide',()=>{
    stop();
    if (chrome.runtime?.id) chrome.runtime.sendMessage({type:'nrBlockCounts',gone:true}).catch(()=>{});
  });
  window.addEventListener('pageshow',event=>{ if (event.persisted) start(); });
  window.navigation?.addEventListener('currententrychange',()=>{ last=''; schedule(); });
  start();
})();
