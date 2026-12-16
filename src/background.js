importScripts('google-reader.js');
const NAVER = new Set(['www.naver.com','naver.com','search.naver.com']);
const GOOGLE = new Set(['www.google.com','www.google.co.kr']);
const jobs = new Map();
const sleep = ms => new Promise(r=>setTimeout(r,ms));
function googleUrl(q, page) {
  const u = new URL('https://www.google.com/search');
  u.searchParams.set('q',q); u.searchParams.set('hl','ko'); u.searchParams.set('gl','kr');
  if(page>0) u.searchParams.set('start',String(page*10)); return u.href;
}
async function search(message,sender) {
  const q = String(message.query || '').trim().slice(0,255);
  const page = Math.max(0,Math.min(99,Math.trunc(Number(message.page)||0)));
  if(!q) return {ok:false,error:'검색어가 없습니다.'};
  const source = sender.tab.id, url = googleUrl(q,page);
  const old = jobs.get(source); if(old) old.cancel = true;
  const job = {cancel:false}; jobs.set(source,job);
  let tabId, keep = false;
  try {
    const tab = await chrome.tabs.create({url,active:false,windowId:sender.tab.windowId}); tabId=tab.id;
    for(let i=0;i<24;i++) {
      if(job.cancel) return {ok:false,error:'검색이 취소되었습니다.'};
      await sleep(750);
      const info = await chrome.tabs.get(tabId);
      if(info.active) keep=true; // Never close a tab the user opened.
      if(info.status!=='complete') continue;
      let current; try {current=new URL(info.url);}catch{continue;}
      if(!GOOGLE.has(current.hostname) || current.pathname !== '/search') {
        return {ok:false,error:'구글에서 동의 또는 확인 화면을 표시했습니다. 구글에서 직접 확인해 주세요.',url};
      }
      const [injection] = await chrome.scripting.executeScript({target:{tabId},func:readGoogleResults});
      const result=injection?.result;
      if(result?.status==='ok') return {ok:true,items:result.items,hasNext:result.hasNext,url};
      if(result?.status==='blocked') return {ok:false,error:'구글에서 확인 절차를 요청했습니다. 직접 구글에서 검색해 주세요.',url};
      if(result?.status==='empty' && i>=5) return {ok:false,error:'구글 웹 문서 결과를 찾지 못했습니다. 원본 검색을 확인해 주세요.',url};
    }
    return {ok:false,error:'구글 응답 시간이 초과되었습니다.',url};
  } catch(e) {return {ok:false,error:'구글 결과를 읽지 못했습니다. '+String(e.message||e).slice(0,160),url};}
  finally {
    if(tabId!=null&&!keep) {try {const t=await chrome.tabs.get(tabId);if(!t.active)await chrome.tabs.remove(tabId);}catch{}}
    if(jobs.get(source)===job)jobs.delete(source);
  }
}
chrome.tabs.onRemoved.addListener(id=>{const j=jobs.get(id);if(j)j.cancel=true;});
chrome.runtime.onMessage.addListener((m,s,respond)=>{
  let u;try{u=new URL(s.url);}catch{return;}
  if(!NAVER.has(u.hostname)||u.protocol!=='https:'||s.frameId!==0||s.tab?.id==null)return;
  if(m.type==='search' && u.hostname==='search.naver.com') {search(m,s).then(respond);return true;}
  if(m.type==='cancel') {const j=jobs.get(s.tab.id);if(j)j.cancel=true;return;}
  if(m.type==='css') {
    (async()=>{
      const target=s.documentId?{tabId:s.tab.id,documentIds:[s.documentId]}:{tabId:s.tab.id,frameIds:[0]};
      const old=typeof m.old==='string'?m.old.slice(0,100000):'';
      const css=typeof m.css==='string'?m.css.slice(0,100000):'';
      if(old===css)return {ok:true};
      if(css)await chrome.scripting.insertCSS({target,css,origin:'USER'});
      if(old)await chrome.scripting.removeCSS({target,css:old,origin:'USER'});
      return {ok:true};
    })().then(respond,e=>respond({ok:false,error:String(e)}));return true;
  }
});
