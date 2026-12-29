(() => {
  const compact=location.hash==='#popup';
  document.documentElement.classList.toggle('compact',compact);
  const $=id=>document.getElementById(id);
  const links=[...document.querySelectorAll('nav a')];
  const pages=[...document.querySelectorAll('#pages > :is(section,form)')];
  const installed=chrome.runtime.getManifest().version;
  $('version').textContent='설치 v'+installed;
  async function checkRelease(force) {
    const button=$('checkRelease'), state=$('releaseState');
    button.disabled=true;
    state.textContent='확인 중';
    state.dataset.state='checking';
    const result=await chrome.runtime.sendMessage({type:'checkRelease',force}).catch(()=>null);
    const newer=result?.comparison===1;
    const failed=!result?.latest;
    state.textContent=failed ? '확인 실패' : newer ? '구버전' :
      result.comparison===0 ? '최신 버전' : '설치 버전이 더 높음';
    state.dataset.state=failed ? 'failed' : newer ? 'old' : 'current';
    $('version').textContent='설치 v'+installed+
      (failed || result.comparison===0 ? '' : ' · 최신 v'+result.latest);
    $('version').title=result?.checkedAt ? '마지막 확인 '+new Date(result.checkedAt).toLocaleString('ko-KR') : '';
    $('oldVersion').hidden=!newer;
    $('releaseLink').hidden=!newer && !failed;
    $('releaseLink').textContent=failed ? 'GitHub ↗' : '업데이트 ↗';
    button.disabled=false;
  }
  $('checkRelease').onclick=()=>checkRelease(true);
  checkRelease(false);
  const forms=[...document.forms];
  const collections=['nrBooks','nrPlaces','nrRead','nrLikes','nrMuted'];
  const status=value=>{ $('status').textContent=value; };
  const controls=form=>[...form.querySelectorAll('input,textarea,select')];
  const seconds=$('refreshSeconds'), slider=$('refreshRange');
  slider.addEventListener('input',()=>{ seconds.value=slider.value; });
  seconds.addEventListener('input',()=>{
    if (seconds.validity.valid) slider.value=seconds.value;
  });
  const edits=new Set();
  const pending={};
  function sync(form,prefs={}) {
    for (const input of controls(form)) {
      if (input===slider || edits.has(input)) continue;
      const value=prefs[input.name];
      if (input.type==='checkbox') input.checked=value===true;
      else if (input===seconds) {
        seconds.value=value ?? seconds.defaultValue;
        if (!seconds.validity.valid) seconds.value=seconds.defaultValue;
        slider.value=seconds.value;
      }
      else if (typeof value==='string') input.value=value;
      else if (input.tagName==='SELECT') input.selectedIndex=0;
      else input.value='';
      input.disabled=false;
    }
    if (form===seconds.form) slider.disabled=false;
  }
  let ready=false, busy=false;
  function markDraft(form) {
    const dirty=controls(form).some(input=>edits.has(input));
    const link=links.find(item=>item.hash==='#'+form.id);
    link.classList.toggle('dirty',dirty);
    link.title=dirty?'저장하지 않은 변경 사항':'';
    return dirty;
  }
  function route(hash=location.hash) {
    const link=links.find(a=>a.hash===hash) || links[0];
    const page=$(link.hash.slice(1));
    for (const item of links) {
      if (item===link) item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    }
    for (const section of pages) section.hidden=section!==page;
    $('expand').href='tools.html'+link.hash;
    $('save').hidden=!forms.includes(page);
    $('save').setAttribute('form',page.id);
    $('save').textContent=link.textContent+' 설정 저장';
    $('save').disabled=!ready || busy;
    status(forms.includes(page) && markDraft(page)?'저장 안 됨':'');
    window.scrollTo(0,0);
    $('pages').scrollTop=0;
    if (page===$('library')) showLibrary();
  }
  function navigate(hash) {
    if (!compact && location.hash!==hash) history.pushState(null,'',hash);
    route(hash);
  }
  for (const link of links) {
    link.addEventListener('click',event=>{
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(link.hash);
    });
  }
  $('expand').addEventListener('click',event=>{
    if (document.querySelector('.dirty') && !confirm('새 탭을 열면 저장하지 않은 내용이 사라집니다. 새 탭을 열까요?')) {
      event.preventDefault();
    }
  });

  // Index only static labels, never the contents of user fields or the library.
  const index=[];
  for (const page of pages) {
    const title=page.querySelector('h2').textContent;
    index.push({page,title});
    for (const label of page.querySelectorAll('label, legend, h3, summary')) {
      if (label.closest('#reviewBackup')) continue;
      const name=label.querySelector('strong,.stats-title')?.textContent.trim() ||
        [...label.childNodes].find(node=>node.nodeType===Node.TEXT_NODE && node.textContent.trim())?.textContent.trim();
      if (name) index.push({page,title:title+' · '+name,control:label.control || label});
    }
  }
  const finder=$('find'), results=$('matches');
  const normalize=text=>text.toLowerCase().replace(/[\s·]/g,'');
  function search() {
    const term=normalize(finder.value);
    results.replaceChildren();
    results.hidden=!term;
    if (!term) return;
    for (const item of index) {
      if (!normalize(item.title).includes(term)) continue;
      const button=document.createElement('button');
      button.textContent=item.title;
      button.onclick=()=>{
        finder.value='';
        results.hidden=true;
        navigate('#'+item.page.id);
        const target=item.control || item.page.querySelector('h2');
        const details=target.closest('details');
        if (details) details.open=true;
        if (target.tabIndex<0) target.tabIndex=-1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'center'});
      };
      results.append(button);
    }
    if (!results.childElementCount) results.textContent='일치하는 설정이 없습니다.';
  }
  finder.addEventListener('input',search);
  finder.addEventListener('focus',search);
  finder.addEventListener('keydown',event=>{
    if (event.isComposing || results.hidden) return;
    if (event.key==='Enter') results.firstElementChild?.click();
    if (event.key==='ArrowDown') {
      event.preventDefault();
      results.firstElementChild?.focus();
    }
  });
  finder.parentElement.addEventListener('focusout',event=>{
    if (!finder.parentElement.contains(event.relatedTarget)) results.hidden=true;
  });
  finder.parentElement.addEventListener('keydown',event=>{
    if (event.target!==finder && ['ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();
      if (event.key==='ArrowUp') (event.target.previousElementSibling || finder).focus();
      else event.target.nextElementSibling?.focus();
    }
    if (event.key==='Escape') {
      finder.focus();
      results.hidden=true;
    }
  });
  async function save(event) {
    event.preventDefault();
    if (!ready || busy) return;
    const form=event.currentTarget;
    const key=form.dataset.key;
    const fields=controls(form).filter(input=>edits.has(input));
    busy=true;
    $('save').disabled=true;
    for (const input of controls(form)) input.disabled=true;
    try {
      // Preserve edits saved from the other view while this one was open.
      const next=(await chrome.storage.local.get(key))[key] || {};
      for (const input of fields) {
        next[input.name]=input.type==='checkbox' ? input.checked :
          input===seconds ? String(seconds.valueAsNumber) : input.value.trim();
      }
      await chrome.storage.local.set({[key]:next});
      for (const input of fields) edits.delete(input);
      sync(form,next);
      markDraft(form);
      if (!form.hidden) status('저장했습니다.');
    } catch { status('저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
    finally {
      for (const input of controls(form)) input.disabled=false;
      busy=false;
      $('save').disabled=false;
    }
  }
  const removalText={
      nrBooks:['삭제','보관함에서 이 글을 삭제할까요?', '보관함에서 글을 삭제했습니다.'],
      nrPlaces:['삭제','보관함에서 이 장소를 삭제할까요?', '보관함에서 장소를 삭제했습니다.'],
      nrMuted:['숨김 해제','이 닉네임의 글과 댓글을 다시 볼까요?', '숨김을 해제했습니다.'],
      nrRead:['기록 지우기','읽은 글 기록을 모두 지울까요? 지운 기록은 복구할 수 없습니다.', '읽은 글 기록을 지웠습니다.'],
      nrLikes:['기록 지우기','좋아요 기록을 모두 지울까요? 지운 기록은 복구할 수 없습니다. 네이버에서 누른 좋아요는 그대로 남습니다.', '좋아요 기록을 지웠습니다.']
  };
  function removal(key,id) {
    const [label,question,done]=removalText[key];
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=async()=>{
      if (!confirm(question)) return;
      try {
        const result=await chrome.runtime.sendMessage({type:'library',key,id,action:id?'remove':'clear'});
        if (!result?.ok) throw new Error();
        await showLibrary();
        status(done);
      } catch {status('변경하지 못했습니다. 다시 시도해 주세요.');}
    };
    return button;
  }
  function list(target,key,items) {
    const container=$(target);
    container.replaceChildren();
    for (const {id,title,url,detail} of items) {
      if (!/^https:\/\/(cafe|map)\.naver\.com\//.test(url)) continue;
      const row=document.createElement('div');
      row.className='row';
      const box=document.createElement('div');
      const link=document.createElement('a');
      link.textContent=title;
      link.href=url;
      link.target='_blank';
      link.rel='noopener noreferrer';
      box.append(link);
      if (detail) {
        const p=document.createElement('p');
        p.textContent=detail;
        box.append(p);
      }
      row.append(box,removal(key,id));
      container.append(row);
    }
  }
  async function showLibrary() {
    try {
      const saved=await chrome.storage.local.get(collections);
      $('bookCount').textContent=(saved.nrBooks?.length||0)+' / 300';
      $('placeCount').textContent=(saved.nrPlaces?.length||0)+' / 200';
      $('muteCount').textContent=(saved.nrMuted?.length||0)+' / 500';
      list('books','nrBooks',saved.nrBooks||[]);
      list('places','nrPlaces',saved.nrPlaces||[]);
      const muted=saved.nrMuted||[];
      $('muted').replaceChildren();
      for (const {id} of muted) {
        const row=document.createElement('div');
        row.className='row';
        const name=document.createElement('div');
        name.textContent=id.slice(id.indexOf('/')+1)+' · 카페 '+id.split('/')[0];
        row.append(name,removal('nrMuted',id));
        $('muted').append(row);
      }
      $('history').replaceChildren();
      for (const [key,name,limit] of [['nrRead','읽은 글','1,500'],['nrLikes','좋아요 누른 글','1,000']]) {
        const count=saved[key]?.length||0;
        const row=document.createElement('div');
        row.className='row';
        const total=document.createElement('small');
        total.textContent=count.toLocaleString('ko-KR')+' / '+limit;
        row.append(name,total);
        if (count) {
          const clear=removal(key,null);
          clear.setAttribute('aria-label',name+' 기록 지우기');
          row.append(clear);
        }
        $('history').append(row);
      }
    } catch {status('보관함을 불러오지 못했습니다.');}
  }

  for (const form of forms) {
    form.addEventListener('submit',save);
    form.addEventListener('input',event=>{
      edits.add(event.target===slider ? seconds : event.target);
      markDraft(form);
      status('저장 안 됨');
    });
    for (const input of controls(form)) {
      if (input.tagName==='TEXTAREA') input.maxLength=4000;
      input.disabled=true;
    }
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area!=='local') return;
    for (const form of forms) {
      const key=form.dataset.key;
      if (!(key in changes)) continue;
      const prefs=changes[key].newValue || {};
      if (ready) sync(form,prefs);
      else pending[key]=prefs;
    }
    if (!$('library').hidden && collections.some(key=>key in changes)) showLibrary();
  });
  window.addEventListener('hashchange',()=>route());
  route();
  chrome.storage.local.get(forms.map(form=>form.dataset.key)).then(saved=>{
    for (const form of forms) {
      sync(form,pending[form.dataset.key] || saved[form.dataset.key]);
    }
    ready=true;
    $('save').disabled=false;
  }).catch(()=>status('설정을 불러오지 못했습니다. 이 페이지를 다시 열어 주세요.'));
})();
