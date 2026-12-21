// One writer for all frames. Store only canonical IDs for automatic markers.
(() => {
  const limits={nrRead:1500,nrLikes:1000,nrBooks:300,nrPlaces:200,nrMuted:500};
  const preferences={nrRead:'read',nrLikes:'likes',nrBooks:'bookmarks',nrPlaces:'panel',nrMuted:'members'};
  let queue=Promise.resolve();

  function entry(key,id,message) {
    if (key==='nrRead' || key==='nrLikes' || key==='nrMuted') return {id};
    const title=String(message.title||'').trim().slice(0,180);
    if (!title) throw new Error();
    if (key==='nrPlaces') {
      return {id,title,detail:String(message.detail||'').slice(0,2000),
        url:'https://map.naver.com/p/entry/place/'+id};
    }
    const [club,article]=id.split('/');
    const path=/^\d+$/.test(club) ? 'ca-fe/cafes/'+club+'/articles/'+article : id;
    return {id,title,url:'https://cafe.naver.com/'+path};
  }

  async function update(message,sender) {
    const {key,id,action}=message;
    if (!Object.hasOwn(limits,key)) return false;
    const manage=sender.url===chrome.runtime.getURL('src/tools.html') ||
      sender.url?.startsWith(chrome.runtime.getURL('src/tools.html')+'#');
    const place=key==='nrPlaces';
    if (!manage) {
      const source=new URL(sender.url);
      const domain=place ? /^(map|pt\.map|(?:[\w-]+\.)*place)\.naver\.com$/ : /(^|\.)cafe\.naver\.com$/;
      if (!sender.tab || source.protocol!=='https:' || !domain.test(source.hostname)) return false;
      if (source.hostname==='pt.map.naver.com' && !source.pathname.startsWith('/end-train/ends/pc/')) return false;
      if (!['add','remove'].includes(action)) return false;
      const pref=place?'nrPlace':'nrCafe';
      if ((await chrome.storage.local.get(pref))[pref]?.[preferences[key]]!==true) return false;
    } else if (action==='clear') {
      await chrome.storage.local.remove(key);
      return true;
    } else if (action!=='remove') return false;
    const pattern=key==='nrMuted' ? /^[a-z0-9_-]{1,80}\/.{1,80}$/ :
      place ? /^\d{1,20}$/ : /^[a-z0-9_-]{1,80}\/\d{1,20}$/;
    if (typeof id!=='string' || !pattern.test(id)) return false;
    const data=await chrome.storage.local.get({[key]:[]});
    const rows=data[key].filter(row=>row.id!==id);
    if (action==='add') rows.unshift(entry(key,id,message));
    else if (rows.length===data[key].length) return true;
    if (rows.length>limits[key] && key!=='nrRead' && key!=='nrLikes') return false;
    await chrome.storage.local.set({[key]:rows.slice(0,limits[key])});
    return true;
  }

  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (message?.type!=='library') return;
    queue=queue.then(()=>update(message,sender)).catch(()=>false);
    queue.then(ok=>reply({ok}));
    return true;
  });
})();
