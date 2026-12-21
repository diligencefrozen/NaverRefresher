(() => {
  const {mount,element,button,text}=nrTools;
  if (window!==window.top && !/^https:\/\/(map|([\w-]+\.)*place)\.naver\.com$/.test(location.ancestorOrigins?.[location.ancestorOrigins.length-1])) return;
  const pick=node=>node?.innerText?.replace(/\s+/g,' ').trim()||'';
  const places=new WeakMap();
  function currentPlace() {
    // On the map the detail iframe owns the panel, not the search shell.
    if (location.hostname==='map.naver.com' && document.querySelector('#entryIframe')) return null;
    const id=location.pathname.match(/\/(?:place|restaurant|hospital|accommodation|hairshop|attraction|cafe|booking|hotel|beauty|end-train\/ends\/pc)\/(\d{1,20})(?:\/|$)/)?.[1];
    if (!id) return null;
    const heading=document.querySelector('#_title > span:first-child, #_title h1') ||
      document.querySelector('#_title, [data-place-id="'+id+'"] h1') ||
      (location.hostname!=='map.naver.com' && document.querySelector('header :is(h1,h2,h3),[role="banner"] [role="heading"]')) ||
      (location.hostname==='pt.map.naver.com' && document.querySelector('h1,h2'));
    const title=pick(heading);
    if (!title || title.length>180 || !heading.getClientRects().length) return null;
    const previous=places.get(heading);
    if (previous && previous.id!==id && previous.title===title) return null;
    places.set(heading,{id,title});
    const root=heading.closest('#app-root,#app') || document;
    const fields=new Map();
    const phone=root.querySelector('a[href^="tel:"]')?.getAttribute('href').slice(4);
    if (phone && /^[+\d() -]{5,30}$/.test(phone)) fields.set('전화',phone);
    for (const label of root.querySelectorAll('.blind,[class*="blind"],dt,main span,li > span')) {
      if (label.childElementCount || label.closest('[data-nf-owned]')) continue;
      const key=label.textContent.trim();
      if (!['주소','전화번호','연락처','영업시간','운영시간','홈페이지'].includes(key)) continue;
      const row=label.closest('dt')?.nextElementSibling || label.closest('li') || label.parentElement?.parentElement;
      if (!row || !row.getClientRects().length || row.querySelector('h1,h2,h3')) continue;
      const source=key==='주소' ? row.querySelector('button') || row : row;
      const value=pick(source).replace(key,'').replace(/복사|펼쳐보기|접기|더보기/g,' ').replace(/\s+/g,' ').trim();
      if (value && value.length<=450 && value!==key) fields.set(['전화번호','연락처'].includes(key)?'전화':key,value);
    }
    const lines=[...fields].map(([k,v])=>k+'  '+v);
    for (const section of root.querySelectorAll('.place_section')) {
      if (!/^메뉴/.test(pick(section.querySelector('h2,h3,.place_section_header')))) continue;
      const menu=[...section.querySelectorAll('li')].filter(n=>n.getClientRects().length)
        .map(pick).filter(s=>s && s.length<160).slice(0,12);
      if (menu.length) lines.push('메뉴\n'+menu.join('\n'));
      break;
    }
    return {id,title,detail:lines.join('\n').slice(0,2000)};
  }
  function draw(prefs,records,{part}) {
    const place=currentPlace();
    if (!place) return;
    const panel=part(document.body,'place-'+place.id+'-'+place.title,()=>{
      const node=element('details',null,'nr-assist nr-float');
      const message=element('div');
      message.setAttribute('role','status');
      const preview=element('div');
      const copy=button('정보 복사',async()=>{
        const info=currentPlace();
        if (info?.id!==place.id || info.title!==place.title) return;
        try {
          const value=description(info);
          text(preview,value);
          if (window===window.top) await navigator.clipboard.writeText(value);
          else {
            // Embedded place pages may not have Clipboard API access. Keep the
            // visible preview selected for Ctrl+C if Chrome declines the copy.
            const selection=window.getSelection();
            selection.selectAllChildren(preview);
            if (!document.execCommand('copy')) throw new Error();
            selection.removeAllRanges();
          }
          text(message,'복사했습니다.');
        } catch {text(message,'위 내용을 선택해서 복사해 주세요.');}
      });
      const save=button('보관',async()=>{
        const info=currentPlace();
        if (info?.id!==place.id || info.title!==place.title) return;
        try {
          const result=await chrome.runtime.sendMessage({type:'library',key:'nrPlaces',action:'add',...info});
          if (!result?.ok) throw new Error();
          text(message,'보관함에 저장했습니다.');
        } catch {text(message,'저장할 수 없습니다.');}
      });
      node.append(element('summary','장소 정보'),preview,copy,save,message);
      return node;
    });
    text(panel.children[1],description(place));
    text(panel.children[3],records.nrPlaces?.some(row=>row.id===place.id)?'보관 정보 갱신':'보관');
  }
  function description(place) {
    return [place.title,place.detail,'https://map.naver.com/p/entry/place/'+place.id].filter(Boolean).join('\n');
  }
  mount({key:'nrPlace',enabled:p=>p.panel,dataKeys:()=>['nrPlaces'],draw,attributes:['aria-expanded']});
})();
