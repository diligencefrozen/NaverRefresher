// Restore the existing content.js message protocol using the existing reader.
importScripts('google-reader.js');
const jobs = new Map();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
function stop(id) { const job=jobs.get(id); if(job) job.cancelled=true; }
chrome.tabs.onActivated.addListener(({tabId})=>{for(const job of jobs.values())if(job.googleTab===tabId)job.keep=true;});
chrome.tabs.onRemoved.addListener(tabId=>{stop(tabId);for(const job of jobs.values())if(job.googleTab===tabId)job.cancelled=true;});
async function search(message, sender) {
  const id=sender.tab.id, q=typeof message.query==='string'?message.query.trim():'', p=message.page;
  if(!q||q.length>255||!Number.isInteger(p)||p<0||p>99)return {ok:false,error:'잘못된 검색 요청입니다.'};
  const source=new URL(sender.url);
  if(source.hostname!=='search.naver.com'||(source.searchParams.get('query')||'').trim().slice(0,255)!==q)return {ok:false,error:'잘못된 검색 요청입니다.'};
  stop(id); const job={cancelled:false,keep:false,googleTab:null};jobs.set(id,job);
  try {
    const url=new URL('https://www.google.com/search');url.search=new URLSearchParams({q,hl:'ko',gl:'kr',start:String(p*10)});
    const tab=await chrome.tabs.create({url:url.href,active:false,windowId:sender.tab.windowId});job.googleTab=tab.id;
    const until=Date.now()+15000;
    while(!job.cancelled&&Date.now()<until){
      const current=await chrome.tabs.get(tab.id);if(current.active)job.keep=true;
      if(current.status==='complete'){
        const u=new URL(current.url||url.href);
        if(!['www.google.com','www.google.co.kr'].includes(u.hostname)||u.pathname!=='/search')return {ok:false,error:'Google 접속 확인이 필요합니다. 직접 검색을 이용해 주세요.'};
        const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readGoogleResults});
        const data=result?.result;
        if(data?.status==='ok')return {ok:true,items:data.items,hasNext:data.hasNext};
        if(data?.status==='blocked')return {ok:false,error:'Google 접속 확인이 필요합니다. 직접 검색을 이용해 주세요.'};
      }
      await delay(400);
    }
    return {ok:false,error:job.cancelled?'검색이 취소되었습니다.':'Google 결과를 가져오지 못했습니다.'};
  }catch(e){return {ok:false,error:'Google 검색을 불러올 수 없습니다.'};}
  finally{
    if(job.googleTab!=null&&!job.keep){try{const tab=await chrome.tabs.get(job.googleTab);if(!tab.active&&!job.keep)await chrome.tabs.remove(tab.id);}catch{}}
    if(jobs.get(id)===job)jobs.delete(id);
  }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!sender.tab?.id||sender.frameId!==0)return;
  let source;try{source=new URL(sender.url);}catch{return;}
  const isNews=source.hostname==='news.naver.com'||source.hostname.endsWith('.news.naver.com');
  if(source.protocol!=='https:'||(!['www.naver.com','naver.com','search.naver.com'].includes(source.hostname)&&!(isNews&&m?.type==='css')))return;
  if(m?.type==='cancel'){stop(sender.tab.id);reply({ok:true});return;}
  if(m?.type==='search'&&source.hostname==='search.naver.com'){search(m,sender).then(reply).catch(()=>reply({ok:false,error:'검색 요청 실패'}));return true;}
  if(m?.type==='css'){
    const old=typeof m.old==='string'?m.old:'',css=typeof m.css==='string'?m.css:'';
    if(old.length>100000||css.length>100000){reply({ok:false,error:'CSS가 너무 깁니다.'});return;}
    const target={tabId:sender.tab.id,frameIds:[0]};
    (async()=>{if(old)await chrome.scripting.removeCSS({target,css:old,origin:'USER'});if(css)await chrome.scripting.insertCSS({target,css,origin:'USER'});return {ok:true};})().then(reply).catch(e=>reply({ok:false,error:e.message}));return true;
  }
});
