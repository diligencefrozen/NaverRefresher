importScripts('settings.js', 'google-reader.js', 'library.js', 'block-stats.js', 'release.js', 'cafe-list.js', 'chat-store.js');

const jobs = new Map(); // Latest request per Naver tab.
const owned = new Map(); // Keep tracking activation even while an old job exits.
const creating = new Set();
const cancelled = {ok:false, error:'검색이 취소되었습니다.'};
const blocked = {ok:false, error:'Google 접속 확인이 필요합니다.'};
const failed = {ok:false, error:'Google 결과를 가져오지 못했습니다.'};
const current = job => jobs.get(job.id) === job;

function stop(job) {
  if (!job || !current(job)) return;
  jobs.delete(job.id);
  job.wake?.();
  closeUnused(job);
}

chrome.tabs.onActivated.addListener(({tabId}) => {
  const job = owned.get(tabId);
  if (job) job.keep = true;
  for (const pending of creating) pending.add(tabId);
});
chrome.tabs.onRemoved.addListener(tabId => {
  stop(jobs.get(tabId));
  const job = owned.get(tabId);
  owned.delete(tabId);
  if (job && !job.closing) stop(job);
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  const job = jobs.get(tabId);
  if (job && change.url && change.url !== job.source) stop(job);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (['google','googleConsent'].some(k => k in changes && changes[k].newValue !== true)) {
    for (const job of jobs.values()) stop(job);
  }
});

async function allowed(job) {
  const tab = await chrome.tabs.get(job.id);
  if (!current(job) || tab.url !== job.source || (tab.pendingUrl && tab.pendingUrl !== job.source)) return false;
  const settings = await chrome.storage.local.get(['google','googleConsent']);
  return current(job) && googleEnabled(settings);
}

function closeUnused(job) {
  const id = job.googleTab;
  if (owned.get(id) !== job) return;
  // Our own tabs.remove also fires onRemoved. It must not cancel a valid result.
  job.closing ??= chrome.tabs.get(id).then(tab => {
    if (owned.get(id) === job && !job.keep && !tab.active) return chrome.tabs.remove(id);
  }).catch(() => {
    // A closed or inaccessible tab is never recovered by URL.
  }).finally(() => {
    if (owned.get(id) === job) owned.delete(id);
  });
  return job.closing;
}

async function read(job, query, page) {
  const until = Date.now() + 15000;
  while (current(job) && Date.now() < until) {
    const tab = await chrome.tabs.get(job.googleTab);
    if (tab.active) job.keep = true;
    if (!current(job)) break;
    if (tab.status === 'complete' && !tab.pendingUrl) {
      if (!tab.url) return blocked;
      const url = new URL(tab.url);
      if (!['https://www.google.com','https://www.google.co.kr'].includes(url.origin) ||
          url.pathname !== '/search') return blocked;
      const [result] = await chrome.scripting.executeScript({
        target:{tabId:tab.id}, func:readGoogleResults, args:[query,page]
      });
      if (!current(job)) break;
      const data = result?.result;
      if (data?.status === 'blocked') return blocked;
      if (data?.status === 'ok') return {ok:true,items:data.items,hasNext:data.hasNext === true};
      if (data?.status !== 'waiting') return failed;
    }
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 400);
      job.wake = () => { clearTimeout(timer); resolve(); };
    });
  }
  return current(job) ? failed : cancelled;
}

async function search(message, sender, source) {
  const {query, page, requestId} = message;
  const where = source.searchParams.get('where');
  if (sender.documentLifecycle && sender.documentLifecycle !== 'active') return cancelled;
  if (sender.tab.url && sender.tab.url !== source.href) return cancelled;
  if (!Number.isSafeInteger(requestId) || !Number.isInteger(page) || page < 0 || page > 99 ||
      !query || (where && !['nexearch','web'].includes(where)) ||
      (source.searchParams.get('query') || '').trim().slice(0,255) !== query) return failed;

  const id = sender.tab.id;
  stop(jobs.get(id));
  const job = {id, source:source.href, documentId:sender.documentId, requestId, keep:false};
  jobs.set(id, job);
  try {
    const url = new URL('https://www.google.com/search');
    url.search = new URLSearchParams({q:query,hl:'ko',gl:'kr',start:String(page*10)});
    if (!await allowed(job) || !current(job)) return cancelled;

    // Activation may arrive before tabs.create resolves with the new id.
    const activated = new Set();
    creating.add(activated);
    try {
      const tab = await chrome.tabs.create({url:url.href,active:false,windowId:sender.tab.windowId});
      job.googleTab = tab.id;
      job.keep = tab.active || activated.has(tab.id);
      owned.set(tab.id, job);
    } finally {
      creating.delete(activated);
    }
    if (!current(job)) return cancelled;
    const response = await read(job, query, page);
    await closeUnused(job);
    if (!current(job) || !await allowed(job) || !current(job)) return cancelled;
    return response;
  } catch {
    return failed;
  } finally {
    stop(job);
    // Cancellation may have preceded resolution of tabs.create.
    closeUnused(job);
  }
}

chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!sender.tab?.id)return;
  let source;try{source=new URL(sender.url);}catch{return;}
  if(source.protocol!=='https:' || !/(^|\.)naver\.com$/.test(source.hostname))return;
  if(m?.type==='css'){
    if(!sender.documentId)return;
    if(sender.frameId!==0 && (!/(^|\.)cafe\.naver\.com$/.test(source.hostname) ||
        !/^https:\/\/([\w-]+\.)*cafe\.naver\.com\//.test(sender.tab.url||'')))return;
    const old=typeof m.old==='string'?m.old:'', css=typeof m.css==='string'?m.css:'';
    if(old.length>100000 || css.length>100000){reply({ok:false,error:'CSS가 너무 깁니다.'});return;}
    // Pin the injection to the requesting document, even if the tab navigates.
    const target={tabId:sender.tab.id,documentIds:[sender.documentId]};
    const scope=['common','page'].includes(m.scope)?m.scope:'cleanup';
    const sheet=text=>({target,origin:'USER',css:'/* NaverRefresher '+scope+' */\n'+text});
    (async()=>{
      if(old)await chrome.scripting.removeCSS(sheet(old));
      if(css)await chrome.scripting.insertCSS(sheet(css));
      return {ok:true};
    })().then(reply).catch(()=>reply({ok:false,error:'CSS 적용 실패'}));
    return true;
  }
  if(sender.frameId!==0 || source.hostname!=='search.naver.com')return;
  if(m?.type==='cancel'){
    const job=jobs.get(sender.tab.id);
    if(job && job.documentId===sender.documentId && job.requestId===m.requestId)stop(job);
    reply({ok:true});return;
  }
  if(m?.type==='search'&&source.hostname==='search.naver.com'){search(m,sender,source).then(reply).catch(()=>reply({ok:false,error:'검색 요청 실패'}));return true;}
});
