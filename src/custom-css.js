// User styles are independent of the search panel and cleanup switches.
(() => {
  const host=location.hostname;
  const inService=name=>host===name || host.endsWith('.'+name);
  const cafe=inService('cafe.naver.com');
  if (window!==window.top) {
    // Legacy Cafe articles use a named content frame. Skip ads and other embeds.
    if (!cafe || window.name!=='cafe_main' || window.parent!==window.top) return;
    const parentOrigin=location.ancestorOrigins?.[0];
    if (!parentOrigin || !/^https:\/\/([\w-]+\.)*cafe\.naver\.com$/.test(parentOrigin)) return;
  }

  function pageKey() {
    if (host==='naver.com' || host==='www.naver.com') return 'customCss';
    if (host==='search.naver.com') return 'customSearchCss';
    if (cafe) return 'customCafeCss';
    if (inService('news.naver.com') || host==='media.naver.com') return 'customNewsCss';
    return null;
  }
  const key=pageKey();
  const keys=['customEnabled','customCommonCss'];
  if (key) keys.push(key);
  const applied={common:'',page:''};
  let queue=Promise.resolve(), revision=0;

  async function replace(scope, value) {
    if (applied[scope]===value) return;
    // Track removal separately so a failed insertion cannot leave stale state.
    if (applied[scope]) {
      const result=await chrome.runtime.sendMessage({type:'css',scope,old:applied[scope]});
      if (!result?.ok) return;
      applied[scope]='';
    }
    if (value) {
      const result=await chrome.runtime.sendMessage({type:'css',scope,css:value});
      if (result?.ok) applied[scope]=value;
    }
  }
  function refresh() {
    const id=++revision;
    queue=queue.catch(()=>{}).then(async()=>{
      if (id!==revision) return;
      let values;
      try { values=await chrome.storage.local.get(keys); }
      catch { values={customEnabled:false}; }
      if (id!==revision) return;
      const style=k=>values.customEnabled!==false && typeof values[k]==='string' ? values[k] : '';
      const common=style('customCommonCss');
      // Keep the scoped sheet last even when only the common sheet changes.
      if (common!==applied.common) {
        await replace('page','');
        await replace('common',common);
      }
      if (id===revision) await replace('page',key ? style(key) : '');
    }).catch(()=>{ /* A navigation can invalidate this document during injection. */ });
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && keys.some(k=>k in changes)) refresh();
  });
  window.addEventListener('pageshow',event=>{if(event.persisted) refresh();});
  refresh();
})();
