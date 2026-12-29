// The worker serializes reports from every tab. Only aggregate numbers go to local storage.
const nrBlockStats=(()=>{
  const prefix='nrPage:';
  const pages=new Map();
  const ui=chrome.runtime.getURL('src/tools.html');
  let update=false;
  let queue=Promise.allSettled([
    chrome.storage.session.get(null).then(values=>{
      for (const [key,value] of Object.entries(values)) {
        if (key.startsWith(prefix)) pages.set(Number(key.slice(prefix.length)),value);
      }
    }),
    chrome.action.getBadgeText({}).then(text=>{
      update=text==='UP';
      if (!update) return chrome.action.setBadgeBackgroundColor({color:'#00765b'});
    })
  ]).catch(()=>{});

  function serialize(work) {
    const result=queue.then(work);
    queue=result.catch(()=>{});
    return result;
  }
  const empty=()=>({ads:0,home:0,news:0,cafe:0,chzzk:0,members:0,comments:0,filters:0});
  const total=counts=>Object.values(counts).reduce((sum,n)=>sum+n,0);
  function add(target,counts) {
    for (const key of Object.keys(target)) {
      const n=counts?.[key];
      if (Number.isSafeInteger(n) && n>0) target[key]+=n;
    }
    return target;
  }
  function pageCounts(tabId) {
    const counts=empty();
    for (const frame of Object.values(pages.get(tabId)||{})) add(counts,frame.counts);
    return counts;
  }
  async function badge(tabId) {
    const count=total(pageCounts(tabId));
    const text=update || !count ? null : count>999 ? '999+' : String(count);
    await chrome.action.setBadgeText({tabId,text}).catch(()=>{});
  }
  function updateBadge(next) {
    return serialize(async()=>{
      await chrome.action.setBadgeBackgroundColor({color:next?'#af5600':'#00765b'});
      await chrome.action.setBadgeText({text:next?'UP':''});
      if (update===next) return;
      update=next;
      await Promise.all([...pages.keys()].map(badge));
    });
  }

  // Calendar days use local time, including on days with a daylight-saving change.
  async function history() {
    const {nrCleaning}=await chrome.storage.local.get('nrCleaning');
    const days={};
    const now=new Date();
    for (let i=6;i>=0;i--) {
      const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i);
      const key=[date.getFullYear(),date.getMonth()+1,date.getDate()].join('-');
      const value=nrCleaning?.days?.[key];
      days[key]=Number.isSafeInteger(value) && value>0 ? value : 0;
    }
    return {counts:add(empty(),nrCleaning?.counts),days};
  }
  async function record(added) {
    const delta=add(empty(),added);
    if (!total(delta)) return;
    const stats=await history();
    add(stats.counts,delta);
    stats.days[Object.keys(stats.days).at(-1)]+=total(delta);
    await chrome.storage.local.set({nrCleaning:stats});
  }

  async function clearPage(tabId,closed=false) {
    if (!pages.delete(tabId)) return;
    if (!closed) await badge(tabId);
    await chrome.storage.session.remove(prefix+tabId);
  }
  async function report(message,sender) {
    const {tab,documentId,frameId}=sender;
    const tabId=tab.id;
    let frames=pages.get(tabId)||{};
    if (message.gone) {
      if (frames[frameId]?.documentId!==documentId) return;
      if (frameId===0) return clearPage(tabId);
      delete frames[frameId];
    } else {
      if (frameId===0 && frames[0] && frames[0].documentId!==documentId) frames={};
      const prior=frames[frameId]?.documentId===documentId ? frames[frameId] : null;
      if (prior?.seq>=message.seq) return {ok:true,page:pageCounts(tabId)};
      // Absolute per-document totals make retries and popup reconciliation idempotent.
      const totals=add(empty(),message.totals);
      const delta=empty();
      for (const key of Object.keys(delta)) {
        const before=Math.max(prior?.totals?.[key]||0,message.acknowledged?.[key]||0);
        delta[key]=Math.max(0,totals[key]-before);
      }
      if (!tab.incognito) await record(delta);
      frames[frameId]={documentId,counts:add(empty(),message.counts),totals,seq:message.seq};
    }
    pages.set(tabId,frames);
    await chrome.storage.session.set({[prefix+tabId]:frames}).catch(()=>{});
    await badge(tabId).catch(()=>{});
    return {ok:true,page:pageCounts(tabId)};
  }
  chrome.tabs.onRemoved.addListener(id=>serialize(()=>clearPage(id,true)));
  chrome.tabs.onUpdated.addListener((id,change,tab)=>{
    if (change.status==='loading' && !/^https:\/\/(?:[\w-]+\.)*naver\.com\//.test(tab.url)) {
      serialize(()=>clearPage(id));
    }
    if (change.status==='complete' && /^https:\/\/(?:[\w-]+\.)*naver\.com\//.test(tab.url)) {
      chrome.tabs.sendMessage(id,{type:'nrRefreshCleaning'}).catch(()=>{});
    }
  });
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    let job;
    if (message?.type==='nrBlockCounts') {
      if (!sender.tab || !sender.documentId || !/^https:\/\/(?:[\w-]+\.)*naver\.com\//.test(sender.url)) return;
      if (sender.frameId!==0 && !/^https:\/\/(?:[\w-]+\.)*cafe\.naver\.com\//.test(sender.url)) return;
      job=serialize(()=>report(message,sender));
    } else if (sender.url?.split('#')[0]===ui && message?.type==='nrReadCleaning') {
      job=serialize(async()=>({page:pageCounts(message.tabId),...await history()}));
    } else return;
    job.then(reply,()=>reply(null));
    return true;
  });
  return {updateBadge};
})();
