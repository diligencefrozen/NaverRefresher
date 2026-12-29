// Presentation is derived from the site's visible controls and message rows.
const nrChzzkView=(prefs,signal)=>{
  const root=document.documentElement;
  const flags=['compact','ranking','badges','categories'].filter(key=>prefs[key]);
  if (flags.length) root.dataset.nrChzzk=flags.join(' ');
  const size=['13','16','18','20'].includes(prefs.chatSize) && prefs.chatSize;
  if (size) root.style.setProperty('--nr-chat-size',size+'px');
  const normalize=value=>value.normalize('NFKC').toLowerCase();
  const terms=value=>typeof value==='string' ? normalize(value).split(/\r?\n/).map(s=>s.trim()).filter(Boolean) : [];
  const highlights=prefs.highlight ? terms(prefs.highlights) : [];
  const channelKey=value=>value.replace(/^https?:\/\/chzzk\.naver\.com\/(?:(?:live|channel)\/)?/,'').split(/[/?#]/)[0];
  const globalChannels=prefs.cleaning ? terms(prefs.blockedChannels).map(channelKey) : [];
  const globalTags=prefs.cleaning ? terms(prefs.blockedTags).map(term=>term.replace(/^#/,'')) : [];
  const allowed=new Set(prefs.cleaning ? terms(prefs.allowedSections).map(term=>term.replace(/\s+/g,'')) : []);
  const channels=new Set(prefs.filterChannels ? terms(prefs.channels).map(channelKey) : []);
  const tags=new Set(prefs.filterTags ? terms(prefs.tags).map(term=>term.replace(/^#/,'')) : []);
  const titles=new Set(prefs.filterSections ? terms(prefs.sectionNames).map(term=>term.replace(/\s+/g,'')) : []);
  const rowSelector='[class*="chatting_message"]';
  const paid=['donation','subscription','subscribe','gift','party','shop_purchase']
    .flatMap(kind=>['[class*="_'+kind+'_message"]','[class*="_message_'+kind+'_"]','[class*="_chatting_'+kind+'_"]'])
    .map(part=>part+':not(button,a,input)').join(',');
  const rows=prefs.cleaning ? rowSelector+','+paid : rowSelector;
  const watchRows=prefs.clock || prefs.staff || highlights.length || prefs.cleaning || size;
  const panel=prefs.cleaning && nrChatPanel(signal,()=>history?.querySelectorAll(rows).forEach(decorate),rowSelector);
  const time=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:prefs.seconds?'2-digit':undefined});
  const stamps=new WeakMap();
  let history,missionHandled=false;
  const sections=new Set();
  function decorate(row) {
    if (!row.isConnected) return;
    if (prefs.cleaning && row.matches(paid)) {
      if (!row.closest('[class*="chatting_input"],[data-nf-owned]') &&
          !row.querySelector('textarea,iframe,[contenteditable=true],video,#send_chat_or_donate')) row.toggleAttribute('data-nr-chat-mute',true);
      return;
    }
    if (prefs.clock) {
      if (!stamps.has(row)) {
        const video=location.pathname.startsWith('/video/') && document.querySelector('#player_layout video,.pzp video');
        const elapsed=video && Math.floor(video.currentTime);
        const stamp=video && Number.isFinite(elapsed) ? [Math.floor(elapsed/3600),Math.floor(elapsed/60)%60,elapsed%60]
          .map(n=>String(n).padStart(2,'0')).join(':') : time.format(new Date());
        stamps.set(row,stamp);
      }
      row.dataset.nrChatTime=stamps.get(row);
    }
    if (size) row.toggleAttribute('data-nr-chat-sized',true);
    if (prefs.staff) {
      const name=row.querySelector('[class*="_nickname_"]');
      const label=name && [...name.querySelectorAll('[alt],[title],[aria-label]')]
        .map(node=>[node.alt,node.title,node.getAttribute('aria-label')].join(' ')).join(' ');
      const role=/스트리머|방송자|streamer/i.test(label) ? 'host' :
        /운영자|operator|administrator/i.test(label) ? 'operator' :
        /매니저|manager|moderator/i.test(label) ? 'manager' : '';
      if (role) row.dataset.nrChatStaff=role;
      else delete row.dataset.nrChatStaff;
    }
    if (panel) row.toggleAttribute('data-nr-chat-mute',panel.matches(row));
    if (highlights.length) {
      const message=normalize(row.textContent);
      row.toggleAttribute('data-nr-chat-hit',highlights.some(term=>message.includes(term)));
    }
  }
  // Limit incremental work to inserted or edited rows, even during fast chats.
  const changes=new MutationObserver(records=>{
    const batch=new Set();
    for (const record of records) {
      const target=record.target.nodeType===1 ? record.target : record.target.parentElement;
      const row=target?.closest(rows);
      if (row) {
        if (record.type!=='attributes') stamps.delete(row);
        batch.add(row);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType!==1) continue;
        if (node.matches(rows)) batch.add(node);
        else node.querySelectorAll(rows).forEach(child=>batch.add(child));
      }
    }
    batch.forEach(decorate);
  });
  function connect(log) {
    if (history===log) return;
    changes.disconnect();
    if (history) {
      for (const row of history.querySelectorAll(rows)) {
        for (const key of ['Time','Sized','Staff','Mute','Hit']) delete row.dataset['nrChat'+key];
      }
    }
    history=log;
    if (panel) panel.attach(log);
    if (!log) return;
    log.querySelectorAll(rows).forEach(decorate);
    changes.observe(log,{subtree:true,childList:true,characterData:true,attributeFilter:['alt','title','aria-label']});
  }
  const groupSelector='section,[class*="_section_"]:not([class*="_section_title_"]),[class*="_slot_"]';
  const media='a[href^="/live/"],a[href^="/video/"],a[href^="/clips/"]';
  function protectedGroup(group) {
    return group.closest('#sidebar,aside,nav,header') ||
      group.querySelector('a[href^="/following"],iframe,[class*="_advertisement_"],[class*="_ad_"]') ||
      /팔로잉|팔로우 중/.test(group.querySelector('h2,h3,[role=heading]')?.textContent);
  }
  function filterCards(hidden,channels,tags) {
    const cards=new Set();
    for (const anchor of document.querySelectorAll(media)) {
      if (anchor.closest('aside,#sidebar,nav,header,#live_player_layout,#player_layout,#aside-chatting,[role=log]')) continue;
      const group=anchor.closest(groupSelector);
      if (group && protectedGroup(group)) continue;
      const card=anchor.closest('li,article') || anchor.closest('[class*="_card_"],[class*="_item_"],[role=tabpanel]');
      if (!card || cards.has(card) || protectedGroup(card)) continue;
      cards.add(card);
      const links=[...card.querySelectorAll(media)];
      if (links.some(link=>link.pathname!==anchor.pathname)) continue;
      const owner=card.querySelector('a[href^="/"][href]:not([href^="//"])[class*="channel"],[class*="channel_name"],[class*="name_text"]');
      const channelId=anchor.pathname.match(/^\/live\/([^/]+)/)?.[1];
      const matchesChannel=channels.size && (channels.has(channelId) ||
        [...card.querySelectorAll('a[href]')].some(a=>/^\/(?:channel\/)?[a-z\d]{32}\/?$/i.test(a.pathname) &&
          (channels.has(a.pathname.split('/').filter(Boolean).at(-1)) || channels.has(normalize(a.textContent)
            .replace(/(?:인증\s*마크)?\s*(?:스트리머\s*)?채널로\s*이동\s*$/,'').trim()))) ||
        (owner && channels.has(normalize(owner.textContent.trim()))));
      const matchesTag=tags.size && [...card.querySelectorAll('[class*="_tag_"],a[href*="/tag/"],a[href*="/lives?tags="],[class*="tag_text"]')]
        .some(node=>tags.has(normalize(node.textContent.trim()).replace(/^#/,'')));
      if (matchesChannel || matchesTag) hidden.add(card);
    }
  }
  const chromeParts=[
    'a._container_ssym8_2','div._container_1eqef_1','div._footer_1ioym_100',
    'div._list_b101y_8','div.flicking-viewport._flicking_1ioym_23',
    'div.flicking-viewport._flicking_1ioym_23 > div.flicking-camera',
    '#sidebar nav:nth-of-type(1) > ul > li:nth-of-type(6) > div',
    '#sidebar li:has(a[href*="ncon.nexon.com"],a[href*="cheezefarm"],a[href^="/partner"],a[href^="https://game.naver.com/"])',
    '#sidebar nav:nth-of-type(4)','#sidebar nav:nth-of-type(5)'
  ].join(',');
  const feedParts=[4,6,13,16,17].map(n=>'#layout-body section:nth-of-type('+n+')'+(n===16?' > div':'')).join(',');
  function home() {
    const hidden=new Set();
    if (prefs.cleaning) {
      const selector=location.pathname==='/' ? chromeParts+','+feedParts : chromeParts;
      for (const node of document.querySelectorAll(selector)) {
        if (node.closest('#live_player_layout,#player_layout,#aside-chatting,[role=log],[data-nf-owned]') ||
            node.querySelector('iframe,form,[role=log],#live_player_layout,#player_layout,#aside-chatting,a[href^="/following"]')) continue;
        hidden.add(node);
      }
    }
    const front=location.pathname==='/';
    if (!location.pathname.startsWith('/following') && (globalChannels.length || globalTags.length ||
        (front && (channels.size || tags.size)))) {
      filterCards(hidden,new Set(front ? [...channels,...globalChannels] : globalChannels),
        new Set(front ? [...tags,...globalTags] : globalTags));
    }
    if (front) {
      const feedRoot=document.getElementById('layout-body');
      if (feedRoot && prefs.recommended) {
        // The featured five live cards have no title or section heading.
        const lead=[...feedRoot.querySelectorAll('ul,ol')].find(list=>{
          const rows=[...list.children].filter(node=>node.matches('li'));
          return rows.length===5 && rows.every(row=>row.querySelector('a[href^="/live/"]')) &&
            !list.closest('[role=tabpanel]') && !list.querySelector('a[href*="?tags="]');
        });
        if (lead && !protectedGroup(lead)) hidden.add(lead);
      }
      if (feedRoot && prefs.featured) {
        for (const link of feedRoot.querySelectorAll('a[href*="/lives/manual/"],a[href*="/clips/manual/"],a[href*="/videos/manual/"]')) {
          let block=link.parentElement;
          while (block && block!==feedRoot && !block.querySelector('[role=tabpanel]')) block=block.parentElement;
          if (block && block!==feedRoot && block.querySelector('[role=tablist]') && !protectedGroup(block)) hidden.add(block);
        }
      }
      for (const heading of document.querySelectorAll('h1,h2,h3,h4,[role=heading],[class*="_section_title_"]')) {
        const title=heading.textContent.replace(/\s+/g,'');
        const key=normalize(title).replace(/더보기$/,'');
        if ((!allowed.size || allowed.has(key) || !key) && !titles.has(key) && !titles.has(normalize(title)) && !(prefs.recommended && /^추천라이브(?:더보기)?$/.test(title)) &&
            !(prefs.featured && /^(치지직)?추천콘텐츠(?:더보기)?$/.test(title))) continue;
        const group=heading.closest(groupSelector);
        if (group && group.querySelector(media) && !protectedGroup(group)) hidden.add(group);
      }
    }
    for (const node of sections) if (!hidden.has(node)) {
      delete node.dataset.nrChzzkHidden;
      sections.delete(node);
    }
    for (const node of hidden) {
      node.toggleAttribute('data-nr-chzzk-hidden',true);
      sections.add(node);
    }
  }
  const homeEnabled=prefs.cleaning || prefs.recommended || prefs.featured || channels.size || tags.size || titles.size;
  let dirty=true;
  const feed=new MutationObserver(records=>{
    if (!dirty && records.some(record=>!record.target.closest?.('[role=log],#aside-chatting,#live_player_layout,#player_layout'))) dirty=true;
  });
  const fold='#aside-chatting [class*="_folded_button_"]';
  if (prefs.missions) window.addEventListener('click',event=>{
    if (event.isTrusted && event.target.closest?.(fold)) missionHandled=true;
  },{capture:true,signal});
  signal.addEventListener('abort',()=>{
    feed.disconnect();
    connect(null);
    delete root.dataset.nrChzzk;
    root.style.removeProperty('--nr-chat-size');
    for (const node of sections) delete node.dataset.nrChzzkHidden;
  },{once:true});
  return (live,entered,vod)=>{
    if (entered) missionHandled=false;
    if (entered && homeEnabled) {
      feed.disconnect();
      dirty=true;
      if (prefs.cleaning || location.pathname==='/') feed.observe(document.body,{childList:true,subtree:true,attributeFilter:['href']});
    }
    if (homeEnabled && dirty) { dirty=false; home(); }
    if (watchRows && (live || vod)) {
      const aside=document.getElementById('aside-chatting');
      const sample=!aside && document.querySelector(rowSelector);
      connect(aside || sample?.closest?.('[role=log],[class*="_list_"]') ||
        document.querySelector('[role=log]') || sample?.parentElement?.parentElement || null);
    } else if (history) connect(null);
    if (live && prefs.missions && !missionHandled) {
      const toggle=document.querySelector(fold+'[aria-expanded=true]');
      if (toggle?.parentElement.querySelector('[class*="_mission_button_"]') && !toggle.disabled) {
        missionHandled=true;
        toggle.click();
      }
    }
  };
};
