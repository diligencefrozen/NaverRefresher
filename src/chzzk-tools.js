(() => {
  const parts={
    compose:'[class*="live_chatting_input_container"]',
    editor:'[class*="live_chatting_input_input"]',
    picker:'button[aria-haspopup][class*="_input_button_"],button[aria-label*="이모티콘"],button[title*="이모티콘"]',
    icon:'button[class*="emoticon_emoticon"],button[class*="_emoticon_"]',
    quality:'.pzp-pc-setting-quality-pane__list-container,[class*="quality-pane"] [role=menu],[class*="quality-pane"] ul',
    mode:'.pzp-viewmode-button,.pzp-pc-viewmode-button,button[aria-label="넓은 화면"]'
  };
  const recent=new Map();

  const bar=document.createElement('div');
  bar.className='nr-emotes';
  bar.dataset.nfOwned='';
  bar.setAttribute('role','group');
  bar.setAttribute('aria-label','최근 이모티콘');
  let settings={}, generation=0, controller;
  let composing=false, pickerUntil=0;
  const editable='input[type=text],input:not([type]),textarea,[contenteditable=true],[contenteditable=""],[contenteditable=plaintext-only]';
  function isPicker(node) {
    return node && /이모티콘|emoticon/i.test(node.getAttribute('aria-label') || node.title || node.textContent);
  }
  function composer() {
    const legacy=document.querySelector(parts.compose);
    if (legacy) return legacy;
    // Modern chat uses generated classes. Stop before the chat history itself.
    let fallback;
    for (const toggle of document.querySelectorAll(parts.picker)) {
      if (!isPicker(toggle)) continue;
      let group=toggle.parentElement;
      fallback=group;
      while (group && group!==document.body && !group.querySelector('[role=log]')) {
        if (group.querySelector(editable)) return group;
        group=group.parentElement;
      }
    }
    const field=[...document.querySelectorAll(editable)].find(node=>
      node.closest('#aside-chatting') && !node.closest('[role=log],[role=dialog]') &&
      node.getClientRects().length);
    return field?.closest('[class*="_input_area_"],[class*="_input_container_"],form') || field?.parentElement || fallback;
  }

  function chatInput() {
    const region=bar.nextElementSibling;
    if (!region || !bar.isConnected) return null;
    const field=region.querySelector(parts.editor);
    return field?.matches(editable) ? field : field?.querySelector(editable) || region.querySelector(editable);
  }

  function insert(code,src) {
    const field=chatInput();
    if (composing || !field || field.disabled || field.readOnly ||
        field.closest('[aria-disabled=true],[inert]') || !field.getClientRects().length) return;
    // This editor renders an image only when the site's own emoji choice runs.
    if (field.isContentEditable && /^\{:[\w-]+:\}$/.test(code)) {
      const picker=[...document.querySelectorAll(parts.picker)].find(isPicker);
      if (!picker || picker.disabled) return;
      const opened=picker.getAttribute('aria-expanded')!=='true';
      if (opened) picker.click();
      const start=performance.now(), path=location.pathname;
      const choose=()=>{
        if (!settings.emotes || location.pathname!==path || !field.isConnected || !picker.isConnected) return;
        const image=[...document.querySelectorAll('li[id^="emoji_"] button img,[role=alertdialog] button img')]
          .find(img=>img.alt===code || img.src===src);
        const choice=image?.closest('button');
        if (choice && !choice.matches(blocked)) {
          choice.click();
          if (opened && picker.getAttribute('aria-expanded')==='true') picker.click();
          field.focus({preventScroll:true});
        } else if (performance.now()-start<1800 && picker.getAttribute('aria-expanded')!=='false') {
          setTimeout(choose,80);
        }
      };
      setTimeout(choose,80);
      return;
    }
    field.focus({preventScroll:true});
    if (document.activeElement!==field) return;
    if (!field.isContentEditable && field.maxLength>=0 &&
        field.value.length-field.selectionEnd+field.selectionStart+code.length>field.maxLength) return;
    // Use the browser edit operation so the native editor receives input and undo history.
    if (document.execCommand('insertText',false,code)) return;
    const before=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertText',data:code});
    if (!field.dispatchEvent(before)) return;
    if (field.isContentEditable) {
      const selection=window.getSelection();
      if (!selection?.rangeCount) return;
      const range=selection.getRangeAt(0);
      if (!field.contains(range.commonAncestorContainer)) return;
      const text=document.createTextNode(code);
      range.deleteContents();
      range.insertNode(text);
      selection.collapse(text,text.length);
    } else {
      field.setRangeText(code,field.selectionStart,field.selectionEnd,'end');
    }
    field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:code}));
  }

  function remember(event) {
    if (!event.isTrusted || !settings.emotes || !location.pathname.startsWith('/live/')) return;
    const choice=event.target.closest?.('button,[role=button],li[class*="emoticon"]');
    if (!choice || choice.matches(':disabled,[aria-disabled=true]') || choice.closest('[role=log],.nr-emotes')) return;
    if (choice.matches(parts.picker) && isPicker(choice) && !choice.matches(parts.icon)) {
      pickerUntil=performance.now()+60000;
      return;
    }
    const image=choice.querySelector('img');
    const code=(image?.alt || choice.getAttribute('aria-label') || choice.title || '').trim();
    const url=image?.currentSrc || image?.src;
    if (!code || code.length>150 || !url?.startsWith('https://')) return;
    if (!choice.matches(parts.icon) && !(performance.now()<pickerUntil &&
        (/emoticon|emote|sticker/i.test(url) || choice.closest('[class*="emoticon"],[aria-label*="이모티콘"],[role=dialog],[role=listbox]')))) return;
    recent.delete(url);
    recent.set(url,code);
    if (recent.size>15) recent.delete(recent.keys().next().value);
    const fragment=document.createDocumentFragment();
    for (const [src,label] of recent) {
      const key=document.createElement('button');
      key.type='button';
      key.title=label;
      const thumbnail=new Image(28,28);
      thumbnail.alt=label;
      thumbnail.referrerPolicy='no-referrer';
      thumbnail.src=src;
      key.append(thumbnail);
      key.onmousedown=e=>e.preventDefault();
      key.onclick=e=>{
        e.stopPropagation();
        if (e.isTrusted && settings.emotes) insert(label,src);
      };
      fragment.append(key);
    }
    bar.replaceChildren(fragment);

  }

  const blocked=':disabled,[aria-disabled=true],[disabled],[class*="--disabled"],[class*="--locked"]';
  const checked='.pzp-pc-ui-setting-item--checked,[aria-checked=true],[aria-selected=true],[aria-pressed=true]';
  function selectHD(layout,cooldowns) {
    for (const list of layout.querySelectorAll(parts.quality)) {
      for (const item of list.children) {
        const text=[item.textContent,item.title,item.getAttribute('aria-label')].join(' ');
        if (!/(?:^|\D)1080(?:\s*p(?:60|50|30)?)?(?!\d)|full\s*hd/i.test(text) ||
            /자동|auto|잠금|제한|로그인/i.test(text)) continue;
        if (item.matches(blocked) || item.querySelector(blocked)) continue;
        if (item.matches(checked) || item.querySelector(checked)) {
          cooldowns.delete(list);
          return;
        }
        if (performance.now()<(cooldowns.get(list) || 0)) return;
        cooldowns.set(list,performance.now()+3500);
        (item.querySelector('button,[role=menuitemradio]') || item).click();
        return;
      }
    }
  }

  function makeEdge(signal) {
    const control=document.createElement('button');
    control.type='button';
    control.className='nr-edge';
    control.dataset.nfOwned='';
    control.title='재생 가능한 최신 지점으로 이동';
    let player;
    function endpoint(video) {
      if (!video || !video.isConnected || video.duration!==Infinity || !video.seekable.length) return;
      const end=video.seekable.end(video.seekable.length-1);
      if (Number.isFinite(end)) return end;
    }
    control.addEventListener('click',event=>{
      const end=endpoint(player);
      if (event.isTrusted && end>player?.currentTime) player.currentTime=end;
    },{signal});
    signal.addEventListener('abort',()=>control.remove(),{once:true});
    return video=>{
      player=video;
      const end=endpoint(video);
      if (end===undefined) return control.remove();
      const label='LIVE · '+Math.max(0,end-video.currentTime).toFixed(1)+'초 뒤  ›';
      if (label!==control.textContent) control.textContent=label;
      const container=video.closest('.pzp') || video.parentElement;
      if (control.parentElement!==container) container.append(control);
    };
  }

  // Only follow an uninterrupted live session. Pausing or rewinding opts out
  // until the viewer returns to the edge or opens another broadcast.
  function followLive() {
    let current,last=0,behind=0,hold=false,next=0;
    return (video,now)=>{
      if (current!==video) {
        current=video;
        last=behind=next=0;
        hold=false;
      }
      if (!video || video.duration!==Infinity || !video.seekable.length || document.hidden ||
          video.closest('[class*="ad-playing"],[class*="ad-container"],[class*="--ad-mode"]')) {
        behind=0;
        return;
      }
      const end=video.seekable.end(video.seekable.length-1);
      const gap=end-video.currentTime;
      if (!Number.isFinite(gap)) return;
      if (last && (video.paused || video.currentTime<last-1 || video.playbackRate!==1)) hold=true;
      last=video.currentTime;
      if (video.paused || video.seeking || video.readyState<2 || !last || gap<12 || now<next) {
        if (!video.paused && gap<5) hold=false;
        behind=0;
        return;
      }
      if (hold) return;
      if (!behind) behind=now;
      if (now-behind<4500) return;
      next=now+30000;
      behind=0;
      video.currentTime=Math.max(video.seekable.start(video.seekable.length-1),end-2);
    };
  }

  function run(prefs,signal) {
    const view=nrChzzkView(prefs,signal);
    const edge=prefs.liveEdge && makeEdge(signal);
    const follow=prefs.autoEdge && followLive();
    const cooldowns=new WeakMap();
    let page,enteredAt,tries,nextTry,done,focused,manual,previousPlayer;
    function sync() {
      const route=location.pathname;
      const entered=route!==page;
      const now=performance.now();
      if (entered) {
        page=route;
        enteredAt=now;
        tries=0;
        done=focused=manual=false;
        nextTry=now+1000;
        pickerUntil=0;
        composing=false;
        bar.remove();
      }
      const live=route.startsWith('/live/');
      const vod=route.startsWith('/video/');
      view(live,entered,vod);
      if (entered && follow) follow(null,now);
      if (prefs.emotes && live) {
        const host=composer();
        if (host && host.previousElementSibling!==bar) host.before(bar);
        if (!host) bar.remove();
      }
      if (!prefs.fullHD && !prefs.wide && !prefs.wideVod && !prefs.focusPlayer && !edge && !follow) return;
      const layout=live ? document.getElementById('live_player_layout') : vod ? document.getElementById('player_layout') : null;
      const player=layout || ((live || vod) && document.querySelector('.pzp'));
      const video=player?.querySelector?.('video');
      if (edge) edge(live && video);
      if (follow) follow(live && video,now);
      if (!player) return;
      if (player!==previousPlayer) {
        previousPlayer=player;
        done=false;
        tries=0;
        nextTry=now+1000;
      }
      if (prefs.fullHD) selectHD(player,cooldowns);
      if (!video || document.hidden) return;
      if (prefs.focusPlayer && !focused && now-enteredAt>800) {
        const surface=video.closest('.pzp') || video;
        if (document.activeElement===document.body) surface.focus({preventScroll:true});
        focused=document.activeElement!==document.body;
      }
      if (done || manual || !(live ? prefs.wide : prefs.wideVod) || document.fullscreenElement || now<nextTry) return;
      const toggle=player.querySelector(parts.mode);
      if (player.classList.contains('is_large') ||
          toggle?.matches('[aria-pressed=true],[aria-checked=true],[class*="viewmode-button--active"]') ||
          /기본\s*화면|일반\s*화면|넓은\s*화면\s*(해제|종료)/.test(toggle?.getAttribute('aria-label') || toggle?.title || '')) {
        done=true;
        return;
      }
      if (!toggle || toggle.matches(blocked) || tries>=3) return;
      tries++;
      nextTry=now+2000;
      toggle.click();
    }
    if (prefs.emotes) {
      window.addEventListener('click',remember,{signal,capture:true});
      document.addEventListener('compositionstart',()=>{composing=true;},{signal});
      document.addEventListener('compositionend',()=>{composing=false;},{signal});
    }
    // A manual screen change always wins, even during player initialization.
    window.addEventListener('click',event=>{
      if (event.isTrusted && event.target.closest?.(parts.mode)) manual=true;
    },{capture:true,signal});
    const timer=setInterval(sync,750);
    signal.addEventListener('abort',()=>{ clearInterval(timer); bar.remove(); },{once:true});
    window.navigation?.addEventListener('currententrychange',sync,{signal});
    document.addEventListener('visibilitychange',sync,{signal});
    sync();
  }

  function configure(prefs={}) {
    controller?.abort();
    settings=prefs || {};
    if (!settings.emotes) {
      recent.clear();
      bar.replaceChildren();
    }
    if (!Object.values(settings).includes(true) && !['13','16','18','20'].includes(settings.chatSize)) return;
    controller=new AbortController();
    run(settings,controller.signal);
  }
  async function read() {
    const ticket=++generation;
    const saved=await chrome.storage.local.get(['nrChzzk',...CLEAN_KEYS]).catch(()=>null);
    if (!saved || ticket!==generation) return;
    const cleaning=CLEAN_KEYS.some(key=>saved[key]??DEFAULTS[key]);
    const prefs={...saved.nrChzzk,cleaning};
    for (const key of ['ranking','badges','categories','missions','recommended','featured',
        'filterChannels','filterTags','filterSections','mute']) prefs[key]=cleaning;
    configure(prefs);
  }
  chrome.storage.onChanged.addListener((values,area)=>{
    if (area!=='local') return;
    if (CLEAN_KEYS.some(key=>key in values)) return read();
    const change=values.nrChzzk;
    if (!change) return;
    const before=change.oldValue || {},after=change.newValue || {};
    const local=['chatEnding','chatRemember','mutedWords'];
    if (Object.keys({...before,...after}).some(key=>!local.includes(key) && before[key]!==after[key])) read();
  });
  window.addEventListener('pagehide',()=>{ generation++; configure(); });
  window.addEventListener('pageshow',event=>{ if (event.persisted) read(); });
  read();
})();
