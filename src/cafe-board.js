// The list stays under NAVER's control, including routing, filters and membership checks.
(() => {
  if (window!==window.top && (window.name!=='cafe_main' ||
      !/^https:\/\/(?:[\w-]+\.)*cafe\.naver\.com$/.test(location.ancestorOrigins?.[0]))) return;
  const {element,button}=nrTools;
  const boardSelector='.article-board,.ArticleList,.article_list,table.article-table';
  const titleSelector='a.article[href],a.article_link[href],a[href*="/articles/"],a[href*="ArticleRead"],.board-list a[href],.ArticleListItem a[href]';
  const previewTitle='a.article[href],a.article_link[href],.article_title a[href],.ArticleListItem a.title[href]';
  const editing='input:not([type]),input:is([type=text],[type=search],[type=url],[type=email],[type=number]),textarea,[contenteditable=true],[contenteditable=plaintext-only]';
  const owned=node=>{ node.dataset.nfOwned=''; return node; };
  let revision=0, session;

  function article(link) {
    if (!link || link.closest('[data-nf-owned],[data-nr-filtered],.CommentBox,.article_viewer,nav') ||
        link.matches('.cmt,.comment,.link_comment,.reply') || !link.closest(boardSelector+',.board-list,.RelatedArticlesList,.PopularCafeList,.ArticleListItem,#cafe_content')) return null;
    let url;
    try { url=new URL(link.href); } catch { return null; }
    if (url.origin!==location.origin || url.username || url.password) return null;
    const regular=/^\/(?:f-e|ca-fe)\/cafes\/\d+\/articles\/\d+\/?$/i.test(url.pathname) ||
      /^\/[a-z0-9_-]+\/\d+\/?$/i.test(url.pathname);
    const legacy=/^\/ArticleRead\.(?:nhn|naver)$/i.test(url.pathname) &&
      /^\d+$/.test(url.searchParams.get('articleid') || url.searchParams.get('articleId')) &&
      /^\d+$/.test(url.searchParams.get('clubid') || url.searchParams.get('clubId'));
    return regular || legacy ? url : null;
  }

  const host=window!==parent && location.ancestorOrigins[0]===location.origin ? parent.document : document;
  function openPage(url,origin,signal,interact) {
    const dialog=owned(element('dialog',null,'nr-preview'));
    const label=interact?'미리보기 라이트':'페이지 미리보기';
    dialog.setAttribute('aria-label',label);
    const header=element('div',null,'nr-preview-tools');
    const launch=element('a','새 탭에서 열기 ↗');
    launch.href=url.href;
    launch.target='_blank';
    launch.rel='noopener noreferrer';
    const close=button('닫기',()=>dialog.close());
    close.autofocus=!interact;
    let content,stop,jumpTimer;
    function goTo(label,selector,deadline) {
      if (!dialog.open) return;
      const target=content?.querySelector(selector);
      if (target) {
        notice.hidden=true;
        target.scrollIntoView({block:label==='좋아요'?'center':'start'});
        target.focus({preventScroll:true});
      } else if (performance.now()<deadline) {
        notice.textContent=label+' 영역을 불러오는 중…';
        notice.hidden=false;
        jumpTimer=setTimeout(()=>goTo(label,selector,deadline),150);
      } else {
        notice.textContent=label+' 영역을 찾지 못했습니다.';
        notice.hidden=false;
      }
    }
    const jump=(label,selector)=>button(label,()=>{
      clearTimeout(jumpTimer);
      goTo(label,selector,performance.now()+3000);
    });
    const start=jump('본문','.ArticleTitle,.article_header,.article_viewer,#postContent');
    const comments=jump('댓글','.CommentBox,.comment_list,#cmt_list');
    const like=jump('좋아요','.u_likeit_list_btn[data-type="like"],.ReactionLikeIt .u_likeit_list_btn');
    like.title='원문의 좋아요 버튼으로 이동';
    start.disabled=comments.disabled=like.disabled=true;
    header.append(element('strong',label),start,comments,like,launch,close);
    const notice=element('p','글을 불러오는 중…');
    notice.setAttribute('role','status');
    dialog.append(header,notice);
    dialog.addEventListener('click',event=>{
      if (event.target!==dialog) return;
      const rect=dialog.getBoundingClientRect();
      if (event.clientX<rect.left || event.clientX>rect.right ||
          event.clientY<rect.top || event.clientY>rect.bottom) dialog.close();
    });
    function dismiss() { dialog.close(); }
    signal.addEventListener('abort',dismiss,{once:true});
    dialog.addEventListener('close',()=>{
      clearTimeout(jumpTimer);
      stop?.();
      signal.removeEventListener('abort',dismiss);
      dialog.remove();
      if (!interact && origin.isConnected && !signal.aborted) origin.focus({preventScroll:true});
    },{once:true});
    host.body.append(dialog);
    if (interact) {
      dialog.classList.add('nr-peek');
      positionLight(dialog,origin);
      dialog.open=true;
    } else dialog.showModal();
    stop=nrCafePreview(url,dialog,{
      ready(doc) {
        content=doc;
        notice.hidden=true;
        start.disabled=comments.disabled=like.disabled=false;
      },
      fail() { notice.textContent='본문을 확인할 수 없습니다. 새 탭에서 열람 권한을 확인해 주세요.'; },
      interact, escape:dismiss
    });
    return dialog;
  }

  // Keep the title exposed, including when the list is inside cafe_main.
  function positionLight(dialog,link) {
    const view=dialog.ownerDocument.defaultView;
    const rect=link.getBoundingClientRect();
    const offset=window===view ? null : window.frameElement.getBoundingClientRect();
    const top=rect.top+(offset?.top || 0);
    const bottom=rect.bottom+(offset?.top || 0);
    const above=top>view.innerHeight-bottom;
    const space=(above ? top : view.innerHeight-bottom)-16;
    const width=Math.min(760,view.innerWidth-16);
    const height=Math.min(640,Math.max(0,space));
    const left=Math.max(8,Math.min(view.innerWidth-width-8,rect.left+(offset?.left || 0)-32));
    Object.assign(dialog.style,{
      width:width+'px',height:height+'px',left:left+'px',
      top:(above ? top-height-6 : bottom+6)+'px'
    });
  }

  function watchLight(signal) {
    let anchor, panel, opening, closing, pinned=false;
    let lastX, lastY;
    function hide() {
      clearTimeout(opening);
      clearTimeout(closing);
      panel?.close();
      panel=null;
      anchor=null;
      pinned=false;
    }
    function leave() {
      if (pinned) return;
      clearTimeout(opening);
      if (!panel) return hide();
      clearTimeout(closing);
      closing=setTimeout(hide,350);
    }
    function enter(event) {
      if (!event.isTrusted || event.pointerType!=='mouse' || document.hidden) return;
      const moved=event.screenX!==lastX || event.screenY!==lastY;
      lastX=event.screenX;
      lastY=event.screenY;
      if (!moved || event.buttons || pinned || (!event.movementX && !event.movementY)) return;
      const link=event.target.closest?.(previewTitle);
      if (!link) return;
      if (link===anchor) { clearTimeout(closing); return; }
      const url=article(link);
      if (!url || url.searchParams.has('commentFocus')) return;
      if (panel?.open && panel.matches(':hover')) return;
      hide();
      anchor=link;
      opening=setTimeout(()=>{
        if (!link.isConnected || !link.matches(':hover') || document.hidden || link.href!==url.href) return hide();
        const pin=()=>{ pinned=true; clearTimeout(closing); };
        const current=openPage(url,link,signal,pin);
        panel=current;
        current.addEventListener('pointerenter',()=>clearTimeout(closing));
        current.addEventListener('pointerleave',leave);
        current.addEventListener('pointerdown',pin);
        current.addEventListener('close',()=>{ if (panel===current) hide(); },{once:true});
      },650);
    }
    // Chrome dispatches pointerover under a stationary mouse when a modal
    // closes or a list reloads. Only deliberate movement should open a post.
    document.addEventListener('pointermove',enter,{signal,capture:true,passive:true});
    document.addEventListener('pointerout',event=>{
      if (anchor?.contains(event.target) && !anchor.contains(event.relatedTarget)) leave();
    },{signal,capture:true});
    const outside=event=>{
      if (!panel?.contains(event.target)) hide();
    };
    for (const doc of new Set([document,host])) {
      doc.addEventListener('pointerdown',outside,{capture:true,signal});
      doc.addEventListener('keydown',event=>{
        if (event.key==='Escape' && !event.isComposing) hide();
      },{signal});
      doc.addEventListener('scroll',()=>{ if (panel && !pinned) hide(); },{signal});
      doc.defaultView.addEventListener('resize',hide,{signal});
    }
    document.addEventListener('visibilitychange',()=>{ if (document.hidden && !pinned) hide(); },{signal});
    signal.addEventListener('abort',hide,{once:true});
    return hide;
  }

  function watch(prefs) {
    const controller=new AbortController();
    const {signal}=controller;
    const seconds=Number(prefs.refreshSeconds);
    const interval=1000*(Number.isInteger(seconds) && seconds>=10 && seconds<=600 ? seconds : 60);
    let remaining=interval, deadline=0, paused=false, preview=null, locationKey=location.href;
    let updating=false, result='', failures=0;
    const hideLight=prefs.previewLight ? watchLight(signal) : null;
    const reset=()=>{
      if (locationKey===location.href) return;
      locationKey=location.href;
      result='';
      failures=0;
      remaining=interval;
      deadline=0;
      hideLight?.();
      preview?.close();
    };
    window.navigation?.addEventListener('currententrychange',reset,{signal});
    window.addEventListener('popstate',reset,{signal});
    if (prefs.preview) window.addEventListener('contextmenu',event=>{
      if (!event.isTrusted || event.button!==2 || event.shiftKey || event.ctrlKey ||
          event.metaKey || event.altKey || preview?.open) return;
      const link=event.target.closest?.(previewTitle);
      const url=article(link);
      if (!url || url.searchParams.has('commentFocus')) return;
      event.preventDefault();
      event.stopPropagation();
      hideLight?.();
      preview=openPage(url,link,signal);
      preview.addEventListener('close',()=>{ preview=null; },{once:true});
    },{capture:true,signal});
    if (!prefs.refresh) return controller;

    let busyUntil=0, timer=0, board=null;
    const panel=owned(element('div',null,'nr-refresh'));
    const invalidate=()=>{ delete panel.dataset.nrRequest; };
    for (const type of ['pointerdown','keydown','input','scroll','visibilitychange']) {
      document.addEventListener(type,invalidate,{signal,capture:true,passive:true});
    }
    const clock=document.createTextNode('');
    const pause=button('일시정지',()=>{
      paused=!paused;
      invalidate();
      pause.textContent=paused?'다시 시작':'일시정지';
      pause.setAttribute('aria-pressed',String(paused));
      step();
    });
    panel.append(clock,pause);
    const edited=new WeakSet();
    document.addEventListener('input',event=>{
      if (event.isTrusted && event.target.matches?.(editing)) edited.add(event.target);
    },{signal,capture:true});
    document.addEventListener('scroll',()=>{ busyUntil=performance.now()+700; },{signal,passive:true});
    function currentBoard() {
      if (/\/articles\/\d+|ArticleRead|\/write(?:\/|$)|\/edit(?:\/|$)/i.test(location.pathname) ||
          document.querySelector('.ArticleContentBox,.ArticleContainerWrap,.se-main-container,.CommentWriter')) return null;
      const boardRoute=/\/cafes\/\d+\/(?:menus|articles|search)(?:\/|$)|\/ArticleList\.(?:nhn|naver)$/i;
      if (!boardRoute.test(location.pathname) && !document.querySelector('.BoardTopOption,.article-paginate,.SearchBoxLayout')) return null;
      const lists=document.querySelectorAll(boardSelector+',table:has(.board-list a.article)');
      return [...lists].find(node=>node.getClientRects().length && node.querySelector(titleSelector)) || null;
    }
    const visible=node=>node.getClientRects().length && getComputedStyle(node).visibility==='visible';
    function holdReason() {
      if (paused) return '일시정지';
      if (preview?.open || host.querySelector('dialog.nr-preview[data-nf-owned][open]')) return '미리보기 중';
      if (!navigator.onLine) return '오프라인';
      if (document.activeElement?.matches(editing) && visible(document.activeElement)) return '입력 중';
      if (window.getSelection()?.isCollapsed===false) return '텍스트 선택 중';
      for (const field of document.querySelectorAll(editing)) {
        if (edited.has(field) && visible(field) && (field.isContentEditable ?
            field.textContent.trim() : field.value && field.value!==field.defaultValue)) return '입력 내용 있음';
      }
      if ([...document.querySelectorAll('dialog[open],[role=dialog]:not([hidden]),.nr-member[open],.nr-row-tools:not([hidden])')]
          .some(visible)) return '메뉴 열림';
      if (performance.now()<busyUntil) return '스크롤 중';
      return '';
    }
    async function refreshList() {
      const ticket=crypto.randomUUID();
      panel.dataset.nrRequest=ticket;
      updating=true;
      deadline=0;
      clock.data='글 목록 갱신 중';
      let status;
      try { status=await chrome.runtime.sendMessage({type:'nrUpdateCafeList',ticket}); }
      catch { status='failed'; }
      if (signal.aborted) return;
      updating=false;
      invalidate();
      if (status==='ok') {
        result=' · '+new Date().toTimeString().slice(0,8)+' 갱신';
        failures=0;
      } else if (status!=='held') {
        result=status==='layout'?' · 지원하지 않는 목록':' · 갱신 실패';
        failures++;
        if (failures>=3) {
          paused=true;
          pause.textContent='다시 시작';
          pause.setAttribute('aria-pressed','true');
          failures=0;
        }
      }
      remaining=interval;
      step();
    }
    function step() {
      clearTimeout(timer);
      if (signal.aborted) return;
      const now=performance.now();
      if (deadline) remaining=Math.max(0,deadline-now);
      if (document.hidden) { deadline=0; return; }
      reset();
      if (updating) return;
      const next=currentBoard();
      if (next!==board) {
        panel.remove();
        board=next;
        deadline=0;
        remaining=interval;
      }
      if (board) {
        if (panel.nextElementSibling!==board) board.before(panel);
        const reason=holdReason();
        if (reason) {
          deadline=0;
          remaining=Math.max(1000,remaining);
        } else if (!remaining) {
          refreshList();
          return;
        } else if (!deadline) deadline=now+remaining;
        const label='자동 갱신 · '+Math.ceil(remaining/1000)+'초'+(reason?' · '+reason:'')+result;
        if (clock.data!==label) clock.data=label;
      }
      timer=setTimeout(step,deadline ? remaining%1000 || 1000 : 500);
    }
    document.addEventListener('visibilitychange',step,{signal});
    signal.addEventListener('abort',()=>{ clearTimeout(timer); panel.remove(); },{once:true});
    step();
    return controller;
  }

  async function configure() {
    const id=++revision;
    const {nrCafe}=await chrome.storage.local.get('nrCafe').catch(()=>({}));
    if (id!==revision) return;
    session?.abort();
    session=nrCafe?.preview || nrCafe?.previewLight || nrCafe?.refresh ? watch(nrCafe) : null;
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    const change=changes.nrCafe;
    if (area==='local' && change && ['preview','previewLight','refresh','refreshSeconds']
        .some(key=>change.oldValue?.[key]!==change.newValue?.[key])) configure();
  });
  window.addEventListener('pagehide',()=>{ revision++; session?.abort(); });
  window.addEventListener('pageshow',event=>{ if (event.persisted) configure(); });
  configure();
})();
