(() => {
  const $=id=>document.getElementById(id);
  const compact=document.documentElement.classList.contains('compact');
  const labels={ads:'광고·배너',home:'메인 화면 정리',news:'뉴스 화면 정리',cafe:'카페 화면 정리',chzzk:'치지직 화면 정리',
    members:'차단한 카페 회원의 글·댓글',comments:'뉴스 댓글 영역',filters:'기타 사용자 필터'};
  const number=n=>n.toLocaleString('ko-KR');
  const sum=counts=>Object.values(counts).reduce((a,b)=>a+b,0);
  const status=$('statsStatus');
  const panel=$('blockStats');
  const motion=matchMedia('(prefers-reduced-motion: no-preference)');
  let tabId=null, revision=0, timer=0, previousDays='';
  let supported=false, directPage=null, connecting=false;
  if (compact) $('breakdownTitle').textContent='현재 페이지 차단 내역';
  else $('period').textContent='최근 7일';

  function text(tag,value) {
    const item=document.createElement(tag);
    item.textContent=value;
    return item;
  }
  function metric(id,value) {
    const element=$(id);
    const next=number(value);
    if (element.textContent===next) return;
    element.textContent=next;
    if (motion.matches) element.animate([
      {opacity:.5,transform:'translateY(3px)'},{opacity:1,transform:'none'}
    ],{duration:220});
  }
  function drawHistory(days) {
    const key=JSON.stringify(days);
    if (key===previousDays) return;
    previousDays=key;
    const values=Object.values(days);
    const peak=Math.max(1,...values);
    $('weekTotal').textContent=number(sum(days))+'개 차단';
    $('historyChart').replaceChildren(...Object.entries(days).map(([key,value],i)=>{
      const [,month,day]=key.split('-');
      const item=document.createElement('li');
      item.title=month+'월 '+day+'일 · '+number(value)+'개';
      item.setAttribute('aria-label',item.title);
      const bar=document.createElement('i');
      bar.toggleAttribute('data-empty',value===0);
      bar.style.setProperty('--height',100*value/peak+'%');
      item.append(text('b',number(value)),bar,text('span',i===6?'오늘':month+'/'+day));
      return item;
    }));
  }
  function render({page,counts,days}) {
    metric('pageCount',compact ? sum(page) : sum(days));
    metric('todayCount',Object.values(days).at(-1));
    metric('totalCount',sum(counts));
    drawHistory(days);
    const types=compact ? page : counts;
    const lines=[];
    for (const [key,name] of Object.entries(labels)) {
      if (!types[key]) continue;
      const row=text('li',name);
      row.append(text('b',number(types[key])));
      lines.push(row);
    }
    if (!lines.length) lines.push(text('li',compact ? '여긴 말끔해요! 숨긴 요소가 없습니다.' : '아직 차단 기록이 없습니다.'));
    $('breakdown').replaceChildren(...lines);
  }
  // Also render stored counts if the worker is starting or the tab is offline.
  async function stored() {
    const key='nrPage:'+tabId;
    const [{nrCleaning},frames]=await Promise.all([
      chrome.storage.local.get('nrCleaning'),
      chrome.storage.session.get(key).catch(()=>({}))
    ]);
    const page={},days={},now=new Date();
    for (const frame of Object.values(frames[key]||{})) {
      for (const kind of Object.keys(labels)) page[kind]=(page[kind]||0)+(frame.counts?.[kind]||0);
    }
    for (let i=6;i>=0;i--) {
      const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()-i);
      const day=[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
      days[day]=nrCleaning?.days?.[day]||0;
    }
    return {page,days,counts:nrCleaning?.counts||{}};
  }
  async function refresh() {
    const id=++revision;
    try {
      const live=await chrome.runtime.sendMessage({type:'nrReadCleaning',tabId}).catch(()=>null);
      const stats=live?.days ? live : await stored();
      if (id!==revision) return;
      if (directPage) stats.page=directPage;
      render(stats);
    } catch {
      if (id===revision) status.textContent='통계를 불러오지 못했습니다.';
    }
  }
  function schedule() {
    clearTimeout(timer);
    timer=setTimeout(refresh,60);
  }
  function showMuted(list) {
    const count=Array.isArray(list)?list.length:0;
    $('mutedTotal').hidden=!count;
    $('mutedTotal').textContent='카페 숨김 목록에 등록한 닉네임 '+number(count)+'개';
  }
  chrome.storage.local.get('nrMuted').then(value=>showMuted(value.nrMuted)).catch(()=>{});
  chrome.storage.onChanged.addListener((changes,area)=>{
    if (area==='local' && changes.nrMuted) showMuted(changes.nrMuted.newValue);
    if (area==='session' && ('nrPage:'+tabId) in changes) {
      if (directPage) $('statsHint').hidden=true;
      directPage=null;
      schedule();
    } else if (area==='local' && 'nrCleaning' in changes) schedule();
  });
  async function reconcile() {
    if (tabId===null) return schedule();
    if (connecting) return;
    connecting=true;
    const hint=$('statsHint');
    const read=()=>chrome.tabs.sendMessage(tabId,{type:'nrRefreshCleaning'});
    try {
      let snapshot;
      try { snapshot=await read(); }
      catch {
        if (!supported) return;
        // A tab open before an extension reload can still have hidden elements
        // but no live counter. Reconnect only the read-only counting scripts.
        await chrome.scripting.executeScript({target:{tabId,allFrames:true},
          files:['src/news-rules.js','src/block-counter.js']});
        snapshot=await read();
      }
      if (snapshot?.counts) {
        metric('pageCount',sum(snapshot.counts));
      }
      directPage=snapshot?.saved===false ? snapshot.counts : null;
      hint.hidden=!directPage;
      if (directPage) hint.textContent='현재 페이지 수를 표시하고 있어요. 누적 기록을 다시 저장하는 중입니다.';
    } catch {
      hint.hidden=false;
      hint.textContent='현재 탭에 연결하지 못했습니다. 네이버 페이지를 새로고침해 주세요.';
    } finally {
      connecting=false;
      schedule();
    }
  }
  panel.addEventListener('toggle',()=>{
    if (!panel.open) { status.textContent=''; return; }
    if (compact) panel.scrollIntoView({block:'nearest'});
    reconcile();
  });
  window.addEventListener('focus',reconcile);
  function scheduleMidnight() {
    const now=new Date();
    const next=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    setTimeout(()=>{ schedule(); scheduleMidnight(); },next-now+100);
  }
  async function init() {
    if (compact) {
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true}).catch(()=>[]);
      tabId=tab?.id ?? null;
      supported=/^https:\/\/(?:(?:www|search|media|(?:[\w-]+\.)*(?:cafe|news|chzzk))\.)?naver\.com\//.test(tab?.url);
    }
    stored().then(stats=>{ if (!revision) render(stats); }).catch(()=>{});
    reconcile();
    scheduleMidnight();
  }
  init();
})();
