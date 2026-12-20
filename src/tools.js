(() => {
  const $=id=>document.getElementById(id);
  const forms=[...document.forms];
  const collections=['nrBooks','nrPlaces','nrRead','nrLikes','nrMuted'];
  const status=value=>{ $('status').textContent=value; };
  const controls=form=>[...form.querySelectorAll('input,textarea,select')];
  let ready=false, busy=false;
  function route() {
    const links=document.querySelectorAll('nav a');
    const link=[...links].find(a=>a.hash===location.hash) || links[0];
    const page=$(link.hash.slice(1));
    for (const item of links) {
      if (item===link) item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    }
    for (const section of [...forms,$('library')]) section.hidden=section!==page;
    $('save').hidden=page===$('library');
    $('save').setAttribute('form',page.id);
    $('save').textContent=link.textContent+' 설정 저장';
    $('save').disabled=!ready || busy;
    status('');
    if (page===$('library')) showLibrary();
  }
  async function save(event) {
    event.preventDefault();
    if (!ready || busy) return;
    const form=event.currentTarget;
    const next={};
    for (const input of controls(form)) {
      next[input.name]=input.type==='checkbox' ? input.checked : input.value.trim();
    }
    busy=true;
    $('save').disabled=true;
    try {
      await chrome.storage.local.set({[form.dataset.key]:next});
      status(form.querySelector('h2').textContent+' 설정을 저장했습니다.');
    } catch { status('저장하지 못했습니다. 저장 공간을 확인해 주세요.'); }
    finally { busy=false; $('save').disabled=false; }
  }
  function removal(key,id,label) {
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=async()=>{
      if (!confirm(label+' 작업을 진행할까요? 삭제 후 되돌릴 수 없습니다.')) return;
      try {
        const result=await chrome.runtime.sendMessage({type:'library',key,id,action:id?'remove':'clear'});
        if (!result?.ok) throw new Error();
        await showLibrary();
        status('삭제했습니다.');
      } catch {status('삭제할 수 없습니다. 다시 시도해 주세요.');}
    };
    return button;
  }
  function list(target,key,items) {
    const container=$(target);
    container.replaceChildren();
    if (!items.length) container.textContent='아직 보관한 항목이 없습니다.';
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
      row.append(box,removal(key,id,'삭제'));
      container.append(row);
    }
  }
  async function showLibrary() {
    try {
      const saved=await chrome.storage.local.get(collections);
      list('books','nrBooks',saved.nrBooks||[]);
      list('places','nrPlaces',saved.nrPlaces||[]);
      const muted=saved.nrMuted||[];
      $('muted').textContent=muted.length?'':'숨긴 닉네임이 없습니다.';
      for (const {id} of muted) {
        const row=document.createElement('div');
        row.className='row';
        const name=document.createElement('div');
        name.textContent=id.slice(id.indexOf('/')+1)+' · 카페 '+id.split('/')[0];
        row.append(name,removal('nrMuted',id,'숨김 해제'));
        $('muted').append(row);
      }
      $('history').replaceChildren();
      for (const [key,name] of [['nrRead','읽은 글'],['nrLikes','좋아요']]) {
        const count=saved[key]?.length||0;
        const row=document.createElement('div');
        row.className='row';
        row.textContent=name+' '+count+'건';
        if (count) row.append(removal(key,null,name+' 기록 지우기'));
        $('history').append(row);
      }
    } catch {status('보관함을 불러오지 못했습니다.');}
  }

  for (const form of forms) {
    form.addEventListener('submit',save);
    for (const input of controls(form)) {
      if (input.tagName==='TEXTAREA') input.maxLength=4000;
      input.disabled=true;
    }
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && !$('library').hidden && collections.some(key=>key in changes)) showLibrary();
  });
  window.addEventListener('hashchange',route);
  route();
  chrome.storage.local.get(forms.map(form=>form.dataset.key)).then(saved=>{
    for (const form of forms) {
      const prefs=saved[form.dataset.key]||{};
      for (const input of controls(form)) {
        const value=prefs[input.name];
        if (input.type==='checkbox') input.checked=value===true;
        else if (typeof value==='string') input.value=value;
        input.disabled=false;
      }
    }
    ready=true;
    $('save').disabled=false;
  }).catch(()=>status('설정을 불러오지 못했습니다. 이 페이지를 다시 열어 주세요.'));
})();
