// Runs once in the requesting page. The worker receives a status, never the list.
async function updateCafeList(ticket) {
  const panel=document.querySelector('.nr-refresh[data-nf-owned][data-nr-request]');
  const board=panel?.nextElementSibling;
  const url=location.href;
  const ready=()=>panel?.isConnected && panel.dataset.nrRequest===ticket &&
    board?.isConnected && board===panel.nextElementSibling && location.href===url &&
    !document.hidden && !document.querySelector('.nr-preview[open],.nr-row-tools:not([hidden])') &&
    !document.activeElement?.matches('input,select,textarea,[contenteditable=true]') &&
    window.getSelection()?.isCollapsed!==false;
  if (!ready()) return 'held';

  // Look for the existing QueryClient provider above this particular board.
  const key=Object.keys(board).find(name=>name.startsWith('__reactFiber$'));
  let client;
  for (let node=board[key];node;node=node.return) {
    const props=node.memoizedProps;
    const candidate=props?.client || props?.value;
    if (typeof candidate?.getQueryCache==='function' && typeof candidate.setQueryData==='function') {
      client=candidate;
      break;
    }
  }
  if (!client) return 'layout';
  const ids=new Set();
  for (const link of board.querySelectorAll('a.article[href],a.article_link[href],a[href*="/articles/"]')) {
    if (link.closest('tr.board-notice,.board-notice')) continue;
    const id=link.pathname.match(/\/articles\/(\d+)\/?$/)?.[1];
    if (id) ids.add(id);
  }
  const rows=data=>data?.articleList;
  const matches=client.getQueryCache().findAll({type:'active'}).filter(query=>{
    const items=rows(query.state.data);
    return Array.isArray(items) && items.length && typeof query.options.queryFn==='function' &&
      items.every(item=>ids.has(String(item?.id ?? item?.articleId)));
  });
  if (matches.length!==1) return 'layout';
  const [query]=matches;
  const before=query.state.data;
  const current=()=>ready() && query.isActive() && query.state.fetchStatus==='idle' &&
    client.getQueryData(query.queryKey)===before;
  if (!current()) return 'held';
  // A normal refetch puts the cafe in its loading view. Read separately and
  // commit the complete result once so React retains its keyed rows and menus.
  const timeout=AbortSignal.timeout(12000);
  try {
    const next=await Promise.race([
      query.options.queryFn({queryKey:query.queryKey,client,signal:timeout,meta:query.meta}),
      new Promise((_,reject)=>timeout.addEventListener('abort',()=>reject(timeout.reason),{once:true}))
    ]);
    if (!current()) return 'held';
    const articles=rows(next);
    if (!Array.isArray(articles) || !articles.length ||
        !articles.every(item=>/^\d+$/.test(item?.id ?? item?.articleId))) return 'failed';
    const x=scrollX, y=scrollY;
    // While reading partway down a list, preserve the first complete row even
    // when a new post or a wrapping comment count changes the height above it.
    const links='a.article[href],a.article_link[href]';
    const visible=new Map();
    if (y>0 && board.getBoundingClientRect().top<0) {
      for (const link of board.querySelectorAll(links)) {
        const row=link.closest('tr') || link;
        const rect=row.getBoundingClientRect();
        if (rect.height && rect.top>=0 && rect.bottom<=innerHeight) visible.set(link.pathname,rect.top);
      }
    }
    let moved=false;
    const userMove=()=>{ moved=true; };
    const events=new AbortController();
    for (const type of ['wheel','touchstart','pointerdown','keydown']) {
      window.addEventListener(type,userMove,{capture:true,passive:true,signal:events.signal});
    }
    const restore=()=>{
      if (moved || document.hidden || !board.isConnected || location.href!==url) return;
      let top=y;
      if (visible.size) {
        for (const link of board.querySelectorAll(links)) {
          if (!visible.has(link.pathname)) continue;
          const rect=(link.closest('tr') || link).getBoundingClientRect();
          if (!rect.height) continue;
          top=scrollY+rect.top-visible.get(link.pathname);
          break;
        }
      }
      if (scrollX!==x || Math.abs(scrollY-top)>=1) scrollTo({left:x,top,behavior:'instant'});
    };
    try {
      client.setQueryData(query.queryKey,next);
      await new Promise(resolve=>{
        const fallback=setTimeout(resolve,250);
        let frames=0;
        const align=()=>{
          if (events.signal.aborted) return;
          restore();
          if (++frames<3) requestAnimationFrame(align);
          else { clearTimeout(fallback); resolve(); }
        };
        requestAnimationFrame(align);
      });
    } finally {
      events.abort();
    }
    return 'ok';
  } catch {
    return 'failed';
  }
}

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if (message?.type!=='nrUpdateCafeList' || !sender.tab?.id || !sender.documentId ||
      !/^https:\/\/cafe\.naver\.com\//.test(sender.url) || !/^[\da-f-]{36}$/.test(message.ticket)) return;
  (async()=>{
    const {nrCafe}=await chrome.storage.local.get('nrCafe');
    if (!nrCafe?.refresh) return 'held';
    const [report]=await chrome.scripting.executeScript({
      target:{tabId:sender.tab.id,documentIds:[sender.documentId]},
      world:'MAIN',func:updateCafeList,args:[message.ticket]
    });
    return ['ok','held','layout'].includes(report?.result) ? report.result : 'failed';
  })().then(respond,()=>respond('failed'));
  return true;
});
