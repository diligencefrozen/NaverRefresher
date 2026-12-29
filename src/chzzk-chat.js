// The chat log belongs to the player. Keep all interactive controls in one
// separate surface so recycling a line cannot transfer a button to a new user.
const nrChatPanel=(signal,redraw,selector)=>{
  const host=document.createElement('div');
  host.dataset.nfOwned='';
  const root=host.attachShadow({mode:'closed'});
  function make(tag,parent,text) {
    const node=document.createElement(tag);
    if (text) node.textContent=text;
    parent.append(node);
    return node;
  }
  const action=(parent,text,run)=>{
    const button=make('button',parent,text);
    button.type='button';
    button.onclick=e=>{ if (e.isTrusted) run(e); };
    return button;
  };
  make('style',root,`
    :host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483646;color:#eaf9f5;font:13px/1.45 system-ui,sans-serif;color-scheme:dark}
    [hidden]{display:none!important}
    :host>div,:host>button,section{position:fixed;pointer-events:auto}
    button,input{font:inherit;color:inherit;border:0;border-radius:10px;padding:7px 10px;background:#ffffff12}
    button{cursor:pointer;white-space:nowrap;font-weight:600}
    button:hover,button[aria-pressed=true]{color:#71ffd8;background:#10d49624}
    :host>button,:host>div>button,section{background:#101e23ed;border:1px solid #cafbf535;box-shadow:0 6px 28px #001b1a33;backdrop-filter:blur(22px)}
    :host>div>button{border-radius:24px;padding:6px 10px;font-size:12px;touch-action:none;cursor:grab;color:#95ffe0}
    :host>button{padding:2px 8px;color:#ffd0c9}
    section{width:min(318px,100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;box-sizing:border-box;padding:16px;border-radius:20px}
    div,nav,header,footer,label{display:flex;align-items:center;gap:8px;justify-content:space-between}
    header,nav,main,aside{margin-bottom:12px}
    strong{font-size:15px}
    nav button,footer button,input[type=search]{flex:1;min-width:0}
    main{margin-top:10px;max-height:170px;overflow:auto;scrollbar-width:thin}
    main div{padding:4px 0;border-bottom:1px solid #ffffff14;overflow-wrap:anywhere}
    main button{font-size:12px}
    label{justify-content:start;cursor:pointer;padding:4px 0}
    input{accent-color:#6bf5c8}
    p{color:#aac4c0;text-align:center}
    small{color:#ffb4a4}
  `);
  const dock=make('div',root);
  const toggle=action(dock,'채팅 차단 · 0',()=>{
    if (dragged) return;
    clear();
    panel.hidden=!panel.hidden;
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
    if (!panel.hidden) { paint(); position(); search.focus({preventScroll:true}); }
  });
  toggle.setAttribute('aria-expanded','false');
  const panel=make('section',dock);
  panel.hidden=true;
  panel.setAttribute('aria-label','치지직 채팅 차단');
  const heading=make('header',panel);
  const title=make('strong',heading,'채팅 차단');
  const close=()=>{
    panel.hidden=true;
    toggle.setAttribute('aria-expanded','false');
    toggle.focus({preventScroll:true});
  };
  action(heading,'닫기',close);
  const tabs=make('nav',panel);
  const users=action(tabs,'닉네임',()=>select(true));
  const words=action(tabs,'단어',()=>select(false));
  const controls=make('div',panel);
  const search=make('input',controls);
  search.type='search';
  search.maxLength=100;
  search.oninput=()=>{ limit=40; paint(); };
  const add=()=>{
    const term=search.value.trim();
    if (!term) return;
    edit({field:mode,items:[term]}).then(ok=>{
      if (ok) { search.value=''; paint(); }
    });
  };
  action(controls,'추가',add);
  const list=make('main',panel);
  const options=make('aside',panel);
  const checks={};
  function option(field,label) {
    const line=make('label',options);
    const box=make('input',line);
    box.type='checkbox';
    line.append(label);
    checks[field]=box;
    box.onchange=async e=>{
      if (!e.isTrusted || !await edit({field,value:box.checked})) box.checked=!box.checked;
    };
  }
  option('chatEnding','노체로 추정되는 채팅 숨기기');
  option('chatRemember','걸린 작성자도 차단 목록에 저장');
  const files=make('footer',panel);
  action(files,'닉네임 내보내기',()=>{
    const file=new Blob([JSON.stringify({users:[...names]})],{type:'application/json'});
    const link=make('a',files);
    link.href=URL.createObjectURL(file);
    link.download='chzzk-users.json';
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  });
  const file=make('input',files);
  file.hidden=true;
  file.type='file';
  file.accept='.json';
  action(files,'가져오기',()=>file.click());
  file.onchange=async()=>{
    const data=file.files[0];
    file.value='';
    if (!data) return;
    try {
      if (data.size>10*1024*1024) throw Error();
      const {users}=JSON.parse(await data.text());
      if (!Array.isArray(users) || !users.every(name=>typeof name==='string' && name.trim() && name.length<=100)) throw Error();
      const items=[...new Set(users.map(name=>name.trim()))].filter(name=>!names.has(name));
      if (!items.length) { note.textContent='새 닉네임이 없습니다.'; return; }
      if (confirm('기존 목록에 닉네임 '+items.length+'개를 추가할까요?')) await edit({field:'users',items});
    } catch { note.textContent='닉네임 JSON 파일을 확인하세요.'; }
  };
  const note=make('small',panel);
  note.setAttribute('role','status');
  root.addEventListener('keydown',e=>{
    e.stopPropagation();
    if (e.isComposing || !e.isTrusted) return;
    if (e.key==='Escape') close();
    if (e.key==='Enter' && e.target===search) { e.preventDefault(); add(); }
  });

  const lower=text=>text.normalize('NFKC').trim().toLowerCase();
  let names=new Set(),keywords=[],normalized=[],mode='users',limit=40;
  let log,loaded=false,total=0,serial=0;
  async function edit(change) {
    if (signal.aborted || !loaded) return false;
    const ok=await chrome.runtime.sendMessage({type:'nrChatEdit',...change}).catch(()=>false);
    note.textContent=ok?'':'저장하지 못했습니다. 입력 길이와 저장 공간을 확인하세요.';
    if (!ok && panel.hidden) {
      panel.hidden=false;
      toggle.setAttribute('aria-expanded','true');
      paint();
    }
    return ok;
  }
  function select(byName) {
    mode=byName?'users':'words';
    search.placeholder=byName?'닉네임 검색 또는 추가':'단어 검색 또는 추가';
    search.setAttribute('aria-label',search.placeholder);
    search.value='';
    limit=40;
    paint();
  }
  function paint() {
    if (panel.hidden) return;
    users.textContent='닉네임 '+names.size;
    words.textContent='단어 '+keywords.length;
    const byName=mode==='users';
    users.setAttribute('aria-pressed',String(byName));
    words.setAttribute('aria-pressed',String(!byName));
    const query=lower(search.value);
    const fragment=document.createDocumentFragment();
    let count=0;
    for (const term of byName?names:keywords) {
      if (!lower(term).includes(query)) continue;
      if (++count>limit) {
        action(fragment,'더 보기',()=>{ limit+=40; paint(); });
        break;
      }
      const line=make('div',fragment);
      make('span',line,term);
      action(line,'해제',()=>edit({field:mode,items:[term],remove:true})).setAttribute('aria-label',term+' 해제');
    }
    if (!count) make('p',fragment,query?'일치하는 항목이 없습니다.':'등록한 항목이 없습니다.');
    list.replaceChildren(fragment);
    position();
  }
  select(true);
  async function load() {
    const id=++serial;
    const data=await chrome.storage.local.get(['nrChatUsers','nrChzzk','nrChatPosition']).catch(()=>null);
    if (!data || signal.aborted || serial!==id) return;
    names=new Set(data.nrChatUsers);
    keywords=[...new Set((data.nrChzzk?.mutedWords || '').split(/\r?\n/).filter(s=>s.trim()))];
    normalized=keywords.map(lower);
    for (const field in checks) checks[field].checked=!!data.nrChzzk?.[field];
    if (!loaded && data.nrChatPosition) point=data.nrChatPosition;
    loaded=true;
    paint();
    position();
    redraw();
  }
  function update(changes,area) {
    if (area==='local' && (changes.nrChatUsers || changes.nrChzzk)) load();
  }
  chrome.storage.onChanged.addListener(update);

  // The pill stays reachable after resizing or moving between monitors.
  let point,origin,dragged=false;
  function position() {
    if (!host.isConnected) return;
    const chat=log?.closest('#aside-chatting')?.getBoundingClientRect();
    const header=chat && chat.width>=330 && chat.top>=0 && chat.top<innerHeight-50;
    const left=header ? chat.left+42 : innerWidth-toggle.offsetWidth-20;
    const topEdge=header ? chat.top+7 : innerHeight-310;
    const x=Math.max(8,Math.min(innerWidth-toggle.offsetWidth-8,point?.x??left));
    const y=Math.max(8,Math.min(innerHeight-toggle.offsetHeight-8,point?.y??topEdge));
    dock.style.left=x+'px';
    dock.style.top=y+'px';
    if (!panel.hidden) {
      panel.style.left=Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,x+toggle.offsetWidth-panel.offsetWidth))+'px';
      const top=y>innerHeight/2 ? y-panel.offsetHeight-8 : y+toggle.offsetHeight+8;
      panel.style.top=Math.max(8,Math.min(innerHeight-panel.offsetHeight-8,top))+'px';
    }
  }
  toggle.onpointerdown=e=>{
    if (e.button!==0) return;
    dragged=false;
    origin={x:e.clientX,y:e.clientY,left:dock.offsetLeft,top:dock.offsetTop};
    toggle.setPointerCapture(e.pointerId);
  };
  toggle.onpointermove=e=>{
    if (!origin) return;
    const x=e.clientX-origin.x,y=e.clientY-origin.y;
    if (!dragged && Math.hypot(x,y)<5) return;
    dragged=true;
    point={x:origin.left+x,y:origin.top+y};
    position();
  };
  toggle.onlostpointercapture=()=>{
    origin=null;
    if (dragged) chrome.storage.local.set({nrChatPosition:point}).catch(()=>{});
  };
  toggle.onkeydown=()=>{ dragged=false; };
  window.addEventListener('resize',position,{signal});
  const resize=new ResizeObserver(position);

  const nickname='button[class*="_nickname_"],[class*="_nickname_"][role=button]';
  function author(row) {
    const field=row.querySelector(nickname);
    return (field?.querySelector('[class*="_text_"],[class*="nickname_text"]') || field)?.textContent.trim() || '';
  }
  let hovered,targetName;
  const block=action(root,'차단',()=>{
    if (hovered?.isConnected && log?.contains(hovered) && author(hovered)===targetName) {
      edit({field:'users',items:[targetName]});
    }
    clear();
  });
  function clear() { hovered=null; block.hidden=true; }
  clear();
  document.addEventListener('pointerover',e=>{
    if (!log || !e.isTrusted || !panel.hidden) return;
    if (e.target===host) {
      if (!block.matches(':hover')) clear();
      return;
    }
    const row=e.target.closest?.(selector);
    if (!row || !log.contains(row) || !(targetName=author(row))) return clear();
    hovered=row;
    const rect=row.getBoundingClientRect();
    block.style.left=Math.max(0,rect.right-52)+'px';
    block.style.top=Math.max(0,rect.top+(rect.height-24)/2)+'px';
    block.title=targetName+' 차단';
    block.hidden=false;
  },{signal,passive:true});
  document.addEventListener('scroll',clear,{signal,capture:true,passive:true});
  const counted=new WeakSet(), matched=new WeakSet(), queue=new Set();
  let timer;
  function schedule(name) {
    queue.add(name);
    timer??=setTimeout(()=>{
      timer=null;
      const items=[...queue].filter(name=>!names.has(name));
      queue.clear();
      if (items.length && checks.chatRemember.checked) edit({field:'users',items,automatic:true});
    },250);
  }
  function ending(text) {
    return /[가-힣]노(?:[?!.,~ㅋㅎㅠㅜ\s]|$)/u.test(text.replace(/피아노|카푸치노|아메리카노|카지노|나노|분노|보노보노|브루노|스노우/g,''));
  }
  function matches(row) {
    if (!loaded || (!names.size && !normalized.length && !checks.chatEnding.checked)) return false;
    const name=author(row);
    if (!normalized.length && !checks.chatEnding.checked && !names.has(name)) return false;
    const body=[...row.querySelectorAll('[class*="_text_"]')].find(el=>!el.closest(nickname));
    const text=lower(body?.textContent || row.textContent);
    const combined=lower(name)+' '+text;
    const hit=normalized.some(word=>combined.includes(word)) || (checks.chatEnding.checked && ending(text));
    if (hit && name && !matched.has(row) && checks.chatRemember.checked) {
      matched.add(row);
      if (!names.has(name)) schedule(name);
    }
    const muted=hit || names.has(name);
    if (muted && !counted.has(row)) {
      counted.add(row);
      toggle.textContent='채팅 차단 · '+(++total);
      title.textContent='이 탭에서 '+total+'개 숨김';
      if (row===hovered) clear();
    }
    return muted;
  }
  function attach(container) {
    log=container;
    clear();
    resize.disconnect();
    if (!log) { host.remove(); return; }
    document.body.append(host);
    resize.observe(log);
    position();
  }
  signal.addEventListener('abort',()=>{
    clearTimeout(timer);
    resize.disconnect();
    chrome.storage.onChanged.removeListener(update);
    host.remove();
  },{once:true});
  load();
  return {matches,attach};
};
