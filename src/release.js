// Only the extension UI can request a check. Never use a URL from a message or release.
(() => {
  const endpoint='https://api.github.com/repos/diligencefrozen/NaverRefresher/releases/latest';
  const page=chrome.runtime.getURL('src/tools.html');
  const installed=chrome.runtime.getManifest().version;
  let pending;

  function version(tag) {
    if (typeof tag!=='string' || !/^v?\d{1,5}(?:\.\d{1,5}){1,3}$/i.test(tag)) return '';
    const parts=tag.replace(/^v/i,'').split('.').map(Number);
    return parts.some(n=>n>65535) || !parts.some(Boolean) ? '' : parts.join('.');
  }

  function compare(latest,current) {
    const a=latest.split('.').map(Number), b=current.split('.').map(Number);
    // This project uses major.MMDD.YYYY. Compare the year before the day at New Year.
    const dated=([,day,year])=>year>=2000 && year<=2099 && day>=101 && day<=1231 &&
      day%100>=1 && day%100<=31;
    const order=dated(a) && dated(b) ? [0,2,1,3] : [0,1,2,3];
    for (const i of order) {
      const diff=(a[i]||0)-(b[i]||0);
      if (diff) return Math.sign(diff);
    }
    return 0;
  }

  async function readRelease(force) {
    const {nrRelease:cached}=await chrome.storage.local.get('nrRelease').catch(()=>({}));
    const age=Date.now()-cached?.checkedAt;
    if (!force && age>=0 && age<(cached.latest ? 6*60 : 10)*60000) return cached;
    let latest='';
    try {
      const response=await fetch(endpoint,{
        credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
        cache:'no-store',signal:AbortSignal.timeout(7000)
      });
      if (response.ok) {
        const data=await response.json();
        if (data.draft===false && data.prerelease===false) latest=version(data.tag_name);
      }
    } catch { /* An unavailable release must not be reported as current. */ }
    const result={latest,checkedAt:Date.now()};
    await chrome.storage.local.set({nrRelease:result}).catch(()=>{});
    return result;
  }

  async function check(force) {
    const result=await readRelease(force);
    const latest=version(result.latest);
    const comparison=latest ? compare(latest,installed) : null;
    await nrBlockStats.updateBadge(comparison===1).catch(()=>{});
    return {latest,comparison,checkedAt:result.checkedAt};
  }

  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (message?.type!=='checkRelease' || sender.url?.split('#')[0]!==page) return;
    pending ??= check(message.force===true).finally(()=>{ pending=null; });
    pending.then(reply,()=>reply(null));
    return true;
  });
})();
