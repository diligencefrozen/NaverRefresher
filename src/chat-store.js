// Merge edits against the current profile, even when several streams are open.
{
  let pending=Promise.resolve();
  async function applyChatEdit({field,items,remove,value,automatic}) {
    const saved=await chrome.storage.local.get(['nrChatUsers','nrChzzk',...CLEAN_KEYS]);
    if (!CLEAN_KEYS.some(key=>saved[key]??DEFAULTS[key])) return false;
    const config=saved.nrChzzk || {};
    if (automatic && !config.chatRemember) return true;
    if (field==='chatEnding' || field==='chatRemember') {
      if (typeof value!=='boolean') return false;
      await chrome.storage.local.set({nrChzzk:{...config,[field]:value}});
      return true;
    }
    const names=field==='users';
    if (!names && field!=='words') return false;
    if (!Array.isArray(items) || !items.length || items.some(item=>typeof item!=='string' ||
        !item.trim() || item.length>(names || !remove ? 100 : 4000) || /[\u0000-\u001f]/.test(item))) return false;
    const list=new Set(names ? saved.nrChatUsers : (config.mutedWords || '').split(/\r?\n/).filter(Boolean));
    for (const item of items) {
      if (remove===true) list.delete(item);
      else list.add(item.trim());
    }
    if (names) await chrome.storage.local.set({nrChatUsers:[...list]});
    else {
      const mutedWords=[...list].join('\n');
      if (mutedWords.length>4000) return false;
      await chrome.storage.local.set({nrChzzk:{...config,mutedWords}});
    }
    return true;
  }

  chrome.runtime.onMessage.addListener((request,sender,respond)=>{
    if (request?.type!=='nrChatEdit' || !sender.tab || sender.frameId!==0 ||
        !/^https:\/\/(?:[\w-]+\.)*chzzk\.naver\.com\//.test(sender.url)) return;
    pending=pending.then(()=>applyChatEdit(request)).catch(()=>false);
    pending.then(respond);
    return true;
  });
}
