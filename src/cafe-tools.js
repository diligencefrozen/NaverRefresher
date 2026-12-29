(() => {
  if (window!==window.top && (window.name!=='cafe_main' ||
      !/^https:\/\/([\w-]+\.)*cafe\.naver\.com$/.test(location.ancestorOrigins?.[0]))) return;
  const {mount,element,button,normalize,words,lines,contains,text}=nrTools;
  const host=/(^|\.)cafe\.naver\.com$/;
  const rowSelector='tr,.ArticleItem,.article_item,.ArticleListItem,.article-list-item,.board_item,li';
  const authorSelector='.p-nick,.nickname,.nick,.nick_area .m-tcol-c,.article_writer,.user_name,.comment_nickname,.WriterInfo .nickname,.RelatedArticlesList .member_area .member,.PopularCafeList .cafe_member';
  const gradeSelector='.member_level,.level,.grade,.nick_level,.level_icon img,.MemberLevel img,img[src*="/level"],[alt*="멤버등급"],[title*="멤버등급"],[aria-label*="멤버등급"]';
  function memberLevel(box,author) {
    const grade=box.querySelector(gradeSelector);
    const button=author?.closest('button') || author?.querySelector('button');
    const label=grade?.getAttribute('alt') || grade?.getAttribute('title') ||
      grade?.getAttribute('aria-label') || value(grade) ||
      button?.getAttribute('aria-label') || value(button);
    const match=label.match(/멤버\s*등급\s*[:：]?\s*(.+)$/);
    return normalize(match?.[1] || (grade ? label : ''));
  }
  const bodySelector='.ArticleContentBox .article_viewer,.ArticleContentBox .se-main-container,.article_viewer,#postContent,.ArticleViewer';
  const titleSelector='.ArticleContentBox .title_text,.ArticleTitle .title_text,.tit-box .title_text,.tit-box .b,.ArticleHeader h3';
  const options=['read','likes','bookmarks','filter','notes','members','right','media','search'];
  let lastRead='', previousReaction=null;
  const articles=new WeakMap();

  // Use a cafe-qualified identity. Never keep a query string or session token.
  function identity(href) {
    if (!href) return null;
    let url;
    try {url=new URL(href,location.href);} catch {return null;}
    if (url.protocol!=='https:' || !host.test(url.hostname)) return null;
    const route=url.pathname.match(/\/cafes\/(\d+)\/articles\/(\d+)(?:\/|$)/i) ||
      url.pathname.match(/^\/([a-z0-9_-]+)\/(\d+)\/?$/i);
    const club=normalize(route?.[1] || url.searchParams.get('clubid') || url.searchParams.get('clubId'));
    const article=route?.[2] || url.searchParams.get('articleid') || url.searchParams.get('articleId');
    if (!/^[a-z0-9_-]{1,80}$/.test(club) || !/^\d{1,20}$/.test(article)) return null;
    return club+'/'+article;
  }
  function clubOfPage() {
    const url=new URL(location.href);
    return normalize(url.searchParams.get('clubid') || url.searchParams.get('clubId') ||
      url.pathname.match(/\/cafes\/(\d+)\//)?.[1] || identity(url.href)?.split('/')[0]);
  }
  const value=node=>node?.textContent.trim()||'';
  const update=(key,id,action,title)=>chrome.runtime.sendMessage({type:'library',key,id,action,title});
  function memberInfo(box,name,level,id,close) {
    const info=element('div',null,'nr-member-info');
    const mute=button('이 카페에서 숨기기',async event=>{
      event.stopPropagation();
      if (!box.isConnected || value(box.querySelector(authorSelector))!==name) return;
      if (!confirm('이 카페에서 같은 닉네임의 글과 댓글을 숨길까요?')) return;
      try {
        if (!(await update('nrMuted',id,'add'))?.ok) throw new Error();
        close();
      } catch {mute.textContent='저장 실패 · 보관함 확인';}
    });
    info.append(element('strong',name),element('span',level||'등급 정보 없음'),mute);
    return info;
  }
  function memberCard(box,name,level,id) {
    const card=element('details',null,'nr-member');
    const summary=element('summary','회원');
    summary.setAttribute('aria-label',name+' 회원 정보');
    card.append(summary,memberInfo(box,name,level,id,()=>{card.open=false;}));
    return card;
  }
  function filters(prefs,records) {
    const blocked=new Set(words(prefs.authors)), grades=new Set(words(prefs.grades));
    const muted=new Set(records.nrMuted?.map(row=>row.id));
    const keywords=words(prefs.keywords);
    const notes=new Map();
    for (const line of lines(prefs.labels)) {
      const split=line.indexOf('|');
      if (split>0) notes.set(normalize(line.slice(0,split)),line.slice(split+1).trim().slice(0,120));
    }
    const scope=normalize(prefs.scope);
    return (box,content,club,{mark,part},profileOnly=false,row=null)=>{
      if (scope && scope!==club) return;
      const author=box.querySelector(authorSelector);
      const name=normalize(value(author));
      const level=memberLevel(box,author);
      const memberId=club+'/'+name;
      if (!profileOnly && prefs.members && muted.has(memberId)) {
        mark(box,'filtered','hide');
        mark(box,'block-kind','members');
        return;
      }
      if (!profileOnly && prefs.filter && (contains(content,keywords) || blocked.has(name) || grades.has(level))) {
        mark(box,'filtered',prefs.mode==='hide'?'hide':'blur');
        if (blocked.has(name)) mark(box,'block-kind','members');
        return;
      }
      if (!name || name.length>80) return;
      const parent=(author.closest('button,a') || author).parentElement;
      if (!parent || !box.contains(parent) || parent.closest('button,a,[contenteditable="true"]')) return;
      if (prefs.members && club && !muted.has(memberId)) {
        if (row) row.member={name:value(author),level,id:memberId};
        else part(parent,'member-'+memberId+'-'+level,()=>memberCard(box,value(author),level,memberId));
      }
      if (prefs.notes && notes.get(name)) {
        const note=part(parent,'note',()=>element('span',null,'nr-note'));
        text(note,notes.get(name));
      }
    };
  }
  // One floating panel per list document. Never add controls to the table cells.
  function rowTools() {
    const panel=element('div',null,'nr-assist nr-row-tools');
    panel.hidden=true;
    panel.setAttribute('role','group');
    panel.setAttribute('aria-label','카페 글 도구');
    const events=new AbortController();
    const listen=(target,type,handler)=>target.addEventListener(type,handler,{capture:true,signal:events.signal});
    let targets=new WeakMap(), active, timer, restoring=false;
    function hide(restore=false) {
      clearTimeout(timer);
      const anchor=active;
      active=null;
      panel.hidden=true;
      panel.replaceChildren();
      if (restore && anchor?.isConnected) {
        restoring=true;
        anchor.focus({preventScroll:true});
        restoring=false;
      }
    }
    function position(anchor,x) {
      const rect=anchor.getBoundingClientRect();
      const frame=window.frameElement?.getBoundingClientRect();
      const bottom=frame ? Math.min(innerHeight,parent.innerHeight-frame.top) : innerHeight;
      const top=frame ? Math.max(0,-frame.top) : 0;
      const y=rect.bottom+panel.offsetHeight+10>bottom ? rect.top-panel.offsetHeight-5 : rect.bottom+5;
      panel.style.top=Math.max(top+4,y)+'px';
      panel.style.left=Math.max(4,Math.min(x-panel.offsetWidth/2,innerWidth-panel.offsetWidth-6))+'px';
    }
    function reveal(anchor,x) {
      const row=targets.get(anchor);
      if (!row || !anchor.isConnected || !panel.isConnected || !row.link.isConnected ||
          anchor.closest('[data-nr-filtered]') || identity(row.link.href)!==row.id) return;
      active=anchor;
      const {member,box,link}=row;
      if (member) panel.append(memberInfo(box,member.name,member.level,member.id,hide));
      if (row.search) panel.append(searchButton('카페 검색',value(link)));
      panel.hidden=false;
      position(anchor,x);
    }
    function target(node) {
      for (;node && node!==document;node=node.parentNode) if (targets.has(node)) return node;
    }
    function enter(event) {
      if (restoring) return;
      if (panel.contains(event.target)) { clearTimeout(timer); return; }
      const anchor=target(event.target);
      if (!anchor || anchor.contains(event.relatedTarget) || event.pointerType==='touch') return;
      if (event.type==='focusin' && !anchor.matches(':focus-visible')) return;
      clearTimeout(timer);
      if (anchor===active) return;
      hide();
      const rect=anchor.getBoundingClientRect();
      if (event.type==='focusin') reveal(anchor,rect.left+rect.width/2);
      else timer=setTimeout(()=>reveal(anchor,event.clientX),280);
    }
    function leave(event) {
      const from=target(event.target);
      if (!from && !panel.contains(event.target)) return;
      if (panel.contains(event.relatedTarget) || from?.contains(event.relatedTarget)) return;
      clearTimeout(timer);
      if (event.type==='pointerout' && panel.contains(document.activeElement)) return;
      timer=setTimeout(()=>hide(),220);
    }
    listen(document,'pointerover',enter);
    listen(document,'pointerout',leave);
    listen(document,'focusin',enter);
    listen(document,'focusout',leave);
    listen(document,'pointerdown',event=>{ if (!panel.contains(event.target)) hide(); });
    listen(document,'keydown',event=>{
      if (!active) return;
      if (event.key==='Escape') hide(panel.contains(event.target));
      else if (event.key==='Tab' && !event.shiftKey && active.contains(event.target)) {
        event.preventDefault();
        panel.querySelector('button')?.focus({preventScroll:true});
      }
    });
    for (const type of ['resize','scroll','blur']) {
      window.addEventListener(type,()=>hide(),{signal:events.signal});
    }
    if (window.frameElement) parent.addEventListener('scroll',()=>hide(),{signal:events.signal});
    panel.refresh=next=>{
      const before=targets.get(active), after=next.get(active);
      if (active && (!after || before.id!==after.id || before.search!==after.search ||
          before.member?.id!==after.member?.id || before.member?.level!==after.member?.level)) hide();
      targets=next;
    };
    panel.dispose=()=>{ events.abort(); hide(); };
    return panel;
  }
  function drawRows(prefs,records,ui) {
    const reads=new Set(records.nrRead?.map(row=>row.id));
    const likes=new Set(records.nrLikes?.map(row=>row.id));
    const books=new Set(records.nrBooks?.map(row=>row.id));
    const apply=filters(prefs,records);
    const rows=new Map();
    const links=document.querySelectorAll('a.article[href],a.article_link[href],a[href*="/articles/"],a[href*="ArticleRead"],.article-board a[href],.ArticleList a[href],.article_list a[href]');
    for (const link of links) {
      if (link.closest('[data-nf-owned],.article_viewer,.se-main-container,.CommentBox,nav') ||
          link.matches('.cmt,.comment,.link_comment,.reply') || !value(link)) continue;
      const id=identity(link.href);
      if (!id) continue;
      const box=link.closest(rowSelector);
      if (!box || box.querySelector('form,textarea,[contenteditable="true"]')) continue;
      if (!rows.has(box)) rows.set(box,{id,link});
      else if (rows.get(box)?.id!==id) rows.set(box,null);
      else if (link.matches('a.article,a.article_link')) rows.set(box,{id,link});
    }
    const targets=new WeakMap();
    for (const [box,row] of rows) {
      if (!row) continue; // Multiple articles share this container.
      const {id,link}=row;
      if (prefs.read && reads.has(id)) ui.mark(link,'read',prefs.opacity||'0.65');
      const icons=[];
      if (prefs.likes && likes.has(id)) {
        if (prefs.likeStyle==='tint') ui.mark(link,'liked');
        else icons.push('♥');
      }
      if (prefs.bookmarks && books.has(id)) icons.push('★');
      if (icons.length) {
        const badge=ui.part(link.parentElement,'badge',()=>element('span',null,'nr-marker'));
        text(badge,icons.join(' '));
        badge.title=[likes.has(id)?'좋아요':'',books.has(id)?'보관한 글':''].filter(Boolean).join(' · ');
      }
      if (prefs.filter || prefs.notes || prefs.members) apply(box,value(link),id.split('/')[0],ui,false,row);
      if (prefs.search || row.member) {
        row.box=box;
        row.search=prefs.search;
        const author=box.querySelector(authorSelector);
        if (author) targets.set(author.closest('.nick_btn,button,a') || author,row);
      }
    }
    if (prefs.search || prefs.members) ui.part(document.body,'row-tools',rowTools).refresh(targets);
    if (!prefs.filter && !prefs.notes && !prefs.members) return;
    const club=clubOfPage();
    for (const item of document.querySelectorAll('.CommentItem,.comment_item,.comm_cont .comm')) {
      const box=item.querySelector(':scope > .comment_area,:scope > .comment_box') || item;
      const content=box.querySelector('.text_comment,.comment_text,.comment_content,.comm_body');
      if (!content || box.querySelector('textarea,[contenteditable="true"],.CommentItem,.comment_item')) continue;
      apply(box,value(content),club,ui);
    }
  }
  function recordArticle(id,root,prefs) {
    if (document.visibilityState!=='visible') return;
    if (prefs.read && lastRead!==id) {
      lastRead=id;
      update('nrRead',id,'add').catch(()=>{});
    }
    if (!prefs.likes) return;
    const control=[...root.querySelectorAll('.u_likeit_list_btn,.u_likeit_btn,.like_area [aria-pressed],.LikeIt [aria-pressed],button.like_btn')]
      .find(node=>!node.closest('.CommentBox,.CommentItem,.comment_item,.comm_cont'));
    if (!control) return;
    const pressed=control.getAttribute('aria-pressed');
    const liked=pressed==='true' || (pressed==null && control.matches('.on,.is_selected,.active'));
    if (previousReaction?.id===id && previousReaction.liked===liked) return;
    const changed=previousReaction?.id===id;
    previousReaction={id,liked};
    if (liked || changed || pressed==='false') update('nrLikes',id,liked?'add':'remove').catch(()=>{});
  }
  function mediaLinks(body) {
    const media=new Map();
    for (const node of body.querySelectorAll('video,video source,a[href],iframe[src]')) {
      if (node.closest('[data-nf-owned],video[controlslist~="nodownload"]')) continue;
      let url;
      try { url=new URL(node.currentSrc || node.src || node.href); } catch { continue; }
      if (url.protocol!=='https:' || url.username || url.password) continue;
      if (/\.(mp4|webm|m4v)$/i.test(url.pathname) && !node.matches('iframe')) {
        const height=node.videoHeight || node.getAttribute('data-height');
        media.set(url.href,{label:'영상 '+(height?height+'p':'파일'),file:true});
      } else if (/^(?:m\.)?(?:clip|tv)\.naver\.com$/.test(url.hostname) ||
          (url.hostname==='m.naver.com' && url.pathname.startsWith('/clip/'))) {
        media.set(url.href,{label:'클립 열기',file:false});
      }
    }
    return media;
  }
  function searchButton(label,title) {
    const search=button(label,event=>{
      event.stopPropagation();
      const url=new URL('https://search.naver.com/search.naver');
      url.search=new URLSearchParams({where:'article',query:title.slice(0,255)});
      window.open(url.href,'_blank','noopener,noreferrer');
    });
    search.className='nr-public-search';
    return search;
  }
  function externalLink(label,url) {
    const link=element('a',label);
    link.href=url;
    link.target='_blank';
    link.rel='noopener noreferrer';
    return link;
  }
  function articleId() {
    return identity(location.href) || identity(document.querySelector('link[rel="canonical"]')?.href);
  }
  function article(prefs,records,ui) {
    const body=document.querySelector(bodySelector);
    const heading=document.querySelector(titleSelector);
    const id=articleId();
    const title=value(heading);
    if (!body || !title || !id || !body.getClientRects().length) {
      lastRead='';
      previousReaction=null;
      return;
    }
    // A history change may arrive while the previous article is still visible.
    const last=articles.get(body);
    if (last && last.id!==id && last.title===title) return;
    articles.set(body,{id,title});
    const root=body.closest('.ArticleContentBox,.ArticleContent,.article') || document;
    recordArticle(id,root,prefs);
    if (prefs.members || prefs.notes) {
      const info=root.querySelector('.WriterInfo,.writer_info,.profile_info');
      if (info) filters(prefs,records)(info,'',id.split('/')[0],ui,true);
    }
    const media=prefs.media?mediaLinks(body):new Map();
    if (!prefs.bookmarks && !prefs.search && !media.size) return;
    const saved=records.nrBooks?.some(row=>row.id===id);
    const panel=ui.part(body,'article-'+id,()=>element('div',null,'nr-assist nr-article'));
    const signature=JSON.stringify([saved,prefs.bookmarks,prefs.search,title,...media]);
    if (panel.nrSignature===signature) return;
    panel.nrSignature=signature;
    panel.replaceChildren();
    if (prefs.bookmarks) {
      const save=button(saved?'보관 해제':'글 보관',async()=>{
        if (articleId()!==id || !heading.isConnected || value(heading)!==title) return;
        save.disabled=true;
        try {
          if (!(await update('nrBooks',id,saved?'remove':'add',title))?.ok) throw new Error();
        } catch {save.textContent='저장 실패 · 다시 시도';}
        finally {save.disabled=false;}
      });
      panel.append(save);
    }
    if (prefs.search) {
      panel.append(searchButton('제목으로 카페 검색',title));
    }
    for (const [url,{label,file}] of media) {
      const link=externalLink(label,url);
      if (file) {
        link.download='';
        link.title='영상이 새 탭에서 열리면 브라우저의 동영상 저장 메뉴를 이용하세요.';
      }
      panel.append(link);
    }
  }
  function columns(prefs,ui) {
    if (window!==window.top) return;
    const menu=document.querySelector('#group-area') ||
      [...document.querySelectorAll('[role="menuitem"],a[href*="/menus/"]')].find(node=>value(node).includes('전체글보기'));
    const content=document.querySelector('#main-area,iframe[name="cafe_main"],iframe[src*="/ca-fe/cafes/"]') ||
      document.querySelector('table:has(a[href*="/articles/"])');
    if (!menu || !content) return;
    // The current cafe layout uses two sibling columns without the legacy IDs.
    let side=menu, main=content;
    while (side.parentElement && !side.parentElement.contains(main)) side=side.parentElement;
    const parent=side.parentElement;
    if (!parent || parent===document.body || side.contains(main)) return;
    while (main.parentElement && main.parentElement!==parent) main=main.parentElement;
    if (main===side || main.parentElement!==parent || side.offsetWidth<140 ||
        side.offsetWidth>350 || main.offsetWidth<500) return;
    if (prefs.right && [...parent.children].every(node=>node===side || node===main || !node.offsetWidth)) {
      ui.mark(parent,'cafe-columns');
      ui.mark(side,'menu-right');
      ui.mark(main,'main-left');
    }
  }
  function draw(prefs,records,ui) {
    if (prefs.right) columns(prefs,ui);
    if (prefs.read || prefs.likes || prefs.bookmarks || prefs.filter || prefs.notes || prefs.members || prefs.search) drawRows(prefs,records,ui);
    if (prefs.read || prefs.likes || prefs.bookmarks || prefs.media || prefs.search || prefs.notes || prefs.members) article(prefs,records,ui);
  }
  mount({key:'nrCafe',enabled:p=>options.some(k=>p[k]===true),draw,
    dataKeys:p=>[p.read&&'nrRead',p.likes&&'nrLikes',p.bookmarks&&'nrBooks',p.members&&'nrMuted'].filter(Boolean),
    attributes:p=>['href',...(p.media?['src']:[]),...(p.likes?['aria-pressed','class']:[])],
    events:['loadedmetadata','visibilitychange']});
})();
